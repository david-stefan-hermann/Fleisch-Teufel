// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { readCachedBody } from '../src/swResponse';

/** A body that arrives in two chunks, like a stream out of Cache Storage. */
function streamed(text: string, init?: ResponseInit) {
  const bytes = new TextEncoder().encode(text);
  const half = Math.floor(bytes.length / 2);
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes.slice(0, half));
      c.enqueue(bytes.slice(half));
      c.close();
    },
  });
  return new Response(body, init);
}

describe('readCachedBody (service worker)', () => {
  it('hands a precached module over with its body read to the end', async () => {
    const cached = streamed('export const a = 1;', {
      status: 200,
      headers: { 'content-type': 'text/javascript' },
    });
    const out = await readCachedBody(cached);
    expect(out).not.toBe(cached);
    expect(out!.status).toBe(200);
    expect(out!.headers.get('content-type')).toBe('text/javascript');
    expect(cached.bodyUsed).toBe(true);
    expect(await out!.text()).toBe('export const a = 1;');
  });

  it('hands the app shell over as bytes, never through a blob, with every header and no request', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    const blob = vi.spyOn(Response.prototype, 'blob');
    const bodies: unknown[] = [];
    const Original = Response;
    vi.stubGlobal(
      'Response',
      class extends Original {
        constructor(body?: BodyInit | null, init?: ResponseInit) {
          super(body, init);
          bodies.push(body);
        }
      },
    );
    try {
      const html = '<!doctype html><title>Größe</title>';
      const headers = {
        'cache-control': 'no-cache',
        'content-security-policy': "default-src 'self'",
        'content-type': 'text/html; charset=utf-8',
      };
      const cached = streamed(html, { status: 200, statusText: 'OK', headers });
      bodies.length = 0;
      const out = await readCachedBody(cached);
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toBeInstanceOf(ArrayBuffer);
      expect(blob).not.toHaveBeenCalled();
      expect([out!.status, out!.statusText, out!.redirected]).toEqual([200, 'OK', false]);
      expect(Object.fromEntries(out!.headers)).toEqual(headers);
      expect(await out!.text()).toBe(html);
      expect(fetched).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it('adds no content type the cached answer did not have', async () => {
    const out = await readCachedBody(streamed('x', { status: 200 }));
    expect(out!.headers.get('content-type')).toBeNull();
  });

  it('leaves a redirected answer alone', async () => {
    const redirected = streamed('x', { status: 200 });
    Object.defineProperty(redirected, 'redirected', { value: true });
    expect(await readCachedBody(redirected)).toBe(redirected);
    expect(redirected.bodyUsed).toBe(false);
  });

  it('keeps answers it cannot copy faithfully', async () => {
    const partial = streamed('abc', { status: 206 });
    expect(await readCachedBody(partial)).toBe(partial);
    const empty = new Response(null, { status: 200 });
    expect(await readCachedBody(empty)).toBe(empty);
    expect(await readCachedBody(undefined)).toBeNull();
  });

  it('turns a body that breaks while read into a cache miss (Workbox asks the network)', async () => {
    const broken = new Response(
      new ReadableStream({
        pull(c) {
          c.error(new TypeError('aborted'));
        },
      }),
      { status: 200 },
    );
    expect(await readCachedBody(broken)).toBeNull();
  });
});
