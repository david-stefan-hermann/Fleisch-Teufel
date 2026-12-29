/** Body weight writes. Free of `@/` aliases (API tests import `db/*`). */
import { dayId, type ISODate, type WeightEntry } from '@ft/shared';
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
 * Puts the replaced record back as it was (every field, a tombstone too) under a new version. Only while the
 * day still holds what was written: a newer change, here or from another device, stays and the answer is false.
 * The content decides, not the version, so changes undone one after the other lead back step by step.
 */
export async function undoWeight(db: UserDb, { prev, record }: WeightWrite): Promise<boolean> {
  if (!prev) return false;
  return db.transaction('rw', [db.weightEntries, db.outbox], async () => {
    const now = await db.weightEntries.get(record.id);
    if (!now || now.kg !== record.kg || now.deleted !== record.deleted) return false;
    await saveRecord(db, 'weightEntries', prev);
    return true;
  });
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
