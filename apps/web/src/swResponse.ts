/**
 * Part of the service worker (`sw.ts`), apart so a test can import it.
 *
 * Chromium streams the body of a `Response` that came from Cache Storage to the page, and that stream
 * can be cancelled while it runs (`net::ERR_ABORTED`, renderer side, with the worker running and its
 * answer already sent; reported for a garbage collection in the worker). One aborted static import
 * fails the whole module graph: the entry never runs and the page stays blank until a reload. A body
 * read to its end in the worker goes to the page as a blob instead (Chromium's blob path), which the
 * route run (`e2e/routes.spec.ts`) never saw aborted.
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
    const body = await response.blob();
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch {
    return null;
  }
}
