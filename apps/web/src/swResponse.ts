/**
 * Part of the service worker (`sw.ts`), apart so a test can import it.
 *
 * Chromium streams the body of a `Response` that came from Cache Storage to the page, and that stream
 * can be cancelled while it runs (`net::ERR_ABORTED`, renderer side, with the worker running and its
 * answer already sent; reported for a garbage collection in the worker). One aborted static import
 * fails the whole module graph: the entry never runs and the page stays blank until a reload. A body
 * read to its end in the worker cannot be cancelled that way, so nothing here passes the stream through.
 *
 * It is read as bytes, not as a blob: WebKit answers with a blob body by loading a `blob:` URL of the
 * worker, one more load that can fail ("Cannot load blob:..." right before a navigation aborted, seen
 * once in a CI trace, never reproduced). Bytes go to the page with the answer itself.
 */

/**
 * The cached response with its body read completely; anything it cannot copy faithfully unchanged.
 * Null when reading fails: Workbox then treats it as a cache miss and asks the network.
 */
export async function readCachedBody(response: Response | null | undefined): Promise<Response | null> {
  if (!response) return null;
  // Opaque, redirected, partial (206) or bodiless answers keep their own semantics.
  if (response.status !== 200 || response.redirected || !response.body) return response;
  if (response.type !== 'basic' && response.type !== 'default') return response;
  try {
    const body = await response.arrayBuffer();
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch {
    return null;
  }
}
