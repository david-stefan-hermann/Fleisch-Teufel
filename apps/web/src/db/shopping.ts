/**
 * Shopping lists: every read and write of the five synced tables. What a list shows and which record moves
 * where is decided by the pure half in `packages/shared/src/shopping.ts`; here each action is one transaction
 * and hands back the steps that undo it (`runUndo`; empty when nothing changed).
 *
 * - The tick of an entry is a record of its own (`shoppingChecks`), so ticking and editing on two devices
 *   both stay. Taking it back writes `doneAt: null`, never a tombstone. A ticked entry keeps its place until
 *   `hideDoneShoppingEntries` puts it away (`hiddenAt` on the same record).
 * - Deleting an entry deletes its photo records; its tick stays. Deleting a list deletes only the list: what
 *   is in it lives on and comes back from the trash with it (`purgeRecords` in `trash.ts` ends that).
 * - A new list is only its draft in `kv` until its first entry or name (`startNewShoppingList`).
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  allEntries,
  applySort,
  buildShoppingList,
  byPosition,
  countShoppingLists,
  emptiedGroup,
  nextPosition,
  oneLine,
  placeBehind,
  placedEntries,
  placeInOrder,
  placeRows,
  SHOPPING_PHOTOS_TEXT,
  SHOPPING_STEP,
  shoppingCheckId,
  splitEntries,
  uuidv7,
  uuidv7Timestamp,
  type ItemPlacement,
  type PositionChange,
  type ShoppingCounts,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListView,
  type ShoppingRecords,
  type ShoppingSortGroup,
  type SyncTable,
} from '@ft/shared';
import Dexie from 'dexie';
import { markStoredEntries, type UndoStep, type UserDb } from './dexie';
import { appendDraftPhotos, readDraftPhotos, readImage } from './draftPhotos';
import { storePhotoBytes } from './photos';
import { deleteRecord, patchRecord, saveRecord } from './write';

/** The tables a list's content is deleted from when the list leaves the trash for good. */
export const SHOPPING_CONTENT = ['shoppingGroups', 'shoppingItems', 'shoppingPhotos'] as const;

/** One transaction over everything a shopping list action may touch. */
function write<T>(db: UserDb, fn: () => Promise<T>): Promise<T> {
  return db.transaction(
    'rw',
    [
      db.shoppingLists,
      db.shoppingGroups,
      db.shoppingItems,
      db.shoppingChecks,
      db.shoppingPhotos,
      db.photos,
      db.kv,
      db.outbox,
    ],
    fn,
  );
}

// ---------------------------------------------------------------- reading

/**
 * The entries of a list, or of all, without the deleted ones: those stay on the device for good, so nothing a
 * list does reads them (`gone`, `dexie.ts`). As soon as one entry has no mark (an older app version wrote it)
 * all are read: slower, but none is ever missing. `markOldEntries` ends that.
 */
async function livingItems(db: UserDb, listId?: string): Promise<ShoppingItem[]> {
  const t = db.shoppingItems;
  const all = () => (listId === undefined ? t.toCollection() : t.where('listId').equals(listId));
  const [living, marked, count] = await Promise.all(
    listId === undefined
      ? [t.where('gone').equals(0).toArray(), t.orderBy('gone').count(), all().count()]
      : [
          t.where('[listId+gone]').equals([listId, 0]).toArray(),
          t.where('[listId+gone]').between([listId, 0], [listId, 1], true, true).count(),
          all().count(),
        ],
  );
  return (marked === count ? living : await all().toArray()).filter((i) => !i.deleted);
}

/** Marks what an older app version wrote after this one had been here (`livingItems`). Runs after every sync. */
export async function markOldEntries(db: UserDb): Promise<void> {
  const t = db.shoppingItems;
  await db.transaction('rw', t, async () => {
    if ((await t.orderBy('gone').count()) !== (await t.count())) await markStoredEntries(db.table(t.name));
  });
}

/** The ticks and photos of entries. */
async function extrasOf(db: UserDb, items: readonly ShoppingItem[]) {
  const ids = items.map((i) => i.id);
  const [checks, photos] = await Promise.all([
    db.shoppingChecks.bulkGet(ids.map(shoppingCheckId)),
    db.shoppingPhotos.where('itemId').anyOf(ids).toArray(),
  ]);
  return { checks: checks.filter((c) => c !== undefined), photos };
}

/** What a list is made of, without its deleted entries. */
async function recordsOf(db: UserDb, listId: string): Promise<ShoppingRecords> {
  const [groups, items] = await Promise.all([
    db.shoppingGroups.where('listId').equals(listId).toArray(),
    livingItems(db, listId),
  ]);
  return { groups, items, ...(await extrasOf(db, items)) };
}

/** The list (also a deleted one: check `deleted`) and what it shows; null when this device does not have it. */
export async function readShoppingList(
  db: UserDb,
  listId: string,
): Promise<{ list: ShoppingList; view: ShoppingListView } | null> {
  const list = await db.shoppingLists.get(listId);
  return list ? { list, view: buildShoppingList(listId, await recordsOf(db, listId)) } : null;
}

/** All lists that are not deleted, in their order. */
export async function readShoppingLists(db: UserDb): Promise<ShoppingList[]> {
  return (await db.shoppingLists.filter((l) => !l.deleted).toArray()).sort(byPosition);
}

/** Open and ticked entries of every list, deleted lists included (the trash shows them too). */
export async function readShoppingCounts(db: UserDb): Promise<Map<string, ShoppingCounts>> {
  const items = await livingItems(db);
  return countShoppingLists({ items, ...(await extrasOf(db, items)) });
}

// ---------------------------------------------------------------- the draft (device only)

/** What waits in the field of a list. Photos wait beside it as bytes (`shoppingDraftPhotosKey`, `draftPhotos.ts`). */
export interface ShoppingDraft {
  text: string;
  /** The list has no record yet. */
  isNew: boolean;
}

const draftKey = (listId: string) => `shoppingDraft:${listId}`;
/** `kv` key of the photos waiting to be sent, for `readDraftPhotos` and `removeDraftPhoto`. */
export const shoppingDraftPhotosKey = (listId: string) => `shoppingDraftPhotos:${listId}`;

export async function readShoppingDraft(db: UserDb, listId: string): Promise<ShoppingDraft | null> {
  return ((await db.kv.get(draftKey(listId)))?.value as ShoppingDraft | undefined) ?? null;
}

/** Begins a new list; its record comes with the first entry or name. Returns its id. */
export async function startNewShoppingList(db: UserDb): Promise<string> {
  const id = uuidv7();
  await db.kv.put({ key: draftKey(id), value: { text: '', isNew: true } satisfies ShoppingDraft });
  return id;
}

/** Keeps the text typed into the field. An empty one leaves no draft behind, unless the list is only that. */
export async function writeShoppingDraftText(db: UserDb, listId: string, text: string): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const isNew = (await readShoppingDraft(db, listId))?.isNew ?? false;
    if (text || isNew) await db.kv.put({ key: draftKey(listId), value: { text, isNew } });
    else await db.kv.delete(draftKey(listId));
  });
}

/**
 * One more photo (already compressed) waits to be sent. One by one, so a device never holds several big ones. A new
 * list that was left meanwhile takes none.
 */
export async function addShoppingDraftPhoto(db: UserDb, listId: string, image: Blob): Promise<void> {
  const read = await readImage(image);
  await db.transaction('rw', [db.kv, db.shoppingLists], async () => {
    if (!(await db.shoppingLists.get(listId)) && !(await readShoppingDraft(db, listId))?.isNew) return;
    await appendDraftPhotos(db, shoppingDraftPhotosKey(listId), [read]);
  });
}

/** Leaving a list: a new one without an entry and without a name goes, with what waited in its field. */
export async function leaveShoppingList(db: UserDb, listId: string): Promise<void> {
  await db.transaction('rw', [db.kv, db.shoppingLists], async () => {
    if (!(await readShoppingDraft(db, listId))?.isNew || (await db.shoppingLists.get(listId))) return;
    await db.kv.bulkDelete([draftKey(listId), shoppingDraftPhotosKey(listId)]);
  });
}

/** A new list on a page nobody closed keeps what was typed for this long. */
const LOST_DRAFT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Removes what waits in the field of lists nobody can open any more: a new one whose page never got to leave it (the
 * app was ended on it), and one removed from the trash for good, also on another device. Else its text and photos stayed
 * on the device and counted as a draft for good. Runs after every sync.
 */
export async function pruneShoppingDrafts(db: UserDb, now = Date.now()): Promise<void> {
  await db.transaction('rw', [db.kv, db.shoppingLists], async () => {
    for (const key of await db.kv.where('key').startsWith('shoppingDraft').primaryKeys()) {
      const listId = key.slice(key.indexOf(':') + 1);
      const list = await db.shoppingLists.get(listId);
      // The id of a new list says when it was begun.
      const lost = list ? list.deleted && !!list.purgedAt : uuidv7Timestamp(listId) < now - LOST_DRAFT_MS;
      if (lost) await db.kv.delete(key);
    }
  });
}

/**
 * The list's record, made now if the list is still a draft. A deleted list stays deleted: what is added to it
 * is hidden and comes back with it. False: this device knows neither a record nor a draft of it.
 */
async function ensureList(db: UserDb, listId: string, name = ''): Promise<boolean> {
  if (await db.shoppingLists.get(listId)) return true;
  const draft = await readShoppingDraft(db, listId);
  if (!draft?.isNew) return false;
  const position = nextPosition(await db.shoppingLists.toArray());
  await saveRecord(db, 'shoppingLists', { id: listId, name, position });
  if (draft.text) await db.kv.put({ key: draftKey(listId), value: { ...draft, isNew: false } });
  else await db.kv.delete(draftKey(listId));
  return true;
}

// ---------------------------------------------------------------- helpers

/** Patches living records and remembers the values they had. */
async function patchWithUndo<
  T extends 'shoppingLists' | 'shoppingGroups' | 'shoppingItems' | 'shoppingChecks' | 'shoppingPhotos',
>(db: UserDb, table: T, changes: readonly ({ id: string } & Record<string, unknown>)[]): Promise<UndoStep[]> {
  const undo: UndoStep[] = [];
  for (const { id, ...fields } of changes) {
    const prev = (await db.syncTable(table).get(id)) as Record<string, unknown> | undefined;
    if (!prev || prev.deleted || Object.keys(fields).every((k) => (prev[k] ?? null) === fields[k])) continue;
    await patchRecord(db, table, id, fields as never);
    undo.push({
      kind: 'patch',
      table,
      id,
      fields: Object.fromEntries(Object.keys(fields).map((k) => [k, prev[k] ?? null])),
    });
  }
  return undo;
}

/** Deletes the living ones of `ids`; the step brings back exactly those. */
async function deleteWithUndo(db: UserDb, table: SyncTable, ids: readonly string[]): Promise<UndoStep[]> {
  const gone: string[] = [];
  for (const id of ids) {
    const record = await db.syncTable(table).get(id);
    if (!record || record.deleted) continue;
    await deleteRecord(db, table, id);
    gone.push(id);
  }
  return gone.length ? [{ kind: 'restore', table, ids: gone }] : [];
}

async function photoIdsOf(db: UserDb, itemIds: readonly string[]): Promise<string[]> {
  return db.shoppingPhotos.where('itemId').anyOf(itemIds).primaryKeys();
}

const itemChanges = (items: readonly ItemPlacement[]) => items.map((i) => ({ ...i }));
const positionChanges = (rows: readonly PositionChange[]) => rows.map((r) => ({ ...r }));

// ---------------------------------------------------------------- lists

/** Names the list (a blank name changes nothing); a new list gets its record with it. */
export async function renameShoppingList(db: UserDb, listId: string, name: string): Promise<UndoStep[]> {
  const next = oneLine(name);
  if (!next) return [];
  return write(db, async () => {
    if (!(await db.shoppingLists.get(listId))) {
      await ensureList(db, listId, next);
      return [];
    }
    return patchWithUndo(db, 'shoppingLists', [{ id: listId, name: next }]);
  });
}

/** Moves lists to the trash. Only the lists: their entries stay as they are and come back with them. */
export async function deleteShoppingLists(db: UserDb, listIds: readonly string[]): Promise<UndoStep[]> {
  return write(db, () => deleteWithUndo(db, 'shoppingLists', listIds));
}

/** The overview in a new order: `order` as shown after the drop, `moved` the dragged lists. */
export async function moveShoppingLists(
  db: UserDb,
  order: readonly string[],
  moved: readonly string[],
): Promise<UndoStep[]> {
  return write(db, async () =>
    patchWithUndo(
      db,
      'shoppingLists',
      positionChanges(placeInOrder(await readShoppingLists(db), order, moved)),
    ),
  );
}

/** Tombstones for everything in a list; runs in the transaction of `purgeRecords`. */
export async function deleteShoppingContent(db: UserDb, listId: string): Promise<void> {
  const groups = await db.shoppingGroups.where('listId').equals(listId).primaryKeys();
  const items = await db.shoppingItems.where('listId').equals(listId).primaryKeys();
  await deleteWithUndo(db, 'shoppingPhotos', await photoIdsOf(db, items));
  await deleteWithUndo(db, 'shoppingItems', items);
  await deleteWithUndo(db, 'shoppingGroups', groups);
}

// ---------------------------------------------------------------- entries

export interface AddedEntries {
  /** The new entries in their order; empty when there was nothing to add. */
  ids: string[];
  undo: UndoStep[];
}

const NOTHING_ADDED: AddedEntries = { ids: [], undo: [] };

/** The position behind every entry of a list, deleted ones too: one that comes back never ties with a new one. */
async function nextEntryPosition(db: UserDb, listId: string): Promise<number> {
  const last = await db.shoppingItems
    .where('[listId+position]')
    .between([listId, Dexie.minKey], [listId, Dexie.maxKey])
    .last();
  return nextPosition(last ? [last] : []);
}

/** New entries at the end of the entries without a group (runs in the caller's transaction). */
async function insertEntries(
  db: UserDb,
  listId: string,
  texts: readonly string[],
  autoNamed: true | null = null,
): Promise<AddedEntries> {
  if (texts.length === 0 || !(await ensureList(db, listId))) return NOTHING_ADDED;
  let position = await nextEntryPosition(db, listId);
  const ids: string[] = [];
  for (const text of texts) {
    const id = uuidv7();
    await saveRecord(db, 'shoppingItems', { id, listId, groupId: null, text, autoNamed, position });
    ids.push(id);
    position += SHOPPING_STEP;
  }
  return { ids, undo: [{ kind: 'delete', table: 'shoppingItems', ids }] };
}

/** Adds entries without touching what waits in the field (the food search); every line is one. */
export async function addShoppingEntries(db: UserDb, listId: string, text: string): Promise<AddedEntries> {
  return write(db, () => insertEntries(db, listId, splitEntries(text)));
}

/**
 * Sends the field: every line of `text` becomes an entry, the waiting photos belong to the first one; photos
 * without a text get an entry "Fotos". Empties the field. Nothing to send: changes nothing.
 */
export async function sendShoppingDraft(db: UserDb, listId: string, text: string): Promise<AddedEntries> {
  return write(db, async () => {
    const photos = await readDraftPhotos(db, shoppingDraftPhotosKey(listId));
    const texts = splitEntries(text);
    const onlyPhotos = texts.length === 0 && photos.length > 0;
    const added = onlyPhotos
      ? await insertEntries(db, listId, [SHOPPING_PHOTOS_TEXT], true)
      : await insertEntries(db, listId, texts);
    if (added.ids.length === 0) return added;
    const photoRecords: string[] = [];
    for (const [i, p] of photos.entries()) {
      const id = uuidv7();
      const photoId = await storePhotoBytes(db, p.bytes, p.type);
      const position = (i + 1) * SHOPPING_STEP;
      await saveRecord(db, 'shoppingPhotos', { id, itemId: added.ids[0]!, photoId, position });
      photoRecords.push(id);
    }
    await db.kv.bulkDelete([draftKey(listId), shoppingDraftPhotosKey(listId)]);
    if (photoRecords.length) added.undo.push({ kind: 'delete', table: 'shoppingPhotos', ids: photoRecords });
    return added;
  });
}

/**
 * Changes an entry: the first line is its new text (photos, group, place and tick stay), every further line becomes an
 * open entry of its own right behind it (`ids`). A blank text changes nothing. From then on an entry "Fotos" is an
 * ordinary one. One undo for all of it.
 */
export async function editShoppingEntry(db: UserDb, itemId: string, text: string): Promise<AddedEntries> {
  const [first, ...more] = splitEntries(text);
  if (first === undefined) return NOTHING_ADDED;
  return write(db, async () => {
    const item = await db.shoppingItems.get(itemId);
    if (!item || item.deleted) return NOTHING_ADDED;
    const undo =
      item.text === first
        ? []
        : await patchWithUndo(db, 'shoppingItems', [{ id: itemId, text: first, autoNamed: null }]);
    if (more.length === 0) return { ids: [], undo };
    const { listId } = item;
    const texts = new Map(more.map((line) => [uuidv7(), line]));
    const ids = [...texts.keys()];
    const placed = placeBehind(await recordsOf(db, listId), listId, itemId, ids);
    for (const { id, groupId, position } of placed) {
      const line = texts.get(id);
      if (line !== undefined)
        await saveRecord(db, 'shoppingItems', { id, listId, groupId, text: line, autoNamed: null, position });
    }
    const pushed = await patchWithUndo(
      db,
      'shoppingItems',
      itemChanges(placed.filter((p) => !texts.has(p.id))),
    );
    return { ids, undo: [{ kind: 'delete', table: 'shoppingItems', ids }, ...undo, ...pushed] };
  });
}

const OPEN = { doneAt: null, hiddenAt: null };

/**
 * Ticks entries or takes them back; those already so stay as they are. Writes only the ticks, never the entries. A
 * ticked entry keeps its place, one taken back returns to it, also out of "Erledigt".
 */
export async function setShoppingDone(
  db: UserDb,
  itemIds: readonly string[],
  done: boolean,
): Promise<UndoStep[]> {
  return write(db, async () => {
    const fields = done ? { doneAt: Date.now() + db.clockOffset, hiddenAt: null } : OPEN;
    const undo: UndoStep[] = [];
    for (const itemId of itemIds) {
      const id = shoppingCheckId(itemId);
      const check = await db.shoppingChecks.get(id);
      const before =
        check && !check.deleted ? { doneAt: check.doneAt, hiddenAt: check.hiddenAt ?? null } : OPEN;
      if ((before.doneAt !== null) === done) continue;
      if (check) await patchRecord(db, 'shoppingChecks', id, { ...fields, deleted: false });
      else await saveRecord(db, 'shoppingChecks', { id, itemId, ...fields });
      undo.push({ kind: 'patch', table: 'shoppingChecks', id, fields: before });
    }
    return undo;
  });
}

/** "Abgehakte ausblenden": the entries ticked now go into "Erledigt"; one ticked later keeps its place. */
export async function hideDoneShoppingEntries(db: UserDb, listId: string): Promise<UndoStep[]> {
  return write(db, async () => {
    const now = Date.now() + db.clockOffset;
    const ticked = placedEntries(buildShoppingList(listId, await recordsOf(db, listId))).filter(
      (e) => e.doneAt !== null,
    );
    return patchWithUndo(
      db,
      'shoppingChecks',
      // Ticked by a device whose clock is ahead: the mark never lies before its tick.
      ticked.map((e) => ({ id: shoppingCheckId(e.item.id), hiddenAt: Math.max(now, e.doneAt!) })),
    );
  });
}

/** Deletes entries with their photo records; their ticks stay. */
export async function deleteShoppingEntries(db: UserDb, itemIds: readonly string[]): Promise<UndoStep[]> {
  return write(db, async () => [
    ...(await deleteWithUndo(db, 'shoppingPhotos', await photoIdsOf(db, itemIds))),
    ...(await deleteWithUndo(db, 'shoppingItems', itemIds)),
  ]);
}

/** "Alle abgehakten Einträge löschen": those in their place and those put away. */
export async function deleteDoneShoppingEntries(db: UserDb, listId: string): Promise<UndoStep[]> {
  return write(db, async () => {
    const view = buildShoppingList(listId, await recordsOf(db, listId));
    return deleteShoppingEntries(
      db,
      allEntries(view).flatMap((e) => (e.doneAt === null ? [] : [e.item.id])),
    );
  });
}

/** Rows of a list dragged to another place (`placeRows`): entries, group heads or several at once. */
export async function moveShoppingRows(
  db: UserDb,
  listId: string,
  order: readonly string[],
  moved: readonly string[],
): Promise<UndoStep[]> {
  return write(db, async () => {
    const { items, groups } = placeRows(await recordsOf(db, listId), listId, order, moved);
    return [
      ...(await patchWithUndo(db, 'shoppingItems', itemChanges(items))),
      ...(await patchWithUndo(db, 'shoppingGroups', positionChanges(groups))),
    ];
  });
}

// ---------------------------------------------------------------- groups

/**
 * Entries to the end of a group (null: out of every group), in the order the list has them. Those already
 * there stay where they are. Runs in the caller's transaction.
 */
async function appendToGroup(
  db: UserDb,
  listId: string,
  itemIds: readonly string[],
  groupId: string | null,
): Promise<UndoStep[]> {
  const { groups, items } = await recordsOf(db, listId);
  const living = groups.filter((g) => !g.deleted).sort(byPosition);
  // The rank of the group as shown: without a group first, then the groups in their order.
  const rank = new Map(living.map((g, i) => [g.id, i + 1]));
  const rankOf = (id: string | null) => (id === null ? 0 : (rank.get(id) ?? 0));
  const wanted = new Set(itemIds);
  const rows = items
    .filter((i) => wanted.has(i.id) && !i.deleted && rankOf(i.groupId) !== rankOf(groupId))
    .sort((a, b) => rankOf(a.groupId) - rankOf(b.groupId) || byPosition(a, b));
  const first = await nextEntryPosition(db, listId);
  return patchWithUndo(
    db,
    'shoppingItems',
    rows.map(({ id }, i) => ({ id, groupId, position: first + i * SHOPPING_STEP })),
  );
}

/**
 * A group with these entries, behind the others. One of this name that went out of sight with its last entry
 * (`emptiedGroup`) comes back instead, at its old place and spelled as typed now; undo empties it again. So the
 * groups of last week are not there twice, two devices that do this at once end up with one, and a program that
 * knows the group's id keeps its target. A blank name makes none (`id: null`).
 */
export async function createShoppingGroup(
  db: UserDb,
  listId: string,
  name: string,
  itemIds: readonly string[],
): Promise<{ id: string | null; undo: UndoStep[] }> {
  const label = oneLine(name);
  if (!label) return { id: null, undo: [] };
  return write(db, async () => {
    const known = emptiedGroup(buildShoppingList(listId, await recordsOf(db, listId)), label);
    if (known) {
      const renamed = await patchWithUndo(db, 'shoppingGroups', [{ id: known.id, name: label }]);
      return { id: known.id, undo: [...renamed, ...(await appendToGroup(db, listId, itemIds, known.id))] };
    }
    const id = uuidv7();
    const position = nextPosition(await db.shoppingGroups.where('listId').equals(listId).toArray());
    await saveRecord(db, 'shoppingGroups', { id, listId, name: label, position });
    const moved = await appendToGroup(db, listId, itemIds, id);
    return { id, undo: [{ kind: 'delete', table: 'shoppingGroups', ids: [id] }, ...moved] };
  });
}

/** Names a group; a blank name changes nothing. */
export async function renameShoppingGroup(db: UserDb, groupId: string, name: string): Promise<UndoStep[]> {
  const next = oneLine(name);
  if (!next) return [];
  return write(db, () => patchWithUndo(db, 'shoppingGroups', [{ id: groupId, name: next }]));
}

/** "Gruppe auflösen": its entries (ticked ones too) go to the end of those without a group, the group goes. */
export async function dissolveShoppingGroup(db: UserDb, groupId: string): Promise<UndoStep[]> {
  return write(db, async () => {
    const group = await db.shoppingGroups.get(groupId);
    if (!group || group.deleted) return [];
    const items = await livingItems(db, group.listId);
    const inside = items.filter((i) => i.groupId === groupId).map((i) => i.id);
    return [
      ...(await appendToGroup(db, group.listId, inside, null)),
      ...(await deleteWithUndo(db, 'shoppingGroups', [groupId])),
    ];
  });
}

// ---------------------------------------------------------------- photos

/** Deletes photos of entries (ids of `shoppingPhotos`, not of the pictures). */
export async function deleteShoppingPhotos(db: UserDb, ids: readonly string[]): Promise<UndoStep[]> {
  return write(db, () => deleteWithUndo(db, 'shoppingPhotos', ids));
}

/** Moves photos behind those of another entry; the ones already there stay. A deleted entry takes none. */
export async function moveShoppingPhotos(
  db: UserDb,
  ids: readonly string[],
  itemId: string,
): Promise<UndoStep[]> {
  return write(db, async () => {
    const item = await db.shoppingItems.get(itemId);
    if (!item || item.deleted) return [];
    const wanted = new Set(ids);
    const moved = (await db.shoppingPhotos.bulkGet([...wanted])).filter(
      (p) => p !== undefined && p.itemId !== itemId,
    );
    const first = nextPosition(await db.shoppingPhotos.where('itemId').equals(itemId).toArray());
    return patchWithUndo(
      db,
      'shoppingPhotos',
      moved.map((p, i) => ({ id: p!.id, itemId, position: first + i * SHOPPING_STEP })),
    );
  });
}

// ---------------------------------------------------------------- sorting with the AI

/**
 * Applies the AI's answer to the list as it is now (`applySort`). `sent`: `updatedAt` of the entries as they
 * were sent; what changed since stays. A list deleted meanwhile stays as it was. `sorted` counts the entries the answer placed.
 */
export async function applyShoppingSort(
  db: UserDb,
  listId: string,
  answer: readonly ShoppingSortGroup[],
  sent: ReadonlyMap<string, number>,
): Promise<{ sorted: number; undo: UndoStep[] }> {
  return write(db, async () => {
    if ((await db.shoppingLists.get(listId))?.deleted !== false) return { sorted: 0, undo: [] };
    // With the deleted entries: what is sorted goes behind those of its group too.
    const items = await db.shoppingItems.where('listId').equals(listId).toArray();
    const records = { ...(await recordsOf(db, listId)), items };
    const changes = applySort(listId, records, answer, sent, uuidv7);
    for (const g of changes.newGroups) await saveRecord(db, 'shoppingGroups', { ...g, listId });
    const moved = await patchWithUndo(db, 'shoppingItems', itemChanges(changes.items));
    const created: UndoStep[] = changes.newGroups.length
      ? [{ kind: 'delete', table: 'shoppingGroups', ids: changes.newGroups.map((g) => g.id) }]
      : [];
    return { sorted: changes.sorted, undo: [...created, ...moved] };
  });
}
