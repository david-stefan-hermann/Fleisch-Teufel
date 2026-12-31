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
  formerGroups,
  knownEntries,
  nextPosition,
  oneLine,
  placeBehind,
  placedEntries,
  placeInOrder,
  placeRows,
  likeShoppingFood,
  sameShoppingFood,
  SHOPPING_PHOTOS_TEXT,
  SHOPPING_STEP,
  shoppingCheckId,
  shoppingTextKey,
  splitEntries,
  uuidv7,
  uuidv7Timestamp,
  type ItemPlacement,
  type KnownEntry,
  type PlanShoppingLine,
  type PositionChange,
  type ShoppingCounts,
  type ShoppingEntry,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListView,
  type ShoppingRecords,
  type ShoppingSortGroup,
  type SyncTable,
} from '@ft/shared';
import Dexie from 'dexie';
import { markStoredEntries, type Change, type UndoStep, type UserDb } from './dexie';
import { appendDraftPhotos, readDraftPhotos, readImage } from './draftPhotos';
import { storePhotoBytes } from './photos';
import { deleteRecord, patchRecord, saveRecord, trackChange } from './write';

/** The tables a list's content is deleted from when the list leaves the trash for good. */
export const SHOPPING_CONTENT = ['shoppingGroups', 'shoppingItems', 'shoppingPhotos'] as const;

/** The tables of `write`, for a transaction around several actions (the assistant). */
export const shoppingTables = (db: UserDb) => [
  db.shoppingLists,
  db.shoppingGroups,
  db.shoppingItems,
  db.shoppingChecks,
  db.shoppingPhotos,
  db.photos,
  db.kv,
  db.outbox,
];

/** One transaction over everything a shopping list action may touch. */
function write<T>(db: UserDb, fn: () => Promise<T>): Promise<T> {
  return db.transaction('rw', shoppingTables(db), fn);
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

/** What was bought before (`knownEntries`), from every entry on this device: read once, never live. */
export async function readKnownEntries(db: UserDb): Promise<KnownEntry[]> {
  const [items, checks] = await Promise.all([db.shoppingItems.toArray(), db.shoppingChecks.toArray()]);
  return knownEntries({ items, checks });
}

// ---------------------------------------------------------------- the draft (device only)

/** What waits in the field of a list. Photos wait beside it as bytes (`shoppingDraftPhotosKey`, `draftPhotos.ts`). */
export interface ShoppingDraft {
  text: string;
  /** The list has no record yet. */
  isNew: boolean;
}

/** A change that is not finished: an entry or the name of a group or the list, and the text it began with. */
export interface ShoppingDraftChange {
  kind: 'entry' | 'group' | 'list';
  id: string;
  text: string;
  base: string;
}

const draftKey = (listId: string) => `shoppingDraft:${listId}`;
const draftChangeKey = (listId: string) => `shoppingDraftChange:${listId}`;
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
    // The field is for new entries: nothing is being changed.
    await db.kv.delete(draftChangeKey(listId));
    if (text || isNew) await db.kv.put({ key: draftKey(listId), value: { text, isNew } });
    else await db.kv.delete(draftKey(listId));
  });
}

/** Keeps a change that is not finished, in case the app is ended meanwhile; null: there is none any more. */
export async function writeShoppingDraftChange(
  db: UserDb,
  listId: string,
  change: ShoppingDraftChange | null,
): Promise<void> {
  const key = draftChangeKey(listId);
  if (change) await db.kv.put({ key, value: change });
  else await db.kv.delete(key);
}

/** Runs the write of a change and ends its draft in the same transaction, so no line of it is ever written twice. */
export async function finishShoppingChange<T>(
  db: UserDb,
  listId: string,
  change: () => Promise<T>,
): Promise<T> {
  return write(db, async () => {
    const done = await change();
    await db.kv.delete(draftChangeKey(listId));
    return done;
  });
}

/** Whether there is still something to do on a list: an open entry, or something waiting in its field. */
export async function isShoppingUnfinished(db: UserDb, listId: string): Promise<boolean> {
  const list = await db.shoppingLists.get(listId);
  if (list?.deleted) return false;
  const waits = [draftKey(listId), draftChangeKey(listId), shoppingDraftPhotosKey(listId)];
  const draft = await readShoppingDraft(db, listId);
  if (!list && !draft?.isNew) return false;
  const [text, ...others] = await db.kv.bulkGet(waits);
  if ((text?.value as ShoppingDraft | undefined)?.text || others.some((o) => o !== undefined)) return true;
  return allEntries(buildShoppingList(listId, await recordsOf(db, listId))).some((e) => e.doneAt === null);
}

/** What the field of a list begins with. */
export interface ShoppingFieldStart {
  /** The text of new entries. */
  text: string;
  /** The change that was not finished when the app was ended. */
  change: ShoppingDraftChange | null;
  /** `text` holds that of a change whose entry was changed or deleted elsewhere meanwhile: it is not written over it. */
  moved: boolean;
  /** Something was ticked on this device before: there may be suggestions. */
  known: boolean;
}

/** What waits in the field of a list as its page opens (only reads). */
export async function readShoppingField(db: UserDb, listId: string): Promise<ShoppingFieldStart> {
  const text = (await readShoppingDraft(db, listId))?.text ?? '';
  const known = (await db.shoppingChecks.limit(1).count()) > 0;
  const change = (await db.kv.get(draftChangeKey(listId)))?.value as ShoppingDraftChange | undefined;
  if (!change) return { text, change: null, moved: false, known };
  if (change.kind === 'entry') {
    const item = await db.shoppingItems.get(change.id);
    if (item && !item.deleted && item.text === change.base) return { text, change, moved: false, known };
    const both = [text, change.text].filter((t) => t.trim()).join('\n');
    return { text: both, change: null, moved: true, known };
  }
  const named = await (change.kind === 'group' ? db.shoppingGroups : db.shoppingLists).get(change.id);
  const same = named ? !named.deleted && named.name === change.base : change.kind === 'list';
  return { text, change: same ? change : null, moved: false, known };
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
    await db.kv.bulkDelete([draftKey(listId), draftChangeKey(listId), shoppingDraftPhotosKey(listId)]);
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

/** Where each text of a list belongs (`formerGroups`). Only a list with groups has to read all it ever held for that. */
async function readFormerGroups(db: UserDb, listId: string): Promise<Map<string, string | null>> {
  const groups = await db.shoppingGroups.where('listId').equals(listId).toArray();
  if (groups.every((g) => g.deleted)) return new Map();
  const items = await db.shoppingItems.where('listId').equals(listId).toArray();
  return formerGroups(listId, { groups, items });
}

/**
 * New entries at the end of the group named (`into`), else of the one the same text had last in this list
 * (`formerGroups`), else of the entries without a group (runs in the caller's transaction).
 */
async function insertEntries(
  db: UserDb,
  listId: string,
  texts: readonly string[],
  autoNamed: true | null = null,
  into: string | null = null,
  origins: readonly (string | null)[] = [],
): Promise<AddedEntries> {
  if (texts.length === 0 || !(await ensureList(db, listId))) return NOTHING_ADDED;
  const former = await readFormerGroups(db, listId);
  let position = await nextEntryPosition(db, listId);
  const ids: string[] = [];
  for (const [i, text] of texts.entries()) {
    const id = uuidv7();
    const origin = origins[i] ?? null;
    const groupId = into ?? (autoNamed ? null : (former.get(shoppingTextKey(text)) ?? null));
    await saveRecord(db, 'shoppingItems', { id, listId, groupId, text, autoNamed, position, origin });
    ids.push(id);
    position += SHOPPING_STEP;
  }
  return { ids, undo: [{ kind: 'delete', table: 'shoppingItems', ids }] };
}

/**
 * Adds entries without touching what waits in the field (the food search, the assistant); every line is one, or opens the
 * ticked one of the same text again. New ones go to the end, of the group if it is one of this list.
 */
export async function addShoppingEntries(
  db: UserDb,
  listId: string,
  text: string,
  groupId: string | null = null,
): Promise<AddedEntries> {
  return write(db, async () => {
    const group = groupId === null ? undefined : await db.shoppingGroups.get(groupId);
    const into = group && !group.deleted && group.listId === listId ? group.id : null;
    return addOrReopen(db, listId, splitEntries(text), into);
  });
}

/**
 * A ticked entry is wanted again: it is open, where it stands, spelled as typed now. Not only the tick is written but the
 * entry too: another device may have deleted it, and with the tick alone what was typed would be gone with it. What it was
 * for last time (`origin`) no longer holds.
 */
async function reopenEntry(
  db: UserDb,
  item: ShoppingItem,
  text: string,
  origin: string | null,
): Promise<UndoStep[]> {
  await patchRecord(db, 'shoppingItems', item.id, { text, origin });
  const before = item.origin ?? null;
  const fields = {
    ...(item.text !== text && { text: item.text }),
    ...(before !== origin && { origin: before }),
  };
  const undo: UndoStep[] =
    Object.keys(fields).length === 0 ? [] : [{ kind: 'patch', table: 'shoppingItems', id: item.id, fields }];
  return [...undo, ...(await setShoppingDone(db, [item.id], false))];
}

/**
 * One that stands ticked on the list is opened again, the others are new entries. With a group (`into`) only one that
 * stands in it is.
 */
async function addOrReopen(
  db: UserDb,
  listId: string,
  texts: readonly string[],
  into: string | null = null,
  origins: readonly (string | null)[] = [],
): Promise<AddedEntries> {
  const ticked = new Map<string, ShoppingEntry>();
  for (const e of allEntries(buildShoppingList(listId, await recordsOf(db, listId)))) {
    const key = shoppingTextKey(e.item.text);
    if (into !== null && e.item.groupId !== into) continue;
    if (e.doneAt !== null && !e.item.autoNamed && e.doneAt > (ticked.get(key)?.doneAt ?? -1))
      ticked.set(key, e);
  }
  const undo: UndoStep[] = [];
  const again = new Map<number, string>();
  for (const [i, text] of texts.entries()) {
    const entry = ticked.get(shoppingTextKey(text));
    if (!entry) continue;
    // A second line of the same text is a new entry.
    ticked.delete(shoppingTextKey(text));
    undo.push(...(await reopenEntry(db, entry.item, text, origins[i] ?? null)));
    again.set(i, entry.item.id);
  }
  const fresh = texts.map((_, i) => i).filter((i) => !again.has(i));
  const added = await insertEntries(
    db,
    listId,
    fresh.map((i) => texts[i]!),
    null,
    into,
    fresh.map((i) => origins[i] ?? null),
  );
  const made = added.ids.values();
  const ids = texts.flatMap((_, i) => again.get(i) ?? made.next().value ?? []);
  return { ids, undo: [...undo, ...added.undo] };
}

/**
 * Sends the field: every line of `text` becomes an entry or opens the ticked one of the same text again; the waiting photos
 * belong to the first one; photos without a text get an entry "Fotos". Empties the field, but for what is to stay in it
 * (`rest`, with the photos when it holds the first line). Nothing to send: changes nothing. `groupId`: the group chosen
 * for them, as with `addShoppingEntries`.
 */
export async function sendShoppingDraft(
  db: UserDb,
  listId: string,
  text: string,
  rest: { text: string; photos: boolean } = { text: '', photos: false },
  groupId: string | null = null,
): Promise<AddedEntries> {
  return write(db, async () => {
    const group = groupId === null ? undefined : await db.shoppingGroups.get(groupId);
    const into = group && !group.deleted && group.listId === listId ? group.id : null;
    const photos = rest.photos ? [] : await readDraftPhotos(db, shoppingDraftPhotosKey(listId));
    const texts = splitEntries(text);
    const onlyPhotos = texts.length === 0 && photos.length > 0;
    const added = onlyPhotos
      ? await insertEntries(db, listId, [SHOPPING_PHOTOS_TEXT], true, into)
      : await addOrReopen(db, listId, texts, into);
    if (added.ids.length === 0) return added;
    const photoRecords: string[] = [];
    const before = nextPosition(await db.shoppingPhotos.where('itemId').equals(added.ids[0]!).toArray());
    for (const [i, p] of photos.entries()) {
      const id = uuidv7();
      const photoId = await storePhotoBytes(db, p.bytes, p.type);
      const position = before + i * SHOPPING_STEP;
      await saveRecord(db, 'shoppingPhotos', { id, itemId: added.ids[0]!, photoId, position });
      photoRecords.push(id);
    }
    await db.kv.bulkDelete([draftKey(listId), draftChangeKey(listId)]);
    if (rest.text) await db.kv.put({ key: draftKey(listId), value: { text: rest.text, isNew: false } });
    if (!rest.photos) await db.kv.delete(shoppingDraftPhotosKey(listId));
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
        await saveRecord(db, 'shoppingItems', {
          id,
          listId,
          groupId,
          text: line,
          autoNamed: null,
          position,
          origin: null,
        });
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

// ---------------------------------------------------------------- from the week plan

/** A line for the list from the week plan (`planShoppingLines`). */
export type PlannedLine = Pick<PlanShoppingLine, 'text' | 'group' | 'origin'>;

const nameKey = (name: string) => name.trim().toLocaleLowerCase('de');

/**
 * Where the lines of the week plan belong on this list and what of it is there already: an open entry for the same food
 * (`listed`), and the group the food had here last, whatever its amount, instead of its department.
 */
export async function matchPlanLines<T extends Pick<PlanShoppingLine, 'name' | 'group'>>(
  db: UserDb,
  listId: string,
  lines: readonly T[],
): Promise<(T & { listed: ShoppingItem | null })[]> {
  const records = await recordsOf(db, listId);
  const view = buildShoppingList(listId, records);
  const open = allEntries(view).filter((e) => e.doneAt === null && !e.item.autoNamed);
  const names = new Map(view.allGroups.map((g) => [g.id, g.name]));
  // What came onto the list later goes first.
  const former = [...(await readFormerGroups(db, listId))].reverse();
  return lines.map((line) => {
    const listed = open.find((e) => sameShoppingFood(line.name, e.item.text))?.item ?? null;
    const last = former.find(([text, id]) => id !== null && likeShoppingFood(line.name, text))?.[1];
    return { ...line, listed, group: (last && names.get(last)) ?? line.group };
  });
}

/**
 * Puts lines of the week plan on a list, each into its group: the one of that name, which is made if the list has none. A
 * ticked entry of the same text in that group is opened again, as when it is typed. `change` is for a toast elsewhere
 * (`notifyChanged`), `undo` for the history of the list; take back only one of them. A deleted list takes nothing.
 */
export async function addPlannedShopping(
  db: UserDb,
  listId: string,
  lines: readonly PlannedLine[],
): Promise<AddedEntries & { change: Change }> {
  return write(db, async () => {
    const change = trackChange();
    if ((await db.shoppingLists.get(listId))?.deleted || !(await ensureList(db, listId)))
      return { ...NOTHING_ADDED, change };
    const byGroup = new Map<string, PlannedLine[]>();
    for (const line of lines) {
      const key = nameKey(line.group ?? '');
      byGroup.set(key, [...(byGroup.get(key) ?? []), line]);
    }
    const ids: string[] = [];
    const undo: UndoStep[] = [];
    for (const [key, own] of byGroup) {
      let into: string | null = null;
      if (key) {
        const view = buildShoppingList(listId, await recordsOf(db, listId));
        into = view.groups.find((g) => nameKey(g.group.name) === key)?.group.id ?? null;
        if (into === null) {
          const made = await createShoppingGroup(db, listId, own[0]!.group!, []);
          into = made.id;
          undo.unshift(...made.undo);
        }
      }
      const texts = own.map((l) => splitEntries(l.text)[0]!);
      const added = await addOrReopen(
        db,
        listId,
        texts,
        into,
        own.map((l) => l.origin || null),
      );
      ids.push(...added.ids);
      undo.push(...added.undo);
    }
    // A list begun with it stays: something else may stand on it by then.
    return { ids, undo, change: change.filter((c) => c.table !== 'shoppingLists') };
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

// ---------------------------------------------------------------- the assistant

/**
 * All lists with what they show, the one used last first: any change in it counts, a tick as well as a new entry, and the
 * deletion of what was bought. So the deleted entries are read too: once for an utterance, never live.
 */
export async function readShoppingByUse(
  db: UserDb,
): Promise<{ list: ShoppingList; view: ShoppingListView }[]> {
  const lists = await Promise.all(
    (await readShoppingLists(db)).map(async (list) => {
      const records = await recordsOf(db, list.id);
      const items = await db.shoppingItems.where('listId').equals(list.id).toArray();
      const changes = [list, ...records.groups, ...items, ...records.checks];
      const usedAt = changes.reduce((last, r) => Math.max(last, r.updatedAt), 0);
      return { list, view: buildShoppingList(list.id, records), usedAt };
    }),
  );
  return lists.sort((a, b) => b.usedAt - a.usedAt).map(({ list, view }) => ({ list, view }));
}

/**
 * The list entries go to that were not typed on its page: `listId` while it is there (a new one on screen too), else
 * the one with this name, without a name the one used last. When there is none, a new one is made; like every list it
 * stays when its first entry is taken back. Runs in the caller's transaction.
 */
export async function shoppingTarget(
  db: UserDb,
  listId: string | null,
  name: string | null,
): Promise<ShoppingList> {
  if (listId !== null && !(await db.shoppingLists.get(listId))?.deleted && (await ensureList(db, listId)))
    return (await db.shoppingLists.get(listId))!;
  const wanted = name === null ? null : oneLine(name);
  const lists = await readShoppingByUse(db);
  const found =
    wanted === null ? lists[0] : lists.find((l) => shoppingTextKey(l.list.name) === shoppingTextKey(wanted));
  if (found) return found.list;
  const id = uuidv7();
  const position = nextPosition(await db.shoppingLists.toArray());
  await saveRecord(db, 'shoppingLists', { id, name: wanted ?? '', position });
  return (await db.shoppingLists.get(id))!;
}
