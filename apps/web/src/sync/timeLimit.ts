/**
 * A time limit for the requests of the sync engine. Without one, a request a bad connection swallowed held
 * up everything behind it until iOS gave it up. Repeating is safe there: the server keeps the newer version
 * of a record, and a picture is stored once under its id.
 *
 * The limit counts from the last sign of life, not from the start: what is slow but moves (many records on
 * a weak connection) still arrives. How far an upload is cannot be seen, so it gets time for its size.
 *
 * Free of `@/` aliases on purpose, like the engine.
 */
type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

export const SYNC_TIME_LIMIT_MS = 30_000;
/** The slowest upload that is still waited for (bytes per second), about a bad 2G connection. */
const SLOWEST_UPLOAD = 16 * 1024;

function sizeOf(body: RequestInit['body']): number {
  if (typeof body === 'string') return body.length;
  if (body instanceof Blob) return body.size;
  return body instanceof ArrayBuffer ? body.byteLength : 0;
}

/** `doFetch` that hands back the answer with its body read, or fails with a `TimeoutError`. */
export function withTimeLimit(doFetch: Fetch, limitMs = SYNC_TIME_LIMIT_MS): Fetch {
  return async (path, init) => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let giveUp: (e: Error) => void = () => {};
    // Raced against, not only aborted: also a request that ignores its signal ends here.
    const late = new Promise<never>((_, reject) => (giveUp = reject));
    late.catch(() => {});
    const wait = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const error = new DOMException('no answer in time', 'TimeoutError');
        giveUp(error);
        controller.abort(error);
      }, ms);
    };
    try {
      wait(limitMs + (sizeOf(init?.body) / SLOWEST_UPLOAD) * 1000);
      const res = await Promise.race([doFetch(path, { ...init, signal: controller.signal }), late]);
      if (!res.body || res.status === 204) return res;
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      for (;;) {
        wait(limitMs);
        const { done, value } = await Promise.race([reader.read(), late]);
        if (done) break;
        chunks.push(value);
      }
      const body = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const c of chunks) {
        body.set(c, at);
        at += c.length;
      }
      return new Response(body, {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers,
      });
    } finally {
      clearTimeout(timer);
    }
  };
}
