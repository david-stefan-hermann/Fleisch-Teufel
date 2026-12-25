/**
 * What stands in front of everything a shopping access opens, the routes (`routes/shopping.ts`) and the MCP
 * server (`routes/mcp.ts`): the token, its requests per hour, the size of a body. Made once per app, so a
 * program that uses both ways has one allowance and an address one count of wrong tokens.
 */
import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { every } from 'hono/combine';
import { requireApiToken, touchToken, type TokenEnv } from '../auth/apiToken.js';
import type { Db } from '../db/client.js';
import { log } from '../log.js';
import { RateLimiter } from '../rate-limit.js';

/** Requests per access and hour. */
export const API_REQUESTS_PER_HOUR = 600;
/** 100 entries of 500 characters fit even with every character written as an escape. */
const MAX_BODY_BYTES = 512 * 1024;

export const shoppingBodyLimit = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) => c.json({ error: 'too_large' }, 413),
});

export type ShoppingAccess = MiddlewareHandler<TokenEnv>;

export function createShoppingAccess(db: Db): ShoppingAccess {
  const failures = new RateLimiter(20, 15 * 60_000);
  const requests = new RateLimiter(API_REQUESTS_PER_HOUR, 60 * 60_000);
  const allowance: MiddlewareHandler<TokenEnv> = async (c, next) => {
    const wait = requests.take(c.get('tokenId'));
    if (wait > 0) {
      c.header('Retry-After', String(Math.ceil(wait / 1000)));
      return c.json({ error: 'too_many_requests', retryAfterMs: wait }, 429);
    }
    await touchToken(db, c.get('tokenId'));
    await next();
  };
  return every(requireApiToken(db, 'shopping', failures), allowance, shoppingBodyLimit);
}

/** The message of a failed query holds its parameters, so texts: only the cause below it is logged. */
export function logShoppingFailure(e: unknown, where: Record<string, string>) {
  const cause = e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.name) : 'unknown';
  log.error('shopping request failed', { ...where, error: cause });
}
