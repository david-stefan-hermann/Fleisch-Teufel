/**
 * Takes back a save that wrote over stored values. `trackChange` (`write.ts`) collects what a save writes,
 * `undoChange` puts it back. One building block for every page that changes something stored and for the
 * assistant; the toast is `notifyChanged` (`lib/notifyChanged.ts`).
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  absorbedCount,
  absorbedShown,
  entrySessionId,
  historyUndone,
  isMergedTable,
  stableStringify,
  type AnySyncRecord,
  type DayNote,
  type SessionRow,
  type Settings,
  type SyncTable,
  type WeightEntry,
} from '@ft/shared';
import type { Table } from 'dexie';
import { noteEntered, type Change, type RecordChange, type UserDb } from './dexie';
import { DEFAULT_SETTINGS, saveSettings } from './settings';
import { patchRecord, purgedFields, saveRecord, trackChange } from './write';

/** Runs `write` in one transaction over `tables` and returns what it wrote. */
export async function changing(
  db: UserDb,
  tables: readonly Table[],
  write: () => Promise<unknown>,
): Promise<Change> {
  return db.transaction('rw', [...tables, db.outbox], async () => {
    const change = trackChange();
    await write();
    return change;
  });
}

/** The tables `undoChange` writes, for a transaction around it. */
export const changeTables = (db: UserDb, change: Change): Table[] => {
  const tables = new Set(change.map((c) => c.table));
  // A session that was begun is looked at with all its rows (`undoChange`).
  if (tables.has('trainingSessions')) tables.add('trainingRows');
  return [...tables].map((t) => db.syncTable(t));
};

/**
 * What was put back, per database: the version a record had to the version it came back under. Changes undone
 * one after the other lead back step by step through it. In memory, like the toasts that offer the undo.
 */
const restoredAs = new WeakMap<UserDb, Map<string, number>>();
const versionKey = ({ table, record }: Pick<RecordChange, 'table' | 'record'>, version = record.updatedAt) =>
  `${table}:${record.id}:${version}`;

/** The version that counts for an undo: of a day's note the one its text was entered under. */
const enteredAs = (db: UserDb, table: SyncTable, record: AnySyncRecord) =>
  table === 'dayNotes' ? noteEntered(db, record) : record.updatedAt;

/** A save over a day's note that was there: only its text goes back, closing the day is not part of it. */
const isNoteText = ({ table, prev }: RecordChange) => table === 'dayNotes' && !!prev && !prev.deleted;

/** The version under which what a save wrote is stored now if nothing but undos came after it. */
function versionNow(db: UserDb, c: RecordChange): number {
  const known = restoredAs.get(db);
  let version = c.record.updatedAt;
  for (let next; (next = known?.get(versionKey(c, version))) !== undefined;) version = next;
  return version;
}

/** Whether the version a record has now was written by an undo on this device. */
export const undoneHere = (db: UserDb, table: SyncTable, record: Pick<AnySyncRecord, 'id' | 'updatedAt'>) =>
  [...(restoredAs.get(db) ?? [])].some(
    ([from, version]) => version === record.updatedAt && from.startsWith(`${table}:${record.id}:`),
  );

const same = (a: AnySyncRecord, b: AnySyncRecord) =>
  stableStringify({ ...a, updatedAt: 0 }) === stableStringify({ ...b, updatedAt: 0 });

/** Without what every write leaves in a training session or row (`stampTraining`): it says nothing about the content. */
const unstamped = (table: SyncTable, r: AnySyncRecord): AnySyncRecord =>
  isMergedTable(table) ? ({ ...r, seen: null, marks: null } as AnySyncRecord) : r;

/** Without the empty fields: one an older app version never wrote reads the same as `null`. */
const filled = (r: AnySyncRecord) =>
  Object.fromEntries(Object.entries(r).filter(([, value]) => value !== null)) as unknown as AnySyncRecord;

/** Whether a save wrote other values over stored ones; false for one that only created or changed nothing. */
export const replaces = (change: Change): boolean =>
  change.some(
    ({ table, prev, record }) =>
      prev && !same(filled(unstamped(table, prev)), filled(unstamped(table, record))),
  );

/**
 * Two saves of the same records in a row as one, back to what the first replaced. When something else was
 * written between them, `next` alone: its undo must not skip that. A day closed or opened between two saves of its
 * note is no such thing: only the text is joined.
 */
export function joined(db: UserDb, first: Change | null, next: Change): Change {
  const before = (c: RecordChange) =>
    first?.find(
      (f) =>
        f.table === c.table &&
        f.record.id === c.record.id &&
        !!c.prev &&
        f.record.updatedAt === enteredAs(db, c.table, c.prev),
    );
  const prev = (c: RecordChange) => {
    const f = before(c)!;
    return isNoteText(f) ? { ...(c.prev as DayNote), note: (f.prev as DayNote).note } : f.prev;
  };
  return first?.length === next.length && next.every(before)
    ? next.map((c) => ({ ...c, prev: prev(c) }))
    : next;
}

/** The earlier values of a weight do not count: the sync adds to them, an undo leaves its mark there. */
const sameIn = (table: SyncTable, a: AnySyncRecord, b: AnySyncRecord) =>
  table === 'weightEntries'
    ? same({ ...a, history: null } as never, { ...b, history: null } as never)
    : isSessionEntry(table, a)
      ? same({ ...a, fromPlan: null } as never, { ...b, fromPlan: null } as never)
      : same(unstamped(table, a), unstamped(table, b));
/** The diary entry of a training session: what it notes of the session is the sync's (`trainingEntry.ts`), not the person's. */
const isSessionEntry = (table: SyncTable, r: AnySyncRecord) =>
  table === 'exerciseEntries' && entrySessionId(r.id) !== null;

/**
 * Whether the record is still what the save wrote. An older version with the same content is it, too: the sync
 * gave it the time of the server because the clock of this device is ahead. A weight is it with the earlier values
 * another device had, too: each time the sync adds some the version grows by 1 ms (`absorbWeight`).
 */
function isWritten(db: UserDb, c: RecordChange, now: AnySyncRecord): boolean {
  if (!sameIn(c.table, now, c.record)) return false;
  // Settled with its session it has a newer version, and still says what was written.
  if (isSessionEntry(c.table, now)) return true;
  const [record, weight] = [c.record as WeightEntry, now as WeightEntry];
  const isWeight = c.table === 'weightEntries';
  // The day had no weight before: another device's cannot be left out of it.
  if (isWeight && !c.prev && absorbedShown(record, weight).length > 0) return false;
  return now.updatedAt <= versionNow(db, c) + (isWeight ? absorbedCount(record, weight) : 0);
}

/** The record as the undo stores it: as it was; a weight keeps note of the undone value (`historyUndone`). */
const restoredFrom = ({ table, record }: RecordChange, prev: AnySyncRecord, now: AnySyncRecord) =>
  table === 'weightEntries'
    ? { ...prev, history: historyUndone(prev as WeightEntry, now as WeightEntry, record as WeightEntry) }
    : prev;

/** Whether the record is already as the undo would leave it: nothing to do, and no newer change to protect. */
const isBack = ({ table, prev }: RecordChange, now: AnySyncRecord | undefined) =>
  prev ? !!now && sameIn(table, now, prev) : !now || now.deleted;

/** The fields a save changed, with their values before and after. */
function changedFields({ table, prev, record }: RecordChange) {
  const before = withDefaults(table, prev);
  const after = record as unknown as Record<string, unknown>;
  return Object.keys(after)
    .filter((k) => k !== 'id' && k !== 'updatedAt' && k !== 'deleted')
    .filter((k) => stableStringify(before[k]) !== stableStringify(after[k]))
    .map((key) => ({ key, before: before[key], after: after[key] }));
}

const withDefaults = (
  table: SyncTable,
  record: AnySyncRecord | null | undefined,
): Record<string, unknown> => ({
  ...(table === 'settings' && DEFAULT_SETTINGS),
  ...record,
});

/**
 * What an undo by fields has to write: the fields the save changed that are not back yet, whatever else changed in
 * the record since. Null when one of them has a newer value.
 */
function fieldsBack(c: RecordChange, now: AnySyncRecord | undefined): Record<string, unknown> | null {
  const stored = withDefaults(c.table, now);
  const is = (key: string, value: unknown) => stableStringify(stored[key]) === stableStringify(value);
  const left = changedFields(c).filter((f) => !is(f.key, f.before));
  return left.every((f) => is(f.key, f.after))
    ? Object.fromEntries(left.map((f) => [f.key, f.before]))
    : null;
}

/** An entry that only got the id of the meal it stood in, because that meal got its record. */
const isAttachment = ({ table, prev, record }: RecordChange) =>
  table === 'foodEntries' &&
  !!prev &&
  same({ ...prev, diaryMealId: null } as never, { ...record, diaryMealId: null } as never);

/**
 * Puts back every record of a save as it was, in one transaction: a changed or deleted one with all its fields,
 * one the save created becomes a tombstone (out of the trash, too: it never was there). Of the settings and of a
 * day's note only the fields the save changed: another setting, or the day closed since, stays. All or nothing: when one of the records changed since, here or pulled from another
 * device, nothing is written and the answer is false.
 *
 * A diary meal the save gave a record is only the place of the entries: when it changed since (renamed, another
 * time), it stays, with the entries attached to it, and the rest goes back.
 */
export async function undoChange(db: UserDb, change: Change): Promise<boolean> {
  return db.transaction('rw', [...changeTables(db, change), db.outbox], async () => {
    const open: (RecordChange & { now: AnySyncRecord })[] = [];
    let mealsStay = false;
    let settings: Partial<Settings> = {};
    const notes: { prev: DayNote; patch: Partial<DayNote> }[] = [];
    for (const c of change) {
      const now = await db.syncTable(c.table).get(c.record.id);
      if (c.table === 'settings') {
        const patch = fieldsBack(c, now);
        if (!patch) return false;
        settings = patch;
      } else if (isNoteText(c)) {
        const patch = now && !now.deleted ? fieldsBack(c, now) : null;
        if (!patch) return false;
        if (Object.keys(patch).length === 0) continue;
        // The same text, but entered again since.
        if (noteEntered(db, now!) !== versionNow(db, c)) return false;
        notes.push({ prev: c.prev as DayNote, patch });
      } else if (isBack(c, now)) continue;
      else if (now && isWritten(db, c, now)) open.push({ ...c, now });
      else if (c.table === 'diaryMeals') mealsStay = true;
      else return false;
    }
    const back = mealsStay ? open.filter((c) => c.table !== 'diaryMeals' && !isAttachment(c)) : open;
    // Only the meal changed, and nothing else is left to take back.
    if (mealsStay && back.length === 0) return false;

    if (Object.keys(settings).length > 0) await saveSettings(db, settings);
    const known = restoredAs.get(db) ?? new Map<string, number>();
    restoredAs.set(db, known);
    for (const { prev, patch } of notes) {
      const restored = await patchRecord(db, 'dayNotes', prev.id, patch);
      known.set(versionKey({ table: 'dayNotes', record: prev }, noteEntered(db, prev)), restored!.updatedAt);
    }
    const sessions = new Map(
      change.flatMap((c) => (c.table === 'trainingSessions' ? [[c.record.id, c] as const] : [])),
    );
    // A session before its diary entry, which follows it (`writeEntry`).
    const inOrder = [...back].sort(
      (x, y) => Number(y.table === 'trainingSessions') - Number(x.table === 'trainingSessions'),
    );
    // A session this change began, in which somebody has entered something else since (another device): it stays.
    const own = new Set(change.map((c) => c.record.id));
    const shared = new Set<string>();
    for (const [id, c] of sessions)
      if (!c.prev) {
        const rows = await db.trainingRows.where('sessionId').equals(id).toArray();
        if (rows.some((r) => !r.deleted && !own.has(r.id))) shared.add(id);
      }
    for (const c of inOrder) {
      const { table, prev, record } = c;
      if (table === 'trainingSessions' && shared.has(record.id)) continue;
      // A session that goes again keeps what was entered: unreachable with it, and there when another device has finished it.
      const sessionId = table === 'trainingRows' ? (record as SessionRow).sessionId : null;
      if (sessionId && !prev && sessions.get(sessionId)?.prev === null && !shared.has(sessionId)) continue;
      if (prev) {
        const restored = await saveRecord(db, table, restoredFrom(c, prev, c.now));
        known.set(versionKey({ table, record: prev }), restored.updatedAt);
      } else
        await patchRecord(db, table, record.id, {
          deleted: true,
          ...purgedFields(db, table),
        } as never);
    }
    return true;
  });
}
