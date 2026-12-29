/** Body weight writes. Free of `@/` aliases (API tests import `db/*`). */
import {
  absorbWeight,
  dayId,
  historyAfter,
  historyUndone,
  nextVersion,
  stableStringify,
  type ISODate,
  type WeightEntry,
} from '@ft/shared';
import type { UndoStep, UserDb } from './dexie';
import { patchRecord, saveRecord, upsertRecord } from './write';

/** A written weight: the record as it is now and the one it was written over (undefined: the day had none). */
export interface WeightWrite {
  prev: WeightEntry | undefined;
  record: WeightEntry;
}

/**
 * Writes the weight of a day over the stored one (one record per day, `w:<date>`; a deleted one comes back
 * with the new value). The value it replaces goes into the record's `history`. The replaced record is read in the
 * same transaction: it is what `undoWeight` restores, also when a pull changed it while the dialog was open.
 */
export async function writeWeight(db: UserDb, date: ISODate, kg: number): Promise<WeightWrite> {
  const id = dayId.weight(date);
  return db.transaction('rw', [db.weightEntries, db.outbox], async () => {
    const prev = await db.weightEntries.get(id);
    const rounded = Math.round(kg * 100) / 100;
    const at = nextVersion(prev?.updatedAt, Date.now() + db.clockOffset);
    const record = await upsertRecord(db, 'weightEntries', id, () => ({
      id,
      date,
      kg: rounded,
      history: historyAfter(prev, rounded, at),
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

/** What a person sees of the record: neither its version nor the values that were taken back. */
const content = (record: WeightEntry) =>
  stableStringify({ ...record, updatedAt: 0, history: (record.history ?? []).filter((e) => !e.hidden) });

/**
 * Puts the replaced record back as it was (every field, a tombstone too) under a new version; the value taken
 * back does not show among the earlier ones. Only while the
 * day still holds what was written: a newer change, here or pulled from another device, stays and the answer is
 * false, also when it has the same value. An older version with the same content is the written one, too: the
 * sync gave it the time of the server because the clock of this device is ahead.
 */
export async function undoWeight(db: UserDb, { prev, record }: WeightWrite): Promise<boolean> {
  if (!prev) return false;
  const restored = await db.transaction('rw', [db.weightEntries, db.outbox], async () => {
    const now = await db.weightEntries.get(record.id);
    if (!now || now.updatedAt > versionNow(db, record) || content(now) !== content(record)) return null;
    return saveRecord(db, 'weightEntries', { ...prev, history: historyUndone(prev, now) });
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
          fields: {
            kg: prev.kg,
            deleted: prev.deleted,
            purgedAt: prev.purgedAt ?? null,
            history: historyUndone(prev, record),
          },
        },
      ]
    : [{ kind: 'delete', table: 'weightEntries', ids: [record.id] }];
}

/**
 * Runs the undo step of `setWeight`. It can come long after the turn (from the assistant's history) and puts the old
 * value back whatever the day holds by then: a value from after the turn stays among the earlier ones.
 */
export async function undoWeightStep(
  db: UserDb,
  id: string,
  fields: Partial<Omit<WeightEntry, 'id' | 'updatedAt'>>,
): Promise<void> {
  await db.transaction('rw', [db.weightEntries, db.outbox], async () => {
    const now = await db.weightEntries.get(id);
    if (!now) return;
    const back = { ...now, ...fields, updatedAt: nextVersion(now.updatedAt, Date.now() + db.clockOffset) };
    // The turn's value is still (or again) the one of the day: it is what is taken back.
    const history = back.history?.map((e) =>
      e.hidden && e.kg === now.kg ? { ...e, replacedAt: now.updatedAt } : e,
    );
    await patchRecord(db, 'weightEntries', id, {
      ...fields,
      history: absorbWeight({ ...back, history }, now).history ?? null,
    });
  });
}

/**
 * The record a pull stores when the server's version beats the one of this device. A change that never reached the
 * server (`pending`), or another one under the same version, hands its values over; the result is then newer than the
 * server's and has to be uploaded. Everything else the server has merged itself (`push`).
 */
export function takeWeight(
  local: WeightEntry | undefined,
  incoming: WeightEntry,
  pending: boolean,
): WeightEntry {
  if (!local) return incoming;
  // A server from before the field (rolled back) sends none: this device keeps its own, without a new version,
  // which that server would strip again.
  if (incoming.history === undefined)
    return local.history
      ? { ...absorbWeight({ ...incoming, history: local.history }, local), updatedAt: incoming.updatedAt }
      : incoming;
  return pending || local.updatedAt === incoming.updatedAt ? absorbWeight(incoming, local) : incoming;
}
