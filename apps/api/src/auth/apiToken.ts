/**
 * Personal access tokens for programs outside the app (table `api_tokens`): the steps shortcut, and programs
 * that work on the shopping lists, and the iPhone app that sends glucose readings. A token is good for the
 * routes of its kind only and never a session; a session is no access to those routes. Only the SHA-256 of what
 * the program sends is stored; the token itself is in the answer that creates it and nowhere else.
 */
import type { ApiTokenInfo } from '@ft/shared';
import { and, count, desc, eq, isNull, lt, or } from 'drizzle-orm';
import type { Context, MiddlewareHandler } from 'hono';
import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '../db/client.js';
import { apiTokens, users } from '../db/schema.js';
import type { RateLimiter } from '../rate-limit.js';
import { clientIp } from '../routes/util.js';
import { lockUser } from '../sync/service.js';

/**
 * `prefix`: a leaked token says what it is for. `max`: tokens per account; a kind with one replaces it on
 * the next `issueToken`, the others refuse one too many.
 */
export const TOKEN_KINDS = {
  steps: { prefix: 'ftst_', max: 1 },
  shopping: { prefix: 'ftsl_', max: 20 },
  glucose: { prefix: 'ftgl_', max: 1 },
} as const;
export type TokenKind = keyof typeof TOKEN_KINDS;

/** Set by `requireApiToken`: the account and the id of the token (its hash). */
export type TokenEnv = { Variables: { tokenUser: string; tokenId: string } };

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

/**
 * What a program sends for its token. The Nightscout protocol (`glucose`) sends the hex SHA-1 of the secret and
 * never the secret itself, so that is all the server can compare.
 */
const sentFor = (kind: TokenKind, token: string) => (kind === 'glucose' ? sha1(token) : token);

/** What this request sent, from the header of this kind. */
const sentIn = (c: Context, kind: TokenKind) =>
  kind === 'glucose' ? c.req.header('api-secret')?.trim() || null : bearer(c.req.header('authorization'));

function bearer(header: string | undefined): string | null {
  return header?.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() || null : null;
}

/**
 * Accepts only a token of this kind. `failures` counts wrong ones per IP and locks the IP when used up.
 * `allows`: accounts whose token counts, by e-mail; the token of another account is a wrong one.
 */
export function requireApiToken(
  db: Db,
  kind: TokenKind,
  failures: RateLimiter,
  allows: (email: string) => boolean = () => true,
): MiddlewareHandler<TokenEnv> {
  return async (c, next) => {
    const ipKey = clientIp(c);
    const wait = failures.blocked(ipKey);
    if (wait > 0) return c.json({ error: 'too_many_requests', retryAfterMs: wait }, 429);
    const sent = sentIn(c, kind);
    const [row] = sent
      ? await db
          .select({ id: apiTokens.id, userId: apiTokens.userId, email: users.email })
          .from(apiTokens)
          .innerJoin(users, eq(users.id, apiTokens.userId))
          .where(and(eq(apiTokens.id, sha256(sent)), eq(apiTokens.kind, kind)))
      : [];
    if (!row || !allows(row.email)) {
      failures.take(ipKey);
      return c.json({ error: 'unauthorized' }, 401);
    }
    c.set('tokenUser', row.userId);
    c.set('tokenId', row.id);
    await next();
  };
}

const ofKind = (userId: string, kind: TokenKind) =>
  and(eq(apiTokens.userId, userId), eq(apiTokens.kind, kind));

type Issued = { id: string; token: string };

/**
 * Creates a token and returns it, this one time; null when the account has the most this kind allows. `replaces`: the
 * token with this id ends in the same moment; 'gone' when the account has none with it, and nothing is created.
 */
export function issueToken(
  db: Db,
  userId: string,
  kind: TokenKind,
  name?: string | null,
): Promise<Issued | null>;
export function issueToken(
  db: Db,
  userId: string,
  kind: TokenKind,
  name: string | null,
  replaces: string | undefined,
): Promise<Issued | 'gone' | null>;
export async function issueToken(
  db: Db,
  userId: string,
  kind: TokenKind,
  name: string | null = null,
  replaces?: string,
): Promise<Issued | 'gone' | null> {
  const { prefix, max } = TOKEN_KINDS[kind];
  const token = prefix + randomBytes(32).toString('base64url');
  const id = sha256(sentFor(kind, token));
  return db.transaction(async (tx) => {
    // Two requests at once must not both pass the count.
    await lockUser(tx, userId);
    if (max === 1) await tx.delete(apiTokens).where(ofKind(userId, kind));
    else {
      if (replaces !== undefined) {
        const ended = await tx
          .delete(apiTokens)
          .where(and(ofKind(userId, kind), eq(apiTokens.id, replaces)))
          .returning({ id: apiTokens.id });
        // Ended already (a lost answer, a second tab): a new one now would be one too many.
        if (ended.length === 0) return 'gone';
      }
      const [row] = await tx.select({ n: count() }).from(apiTokens).where(ofKind(userId, kind));
      if ((row?.n ?? 0) >= max) return null;
    }
    await tx.insert(apiTokens).values({ id, userId, kind, name });
    return { id, token };
  });
}

/** The tokens of one kind, newest first, without anything a token could be made from. */
export async function listTokens(db: Db, userId: string, kind: TokenKind): Promise<ApiTokenInfo[]> {
  const rows = await db
    .select({
      id: apiTokens.id,
      name: apiTokens.name,
      createdAt: apiTokens.createdAt,
      lastUsedAt: apiTokens.lastUsedAt,
    })
    .from(apiTokens)
    .where(ofKind(userId, kind))
    .orderBy(desc(apiTokens.createdAt), apiTokens.id);
  return rows.map((r) => ({
    id: r.id,
    name: r.name ?? '',
    createdAt: r.createdAt.getTime(),
    lastUsedAt: r.lastUsedAt?.getTime() ?? null,
  }));
}

/** Ends the tokens of one kind, or only the one with this id. False: there was none. */
export async function revokeTokens(db: Db, userId: string, kind: TokenKind, id?: string): Promise<boolean> {
  const gone = await db
    .delete(apiTokens)
    .where(and(ofKind(userId, kind), id === undefined ? undefined : eq(apiTokens.id, id)))
    .returning({ id: apiTokens.id });
  return gone.length > 0;
}

const TOUCH_EVERY_MS = 60_000;

/** Notes the use of a token, at most once a minute. */
export async function touchToken(db: Db, id: string, now = Date.now()): Promise<void> {
  await db
    .update(apiTokens)
    .set({ lastUsedAt: new Date(now) })
    .where(
      and(
        eq(apiTokens.id, id),
        or(isNull(apiTokens.lastUsedAt), lt(apiTokens.lastUsedAt, new Date(now - TOUCH_EVERY_MS))),
      ),
    );
}
