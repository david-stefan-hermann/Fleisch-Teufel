/**
 * Shopping lists for programs outside the app (Home Assistant, an MCP server), described in
 * `docs/features/shopping-api.md`. The person creates one access per program in the app (`/tokens`, session
 * only); with it a program reads lists and adds, ticks and deletes, nothing else of the account. What a list
 * shows comes from the same functions as in the app (`packages/shared/src/shopping.ts`), and every write goes
 * through the sync (`serverWrite`), so the devices get it with their next pull.
 *
 * Unknown, deleted, in a deleted list and somebody else's all answer the same 404. Texts never reach the log.
 */
import {
  allEntries,
  buildShoppingList,
  byPosition,
  countShoppingLists,
  idSchema,
  MAX_SHOPPING_TEXT,
  nextPosition,
  oneLine,
  SHOPPING_STEP,
  shoppingCheckId,
  shoppingItemSchema,
  shoppingListName,
  uuidv7,
  type ShoppingCheck,
  type ShoppingEntry,
  type ShoppingGroup,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingPhoto,
  type SyncTable,
} from '@ft/shared';
import { and, count, eq, inArray, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  issueToken,
  listTokens,
  requireApiToken,
  revokeTokens,
  touchToken,
  type TokenEnv,
} from '../auth/apiToken.js';
import { requireUser } from '../auth/session.js';
import type { Db } from '../db/client.js';
import {
  shoppingChecks,
  shoppingGroups,
  shoppingItems,
  shoppingLists,
  shoppingPhotos,
  syncTables,
} from '../db/schema.js';
import { log } from '../log.js';
import { RateLimiter } from '../rate-limit.js';
import { serverWrite } from '../sync/serverWrite.js';
import { toWire } from '../sync/service.js';
import type { AppEnv, Deps } from '../types.js';
import { parseJson } from './util.js';

/** Entries of one request. */
export const MAX_API_ITEMS = 100;
/** What a program may fill an account up to; the app itself has no such limit. */
export const MAX_API_LISTS = 200;
export const MAX_API_LIST_ENTRIES = 1000;
/** Requests per access and hour. */
export const API_REQUESTS_PER_HOUR = 600;
/** 100 entries of 500 characters fit even with every character written as an escape. */
const MAX_BODY_BYTES = 512 * 1024;

/** One line of text. PostgreSQL refuses a NUL, half an emoji would be stored as another character. */
const line = (max: number) =>
  z
    .string()
    .max(max * 2)
    .refine((s) => !s.includes('\0') && !/\p{Surrogate}/u.test(s), 'invalid characters')
    .transform(oneLine)
    .pipe(z.string().min(1).max(max));

const tokenSchema = z.object({ name: line(60) });
const listSchema = z.object({ id: idSchema.optional(), name: line(120) });
const itemsSchema = z.object({
  groupId: idSchema.nullable().optional(),
  items: z
    .array(z.object({ id: shoppingItemSchema.shape.id.optional(), text: line(MAX_SHOPPING_TEXT) }))
    .min(1)
    .max(MAX_API_ITEMS)
    .refine((items) => {
      const ids = items.flatMap((i) => i.id ?? []);
      return new Set(ids).size === ids.length;
    }, 'duplicate ids'),
});
const doneSchema = z.object({ done: z.boolean() });

type Read = Pick<Db, 'select'>;

/** The person's records of a table that match. */
async function rows<T>(db: Read, table: SyncTable, userId: string, ...where: SQL[]): Promise<T[]> {
  const t = syncTables[table] as unknown as PgTable & { userId: any };
  const found = (await db
    .select()
    .from(t)
    .where(and(eq(t.userId, userId), ...where))) as Record<string, unknown>[];
  return found.map((r) => toWire(r) as unknown as T);
}

const liveList = async (db: Read, userId: string, id: string) =>
  (
    await rows<ShoppingList>(
      db,
      'shoppingLists',
      userId,
      eq(shoppingLists.id, id),
      eq(shoppingLists.deleted, false),
    )
  )[0];

/** The ticks and photo records of entries. */
async function extrasOf(db: Read, userId: string, itemIds: string[]) {
  if (itemIds.length === 0) return { checks: [], photos: [] };
  return {
    checks: await rows<ShoppingCheck>(
      db,
      'shoppingChecks',
      userId,
      inArray(shoppingChecks.id, itemIds.map(shoppingCheckId)),
    ),
    photos: await rows<ShoppingPhoto>(
      db,
      'shoppingPhotos',
      userId,
      inArray(shoppingPhotos.itemId, itemIds),
      eq(shoppingPhotos.deleted, false),
    ),
  };
}

/** An entry a list shows, with its tick (also a missing one) and photos; undefined for everything else. */
async function liveEntry(db: Read, userId: string, id: string) {
  const [item] = await rows<ShoppingItem>(
    db,
    'shoppingItems',
    userId,
    eq(shoppingItems.id, id),
    eq(shoppingItems.deleted, false),
  );
  if (!item || !(await liveList(db, userId, item.listId))) return undefined;
  const { checks, photos } = await extrasOf(db, userId, [id]);
  if (item.autoNamed && photos.length === 0) return undefined;
  return { item, check: checks[0], photos };
}

const entryJson = ({ item, photos }: ShoppingEntry) => ({
  id: item.id,
  text: item.text,
  photoCount: photos.length,
});

export function shoppingRoutes(deps: Deps) {
  const { db } = deps;
  const app = new Hono<AppEnv & TokenEnv>();
  const failures = new RateLimiter(20, 15 * 60_000);
  const requests = new RateLimiter(API_REQUESTS_PER_HOUR, 60 * 60_000);

  // The message of a failed query holds its parameters, so texts: only the cause below it is logged.
  app.onError((e, c) => {
    const cause = e.cause instanceof Error ? e.cause.message : e.name;
    log.error('shopping request failed', { method: c.req.method, error: cause });
    return c.json({ error: 'internal' }, 500);
  });

  const limited = bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => c.json({ error: 'too_large' }, 413),
  });

  // ---- the accesses (session only)

  const user = requireUser(db);

  app.get('/tokens', user, async (c) =>
    c.json({ tokens: await listTokens(db, c.get('user').id, 'shopping') }),
  );

  /** The token is in this answer only. */
  app.post('/tokens', user, limited, async (c) => {
    const body = await parseJson(c, tokenSchema);
    if (!body.ok) return body.response;
    const issued = await issueToken(db, c.get('user').id, 'shopping', body.data.name);
    if (!issued) return c.json({ error: 'token_limit' }, 409);
    return c.json({ ...issued, name: body.data.name }, 201);
  });

  app.delete('/tokens/:id', user, async (c) => {
    const gone = await revokeTokens(db, c.get('user').id, 'shopping', c.req.param('id'));
    return gone ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
  });

  // ---- with an access

  const api = new Hono<TokenEnv>();
  api.use('*', requireApiToken(db, 'shopping', failures), async (c, next) => {
    const wait = requests.take(c.get('tokenId'));
    if (wait > 0) {
      c.header('Retry-After', String(Math.ceil(wait / 1000)));
      return c.json({ error: 'too_many_requests', retryAfterMs: wait }, 429);
    }
    await touchToken(db, c.get('tokenId'));
    await next();
  });
  api.use('*', limited);
  // An id no record can have is simply not there.
  api.use('/:kind/:id/*', async (c, next) =>
    idSchema.safeParse(c.req.param('id')).success ? next() : c.json({ error: 'not_found' }, 404),
  );

  api.get('/lists', async (c) => {
    const userId = c.get('tokenUser');
    const [lists, items, checks, photos] = await Promise.all([
      rows<ShoppingList>(db, 'shoppingLists', userId, eq(shoppingLists.deleted, false)),
      rows<ShoppingItem>(db, 'shoppingItems', userId, eq(shoppingItems.deleted, false)),
      rows<ShoppingCheck>(db, 'shoppingChecks', userId, eq(shoppingChecks.deleted, false)),
      rows<ShoppingPhoto>(db, 'shoppingPhotos', userId, eq(shoppingPhotos.deleted, false)),
    ]);
    const counts = countShoppingLists({ items, checks, photos });
    return c.json({
      lists: lists.sort(byPosition).map((l) => ({
        id: l.id,
        name: shoppingListName(l),
        openCount: counts.get(l.id)?.open ?? 0,
        doneCount: counts.get(l.id)?.done ?? 0,
      })),
    });
  });

  api.post('/lists', async (c) => {
    const body = await parseJson(c, listSchema);
    if (!body.ok) return body.response;
    const { id = uuidv7(), name } = body.data;
    const out = await serverWrite(db, c.get('tokenUser'), async ({ tx, put }) => {
      // Deleted ones too: they keep their id and their position.
      const all = await rows<ShoppingList>(tx, 'shoppingLists', c.get('tokenUser'));
      const known = all.find((l) => l.id === id);
      if (known) return known.deleted ? 'gone' : { name: shoppingListName(known), created: false };
      if (all.filter((l) => !l.deleted).length >= MAX_API_LISTS) return 'full';
      put<ShoppingList>('shoppingLists', undefined, {
        id,
        deleted: false,
        name,
        position: nextPosition(all),
        purgedAt: null,
      });
      return { name, created: true };
    });
    if (out === 'gone') return c.json({ error: 'not_found' }, 404);
    if (out === 'full') return c.json({ error: 'limit_reached' }, 409);
    return c.json({ id, ...out }, out.created ? 201 : 200);
  });

  api.get('/lists/:id', async (c) => {
    const userId = c.get('tokenUser');
    const list = await liveList(db, userId, c.req.param('id'));
    if (!list) return c.json({ error: 'not_found' }, 404);
    const [groups, items] = await Promise.all([
      rows<ShoppingGroup>(
        db,
        'shoppingGroups',
        userId,
        eq(shoppingGroups.listId, list.id),
        eq(shoppingGroups.deleted, false),
      ),
      rows<ShoppingItem>(
        db,
        'shoppingItems',
        userId,
        eq(shoppingItems.listId, list.id),
        eq(shoppingItems.deleted, false),
      ),
    ]);
    const extras = await extrasOf(
      db,
      userId,
      items.map((i) => i.id),
    );
    const view = buildShoppingList(list.id, { groups, items, ...extras });
    // Where the app shows a ticked entry (in its place or put away) is no matter of a program: open or done.
    const open = (entries: readonly ShoppingEntry[] = []) =>
      entries.filter((e) => e.doneAt === null).map(entryJson);
    const inGroup = new Map(view.groups.map((g) => [g.group.id, g.entries]));
    const all = allEntries(view);
    const done = all.filter((e) => e.doneAt !== null).sort((a, b) => b.doneAt! - a.doneAt!);
    return c.json({
      id: list.id,
      name: shoppingListName(list),
      openCount: all.length - done.length,
      doneCount: done.length,
      items: open(view.ungrouped),
      // Also groups without an open entry: something can be added to them.
      groups: view.allGroups.map((g) => ({
        id: g.id,
        name: g.name,
        items: open(inGroup.get(g.id)),
      })),
      done: done.map((e) => ({ ...entryJson(e), doneAt: e.doneAt })),
    });
  });

  /** Into the trash, like in the app: only the list is deleted, its entries come back with it. */
  api.delete('/lists/:id', async (c) => {
    const userId = c.get('tokenUser');
    const found = await serverWrite(db, userId, async ({ tx, put }) => {
      const list = await liveList(tx, userId, c.req.param('id'));
      if (list) put('shoppingLists', list, { ...list, deleted: true });
      return !!list;
    });
    return found ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
  });

  /** New entries at the end. One whose id exists already (a repeated request) changes nothing. */
  api.post('/lists/:id/items', async (c) => {
    const body = await parseJson(c, itemsSchema);
    if (!body.ok) return body.response;
    const userId = c.get('tokenUser');
    const listId = c.req.param('id');
    const groupId = body.data.groupId ?? null;
    const sent = body.data.items.map((i) => ({ id: i.id ?? uuidv7(), text: i.text }));
    const out = await serverWrite(db, userId, async ({ tx, put }) => {
      if (!(await liveList(tx, userId, listId))) return 'not_found';
      const ids = sent.map((i) => i.id);
      const known = new Set(
        (await rows<ShoppingItem>(tx, 'shoppingItems', userId, inArray(shoppingItems.id, ids))).map(
          (i) => i.id,
        ),
      );
      const fresh = sent.filter((i) => !known.has(i.id));
      if (fresh.length > 0) {
        if (groupId !== null) {
          const [group] = await tx
            .select({ n: count() })
            .from(shoppingGroups)
            .where(
              and(
                eq(shoppingGroups.userId, userId),
                eq(shoppingGroups.id, groupId),
                eq(shoppingGroups.listId, listId),
                eq(shoppingGroups.deleted, false),
              ),
            );
          if (!group?.n) return 'group_not_found';
        }
        // Deleted ones too: one that comes back never shares its position with a new one.
        const all = await rows<ShoppingItem>(tx, 'shoppingItems', userId, eq(shoppingItems.listId, listId));
        if (all.filter((i) => !i.deleted).length + fresh.length > MAX_API_LIST_ENTRIES) return 'full';
        const first = nextPosition(all);
        fresh.forEach(({ id, text }, i) =>
          put<ShoppingItem>('shoppingItems', undefined, {
            id,
            deleted: false,
            listId,
            groupId,
            text,
            autoNamed: null,
            position: first + i * SHOPPING_STEP,
          }),
        );
      }
      return { items: sent.map(({ id }) => ({ id, created: !known.has(id) })), created: fresh.length > 0 };
    });
    if (out === 'full') return c.json({ error: 'limit_reached' }, 409);
    if (typeof out === 'string') return c.json({ error: out }, 404);
    return c.json({ items: out.items }, out.created ? 201 : 200);
  });

  /** Ticks an entry or takes it back; writes only the tick, never the entry. */
  api.put('/items/:id/done', async (c) => {
    const body = await parseJson(c, doneSchema);
    if (!body.ok) return body.response;
    const { done } = body.data;
    const userId = c.get('tokenUser');
    const itemId = c.req.param('id');
    const out = await serverWrite(db, userId, async ({ tx, put }) => {
      const entry = await liveEntry(tx, userId, itemId);
      if (!entry) return null;
      const { check } = entry;
      const before = check && !check.deleted ? check.doneAt : null;
      if ((before !== null) === done) return { doneAt: before };
      const doneAt = done ? Date.now() : null;
      put<ShoppingCheck>('shoppingChecks', check, {
        ...check,
        id: shoppingCheckId(itemId),
        itemId,
        doneAt,
        // Ticked by a program it stands in its place like any other.
        hiddenAt: null,
        deleted: false,
      });
      return { doneAt };
    });
    return out ? c.json({ id: itemId, done, ...out }) : c.json({ error: 'not_found' }, 404);
  });

  /** Deletes an entry with its photo records; its tick stays, as in the app. */
  api.delete('/items/:id', async (c) => {
    const userId = c.get('tokenUser');
    const found = await serverWrite(db, userId, async ({ tx, put }) => {
      const entry = await liveEntry(tx, userId, c.req.param('id'));
      if (!entry) return false;
      put('shoppingItems', entry.item, { ...entry.item, deleted: true });
      for (const p of entry.photos) put('shoppingPhotos', p, { ...p, deleted: true });
      return true;
    });
    return found ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
  });

  app.route('/', api);
  return app;
}
