/**
 * Takes back a save that wrote over stored values. `trackChange` (`write.ts`) collects what a save writes,
 * `undoChange` puts it back. One building block for every page that changes something stored and for the
 * assistant; the toast is `notifyChanged` (`lib/notifyChanged.ts`).
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { stableStringify, type AnySyncRecord, type Settings } from '@ft/shared';
import type { Table } from 'dexie';
import type { Change, RecordChange, UserDb } from './dexie';
import { DEFAULT_SETTINGS, saveSettings } from './settings';
import { isPurgeable, patchRecord, saveRecord, trackChange } from './write';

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
export const changeTables = (db: UserDb, change: Change): Table[] =>
  [...new Set(change.map((c) => c.table))].map((t) => db.syncTable(t));

/**
 * What was put back, per database: the version a record had to the version it came back under. Changes undone
 * one after the other lead back step by step through it. In memory, like the toasts that offer the undo.
 */
const restoredAs = new WeakMap<UserDb, Map<string, number>>();
const versionKey = ({ table, record }: Pick<RecordChange, 'table' | 'record'>, version = record.updatedAt) =>
  `${table}:${record.id}:${version}`;

/** The version under which what a save wrote is stored now if nothing but undos came after it. */
function versionNow(db: UserDb, c: RecordChange): number {
  const known = restoredAs.get(db);
  let version = c.record.updatedAt;
  for (let next; (next = known?.get(versionKey(c, version))) !== undefined;) version = next;
  return version;
}

const same = (a: AnySyncRecord, b: AnySyncRecord) =>
  stableStringify({ ...a, updatedAt: 0 }) === stableStringify({ ...b, updatedAt: 0 });

/**
 * Whether the record is still what the save wrote. An older version with the same content is it, too: the sync
 * gave it the time of the server because the clock of this device is ahead.
 */
const isWritten = (db: UserDb, c: RecordChange, now: AnySyncRecord | undefined) =>
  !!now && now.updatedAt <= versionNow(db, c) && same(now, c.record);

/** Whether the record is already as the undo would leave it: nothing to do, and no newer change to protect. */
const isBack = ({ prev }: RecordChange, now: AnySyncRecord | undefined) =>
  prev ? !!now && same(now, prev) : !now || now.deleted;

/** The fields of the settings a save changed, with their values before and after. */
function changedSettings({ prev, record }: RecordChange) {
  const before: Record<string, unknown> = { ...DEFAULT_SETTINGS, ...prev };
  const after = record as unknown as Record<string, unknown>;
  return Object.keys(after)
    .filter((k) => k !== 'id' && k !== 'updatedAt' && k !== 'deleted')
    .filter((k) => stableStringify(before[k]) !== stableStringify(after[k]))
    .map((key) => ({ key: key as keyof Settings, before: before[key], after: after[key] }));
}

/** An entry that only got the id of the meal it stood in, because that meal got its record. */
const isAttachment = ({ table, prev, record }: RecordChange) =>
  table === 'foodEntries' &&
  !!prev &&
  same({ ...prev, diaryMealId: null } as never, { ...record, diaryMealId: null } as never);

/**
 * Puts back every record of a save as it was, in one transaction: a changed or deleted one with all its fields,
 * one the save created becomes a tombstone (out of the trash, too: it never was there). Of the settings only the
 * fields the save changed. All or nothing: when one of the records changed since, here or pulled from another
 * device, nothing is written and the answer is false.
 *
 * A diary meal the save gave a record is only the place of the entries: when it changed since (renamed, another
 * time), it stays, with the entries attached to it, and the rest goes back.
 */
export async function undoChange(db: UserDb, change: Change): Promise<boolean> {
  return db.transaction('rw', [...changeTables(db, change), db.outbox], async () => {
    const open: RecordChange[] = [];
    let mealsStay = false;
    let settings: Partial<Settings> = {};
    for (const c of change) {
      const now = await db.syncTable(c.table).get(c.record.id);
      if (c.table === 'settings') {
        const fields = changedSettings(c);
        const stored = { ...DEFAULT_SETTINGS, ...now } as unknown as Record<string, unknown>;
        const is = (key: string, value: unknown) => stableStringify(stored[key]) === stableStringify(value);
        const left = fields.filter((f) => !is(f.key, f.before));
        if (left.some((f) => !is(f.key, f.after))) return false;
        settings = Object.fromEntries(left.map((f) => [f.key, f.before]));
      } else if (isBack(c, now)) continue;
      else if (isWritten(db, c, now)) open.push(c);
      else if (c.table === 'diaryMeals') mealsStay = true;
      else return false;
    }
    const back = mealsStay ? open.filter((c) => c.table !== 'diaryMeals' && !isAttachment(c)) : open;
    // Only the meal changed, and nothing else is left to take back.
    if (mealsStay && back.length === 0) return false;

    if (Object.keys(settings).length > 0) await saveSettings(db, settings);
    const known = restoredAs.get(db) ?? new Map<string, number>();
    restoredAs.set(db, known);
    for (const { table, prev, record } of back) {
      if (prev) {
        const restored = await saveRecord(db, table, prev);
        known.set(versionKey({ table, record: prev }), restored.updatedAt);
      } else
        await patchRecord(db, table, record.id, {
          deleted: true,
          ...(isPurgeable(table) && { purgedAt: Date.now() }),
        } as never);
    }
    return true;
  });
}
