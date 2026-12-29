/** Body weight writes. Free of `@/` aliases (API tests import `db/*`). */
import { dayId, stableStringify, type ISODate, type WeightEntry } from '@ft/shared';
import type { UndoStep, UserDb } from './dexie';
import { saveRecord, upsertRecord } from './write';

/** A written weight: the record as it is now and the one it was written over (undefined: the day had none). */
export interface WeightWrite {
  prev: WeightEntry | undefined;
  record: WeightEntry;
}

/**
 * Writes the weight of a day over the stored one (one record per day, `w:<date>`; a deleted one comes back
 * with the new value). The replaced record is read in the same transaction: it is what `undoWeight` restores,
 * also when a pull changed it while the dialog was open.
 */
export async function writeWeight(db: UserDb, date: ISODate, kg: number): Promise<WeightWrite> {
  const id = dayId.weight(date);
  return db.transaction('rw', [db.weightEntries, db.outbox], async () => {
    const prev = await db.weightEntries.get(id);
    const record = await upsertRecord(db, 'weightEntries', id, () => ({
      id,
      date,
      kg: Math.round(kg * 100) / 100,
    }));
    return { prev, record };
  });
}

/**
 * What `undoWeight` restored, per database: the version a record had to the version it came back under. Changes
 * undone one after the other lead back step by step through it. In memory, like the toasts that offer the undo.
 */
const restoredAs = new WeakMap<UserDb, Map<string, number>>();

/** The version under which the content of `record` is stored now if nothing but undos came after it. */
function versionNow(db: UserDb, record: WeightEntry): number {
  const known = restoredAs.get(db);
  let version = record.updatedAt;
  for (let next; (next = known?.get(`${record.id}:${version}`)) !== undefined;) version = next;
  return version;
}

const content = (record: WeightEntry) => stableStringify({ ...record, updatedAt: 0 });

/**
 * Puts the replaced record back as it was (every field, a tombstone too) under a new version. Only while the
 * day still holds what was written: a newer change, here or pulled from another device, stays and the answer is
 * false, also when it has the same value. An older version with the same content is the written one, too: the
 * sync gave it the time of the server because the clock of this device is ahead.
 */
export async function undoWeight(db: UserDb, { prev, record }: WeightWrite): Promise<boolean> {
  if (!prev) return false;
  const restored = await db.transaction('rw', [db.weightEntries, db.outbox], async () => {
    const now = await db.weightEntries.get(record.id);
    if (!now || now.updatedAt > versionNow(db, record) || content(now) !== content(record)) return null;
    return saveRecord(db, 'weightEntries', prev);
  });
  if (!restored) return false;
  const known = restoredAs.get(db) ?? new Map<string, number>();
  restoredAs.set(db, known.set(`${prev.id}:${prev.updatedAt}`, restored.updatedAt));
  return true;
}

/**
 * `writeWeight` for the assistant, as undo steps of its turn: the record goes again when there was none,
 * else it gets its previous value and state back (also a tombstone).
 */
export async function setWeight(db: UserDb, date: ISODate, kg: number): Promise<UndoStep[]> {
  const { prev, record } = await writeWeight(db, date, kg);
  return prev
    ? [
        {
          kind: 'patch',
          table: 'weightEntries',
          id: record.id,
          fields: { kg: prev.kg, deleted: prev.deleted, purgedAt: prev.purgedAt ?? null },
        },
      ]
    : [{ kind: 'delete', table: 'weightEntries', ids: [record.id] }];
}
