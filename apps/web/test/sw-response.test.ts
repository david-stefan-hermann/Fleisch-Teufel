// @vitest-environment node
import { describe, expect, it } from 'vitest';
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
