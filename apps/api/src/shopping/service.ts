/**
 * What programs outside the app can do with the shopping lists: the one place behind the routes
 * (`routes/shopping.ts`) and the tools of the MCP server (`routes/mcp.ts`). What a list shows and where a row
 * goes comes from the same functions as in the app (`packages/shared/src/shopping.ts`), and every write goes
 * through the sync (`serverWrite`), so the devices get it with their next pull.
 *
 * A refusal is a `ShoppingError`; thrown inside a write it leaves everything as it was. Unknown, deleted, in a
 * deleted list and somebody else's are all the same `not_found`.
 */
import {
  allEntries,
  buildShoppingList,
  byPosition,
  countShoppingLists,
  idSchema,
  MAX_SHOPPING_LIST_NAME,
  MAX_SHOPPING_TEXT,
  nextPosition,
  oneLine,
  placeRows,
  SHOPPING_STEP,
  shoppingCheckId,
  shoppingGroupKey,
  shoppingItemSchema,
  shoppingListName,
  uuidv7,
  type ShoppingCheck,
  type ShoppingEntry,
  type ShoppingGroup,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingPhoto,
  type ShoppingRecords,
  type SyncTable,
} from '@ft/shared';
import { and, eq, inArray, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import {
  shoppingChecks,
  shoppingGroups,
  shoppingItems,
  shoppingLists,
  shoppingPhotos,
  syncTables,
} from '../db/schema.js';
import { serverWrite, type ServerWriter } from '../sync/serverWrite.js';
import { toWire } from '../sync/service.js';

/** Entries of one request. */
export const MAX_API_ITEMS = 100;
/** What a program may fill an account up to; the app itself has no such limit. */
export const MAX_API_LISTS = 200;
export const MAX_API_LIST_ENTRIES = 1000;

export type ShoppingErrorCode = 'not_found' | 'group_not_found' | 'limit_reached' | 'name_mismatch';

export class ShoppingError extends Error {
  constructor(
    readonly code: ShoppingErrorCode,
    /** For the caller only, never for the log: may hold texts of the person. */
    readonly detail?: string,
  ) {
    super(code);
  }
}

// ---------------------------------------------------------------- input

/** One line of text. PostgreSQL refuses a NUL, half an emoji would be stored as another character. */
export const lineSchema = (max: number) =>
  z
    .string()
    .max(max * 2)
    .refine((s) => !s.includes('\0') && !/\p{Surrogate}/u.test(s), 'invalid characters')
    .transform(oneLine)
    .pipe(z.string().min(1).max(max));

export const entryTextSchema = lineSchema(MAX_SHOPPING_TEXT);
export const itemIdSchema = shoppingItemSchema.shape.id;
export const newListSchema = z.object({
  id: idSchema.optional(),
  name: lineSchema(MAX_SHOPPING_LIST_NAME),
});
export const newItemsSchema = z.object({
  groupId: idSchema.nullable().optional(),
  items: z
    .array(z.object({ id: itemIdSchema.optional(), text: entryTextSchema }))
    .min(1)
    .max(MAX_API_ITEMS)
    .refine((items) => {
      const ids = items.flatMap((i) => i.id ?? []);
      return new Set(ids).size === ids.length;
    }, 'duplicate ids'),
});

// ---------------------------------------------------------------- reading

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

async function liveList(db: Read, userId: string, id: string): Promise<ShoppingList> {
  const [list] = await rows<ShoppingList>(
    db,
    'shoppingLists',
    userId,
    eq(shoppingLists.id, id),
    eq(shoppingLists.deleted, false),
  );
  if (!list) throw new ShoppingError('not_found');
  return list;
}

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

/** The live records of a list. */
async function recordsOf(db: Read, userId: string, listId: string): Promise<ShoppingRecords> {
  const [groups, items] = await Promise.all([
    rows<ShoppingGroup>(
      db,
      'shoppingGroups',
      userId,
      eq(shoppingGroups.listId, listId),
      eq(shoppingGroups.deleted, false),
    ),
    rows<ShoppingItem>(
      db,
      'shoppingItems',
      userId,
      eq(shoppingItems.listId, listId),
      eq(shoppingItems.deleted, false),
    ),
  ]);
  const extras = await extrasOf(
    db,
    userId,
    items.map((i) => i.id),
  );
  return { groups, items, ...extras };
}

/** What a change of an entry needs of it. */
interface Entry {
  item: ShoppingItem;
  /** Also a deleted one: its version counts. */
  check: ShoppingCheck | undefined;
  photos: ShoppingPhoto[];
}

/** An entry a list shows. */
async function liveEntry(db: Read, userId: string, id: string): Promise<Entry> {
  const [item] = await rows<ShoppingItem>(
    db,
    'shoppingItems',
    userId,
    eq(shoppingItems.id, id),
    eq(shoppingItems.deleted, false),
  );
  if (!item) throw new ShoppingError('not_found');
  await liveList(db, userId, item.listId);
  const { checks, photos } = await extrasOf(db, userId, [id]);
  if (item.autoNamed && photos.length === 0) throw new ShoppingError('not_found');
  return { item, check: checks[0], photos };
}

export async function readLists(db: Db, userId: string) {
  const [lists, items, checks, photos] = await Promise.all([
    rows<ShoppingList>(db, 'shoppingLists', userId, eq(shoppingLists.deleted, false)),
    rows<ShoppingItem>(db, 'shoppingItems', userId, eq(shoppingItems.deleted, false)),
    rows<ShoppingCheck>(db, 'shoppingChecks', userId, eq(shoppingChecks.deleted, false)),
    rows<ShoppingPhoto>(db, 'shoppingPhotos', userId, eq(shoppingPhotos.deleted, false)),
  ]);
  const counts = countShoppingLists({ items, checks, photos });
  return lists.sort(byPosition).map((l) => ({
    id: l.id,
    name: shoppingListName(l),
    openCount: counts.get(l.id)?.open ?? 0,
    doneCount: counts.get(l.id)?.done ?? 0,
  }));
}

const entryJson = ({ item, photos }: ShoppingEntry) => ({
  id: item.id,
  text: item.text,
  photoCount: photos.length,
});

export async function readList(db: Db, userId: string, listId: string) {
  const list = await liveList(db, userId, listId);
  const view = buildShoppingList(list.id, await recordsOf(db, userId, list.id));
  // Where the app shows a ticked entry (in its place or put away) is no matter of a program: open or done.
  const open = (entries: readonly ShoppingEntry[] = []) =>
    entries.filter((e) => e.doneAt === null).map(entryJson);
  const inGroup = new Map(view.groups.map((g) => [g.group.id, g.entries]));
  const all = allEntries(view);
  const done = all.filter((e) => e.doneAt !== null).sort((a, b) => b.doneAt! - a.doneAt!);
  return {
    id: list.id,
    name: shoppingListName(list),
    openCount: all.length - done.length,
    doneCount: done.length,
    items: open(view.ungrouped),
    // Also groups without an open entry: something can be added to them.
    groups: view.allGroups.map((g) => ({ id: g.id, name: g.name, items: open(inGroup.get(g.id)) })),
    done: done.map((e) => ({ ...entryJson(e), doneAt: e.doneAt })),
  };
}

// ---------------------------------------------------------------- lists

export async function createList(db: Db, userId: string, input: z.infer<typeof newListSchema>) {
  const { id = uuidv7(), name } = input;
  return serverWrite(db, userId, async ({ tx, put }) => {
    // Deleted ones too: they keep their id and their position.
    const all = await rows<ShoppingList>(tx, 'shoppingLists', userId);
    const known = all.find((l) => l.id === id);
    if (known?.deleted) throw new ShoppingError('not_found');
    if (known) return { id, name: shoppingListName(known), created: false };
    if (all.filter((l) => !l.deleted).length >= MAX_API_LISTS) throw new ShoppingError('limit_reached');
    put<ShoppingList>('shoppingLists', undefined, {
      id,
      deleted: false,
      name,
      position: nextPosition(all),
      purgedAt: null,
    });
    return { id, name, created: true };
  });
}

/**
 * Into the trash, like in the app: only the list is deleted, its entries come back with it. `name`: what the
 * caller takes the list for.
 */
export async function deleteList(db: Db, userId: string, listId: string, name?: string) {
  return serverWrite(db, userId, async ({ tx, put }) => {
    const list = await liveList(tx, userId, listId);
    if (name !== undefined) checkName('list', list.id, name, shoppingListName(list));
    put('shoppingLists', list, { ...list, deleted: true });
    return { id: list.id, name: shoppingListName(list) };
  });
}

// ---------------------------------------------------------------- entries

/**
 * An id for an entry made from outside the app. It is no UUID v7 on purpose: such an entry then counts as made before
 * every one of the app (`madeAfter`) and never makes the app forget the group it learned for that text. Time-ordered
 * among themselves, so "made last" still works for them.
 */
const outsideId = () => `x-${uuidv7()}`;

/** New entries at the end. One whose id exists already (a repeated request) changes nothing. */
export async function addItems(
  db: Db,
  userId: string,
  listId: string,
  input: z.infer<typeof newItemsSchema>,
  /** What the caller takes the group for. */
  groupName?: string,
) {
  const groupId = input.groupId ?? null;
  const sent = input.items.map((i) => ({ id: i.id ?? outsideId(), text: i.text }));
  return serverWrite(db, userId, async ({ tx, put }) => {
    const list = await liveList(tx, userId, listId);
    const ids = sent.map((i) => i.id);
    const known = new Set(
      (await rows<ShoppingItem>(tx, 'shoppingItems', userId, inArray(shoppingItems.id, ids))).map(
        (i) => i.id,
      ),
    );
    const fresh = sent.filter((i) => !known.has(i.id));
    if (fresh.length > 0) {
      if (groupId !== null) {
        const [group] = await rows<ShoppingGroup>(
          tx,
          'shoppingGroups',
          userId,
          eq(shoppingGroups.id, groupId),
          eq(shoppingGroups.listId, listId),
          eq(shoppingGroups.deleted, false),
        );
        if (!group) throw new ShoppingError('group_not_found');
        if (groupName !== undefined) checkName('group', groupId, groupName, group.name);
      }
      // Deleted ones too: one that comes back never shares its position with a new one.
      const all = await rows<ShoppingItem>(tx, 'shoppingItems', userId, eq(shoppingItems.listId, listId));
      if (all.filter((i) => !i.deleted).length + fresh.length > MAX_API_LIST_ENTRIES)
        throw new ShoppingError('limit_reached');
      const first = nextPosition(all);
      fresh.forEach(({ id, text }, i) =>
        put<ShoppingItem>('shoppingItems', undefined, {
          id,
          deleted: false,
          listId,
          groupId,
          text,
          autoNamed: null,
          origin: null,
          position: first + i * SHOPPING_STEP,
        }),
      );
    }
    return {
      list: { id: list.id, name: shoppingListName(list) },
      items: sent.map((i) => ({ ...i, created: !known.has(i.id) })),
      created: fresh.length > 0,
    };
  });
}

type Put = ServerWriter['put'];

/** Writes only the tick, never the entry; one that is so already stays as it is. */
function tick(put: Put, { item, check }: Entry, done: boolean): number | null {
  const before = check && !check.deleted ? check.doneAt : null;
  if ((before !== null) === done) return before;
  const doneAt = done ? Date.now() : null;
  put<ShoppingCheck>('shoppingChecks', check, {
    ...check,
    id: shoppingCheckId(item.id),
    itemId: item.id,
    doneAt,
    // Ticked by a program it stands in its place like any other.
    hiddenAt: null,
    deleted: false,
  });
  return doneAt;
}

/** Deletes an entry with its photo records; its tick stays, as in the app. */
function remove(put: Put, { item, photos }: Entry) {
  put('shoppingItems', item, { ...item, deleted: true });
  for (const p of photos) put('shoppingPhotos', p, { ...p, deleted: true });
}

export const setItemDone = (db: Db, userId: string, itemId: string, done: boolean) =>
  serverWrite(db, userId, async ({ tx, put }) => ({
    id: itemId,
    done,
    doneAt: tick(put, await liveEntry(tx, userId, itemId), done),
  }));

export const deleteItem = (db: Db, userId: string, itemId: string) =>
  serverWrite(db, userId, async ({ tx, put }) => remove(put, await liveEntry(tx, userId, itemId)));

// ---------------------------------------------------------------- entries named by id and text

/**
 * An entry as a model names it: the id decides, the text has to be the one the entry has. A mixed up id or an
 * entry changed since it was read is refused instead of hitting the wrong one.
 */
export interface NamedItem {
  id: string;
  text: string;
}
/** A group, named the same way. */
export interface NamedGroup {
  id: string;
  name: string;
}

function checkName(what: 'entry' | 'group' | 'list', id: string, said: string, is: string) {
  if (oneLine(said).normalize() !== oneLine(is).normalize())
    throw new ShoppingError('name_mismatch', `The ${what} ${id} is ${JSON.stringify(is)}.`);
}

/** Finds all named entries in one list, or refuses all of them. */
async function namedEntries(tx: Read, userId: string, listId: string, items: readonly NamedItem[]) {
  const list = await liveList(tx, userId, listId);
  const records = await recordsOf(tx, userId, listId);
  const shown = new Map(allEntries(buildShoppingList(listId, records)).map((e) => [e.item.id, e]));
  const checks = new Map(records.checks.map((c) => [c.itemId, c]));
  const entries = items.map(({ id, text }): Entry => {
    const entry = shown.get(id);
    if (!entry) throw new ShoppingError('not_found', `No entry ${id} in this list.`);
    checkName('entry', id, text, entry.item.text);
    return { item: entry.item, check: checks.get(id), photos: entry.photos };
  });
  return { list: { id: list.id, name: shoppingListName(list) }, records, entries };
}

const named = ({ item }: Entry): NamedItem => ({ id: item.id, text: item.text });

export const setNamedDone = (
  db: Db,
  userId: string,
  listId: string,
  items: readonly NamedItem[],
  done: boolean,
) =>
  serverWrite(db, userId, async ({ tx, put }) => {
    const { list, entries } = await namedEntries(tx, userId, listId, items);
    for (const e of entries) tick(put, e, done);
    return { list, done, items: entries.map(named) };
  });

export const deleteNamed = (db: Db, userId: string, listId: string, items: readonly NamedItem[]) =>
  serverWrite(db, userId, async ({ tx, put }) => {
    const { list, entries } = await namedEntries(tx, userId, listId, items);
    for (const e of entries) remove(put, e);
    return { list, deleted: entries.map(named) };
  });

/** Another text for an entry; group, place, tick and photos stay. */
export const changeNamed = (db: Db, userId: string, listId: string, target: NamedItem, text: string) =>
  serverWrite(db, userId, async ({ tx, put }) => {
    const { list, entries } = await namedEntries(tx, userId, listId, [target]);
    const { item } = entries[0]!;
    if (item.text !== text) put<ShoppingItem>('shoppingItems', item, { ...item, text, autoNamed: null });
    return { list, id: item.id, text, textBefore: item.text };
  });

/** To the end of a group (null: out of every group). Those already there stay where they are. */
export const moveNamed = (
  db: Db,
  userId: string,
  listId: string,
  items: readonly NamedItem[],
  group: NamedGroup | null,
) =>
  serverWrite(db, userId, async ({ tx, put }) => {
    const { list, records, entries } = await namedEntries(tx, userId, listId, items);
    const groups = new Map(records.groups.map((g) => [g.id, g]));
    if (group) {
      const target = groups.get(group.id);
      if (!target) throw new ShoppingError('group_not_found');
      checkName('group', group.id, group.name, target.name);
    }
    // An entry of a group that is gone stands without one.
    const groupOf = (i: ShoppingItem) => (i.groupId !== null && groups.has(i.groupId) ? i.groupId : null);
    const to = group?.id ?? null;
    const there = records.items.filter((i) => groupOf(i) === to).sort(byPosition);
    const moved = entries.map((e) => e.item).filter((i) => groupOf(i) !== to);
    const placed = placeRows(
      records,
      listId,
      [...(to === null ? [] : [shoppingGroupKey(to)]), ...there.map((i) => i.id), ...moved.map((i) => i.id)],
      moved.map((i) => i.id),
    );
    const byId = new Map(records.items.map((i) => [i.id, i]));
    for (const { id, groupId, position } of placed.items) {
      const item = byId.get(id)!;
      put<ShoppingItem>('shoppingItems', item, { ...item, groupId, position });
    }
    return { list, group, items: entries.map(named) };
  });
