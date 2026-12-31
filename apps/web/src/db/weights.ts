/** Body weight writes. Free of `@/` aliases (API tests import `db/*`). */
import { absorbWeight, dayId, historyAfter, nextVersion, type ISODate, type WeightEntry } from '@ft/shared';
import type { Change, UserDb } from './dexie';
import { deleteRecord, patchRecord, restoreRecord, upsertRecord } from './write';

/** A written weight: the record as it is now and the one it was written over (undefined: the day had none). */
export interface WeightWrite {
  prev: WeightEntry | undefined;
  record: WeightEntry;
}

/**
 * Writes the weight of a day over the stored one (one record per day, `w:<date>`; a deleted one comes back
 * with the new value). The value it replaces goes into the record's `history`. The replaced record is read in the
 * same transaction: it is what `undoChange` restores, also when a pull changed it while the dialog was open.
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

/** What `writeWeight` wrote, for `undoChange`. */
export const weightChange = ({ prev, record }: WeightWrite): Change => [
  { table: 'weightEntries', prev: prev ?? null, record },
];

/**
 * Undo step `patch` of a turn stored before `change` existed: puts the old value back whatever the day holds by then,
 * which stays among the earlier ones.
 */
export async function patchWeight(
  db: UserDb,
  id: string,
  fields: Partial<Omit<WeightEntry, 'id' | 'updatedAt'>>,
): Promise<void> {
  await db.transaction('rw', [db.weightEntries, db.outbox], async () => {
    const now = await db.weightEntries.get(id);
    if (!now) return;
    const at = nextVersion(now.updatedAt, Date.now() + db.clockOffset);
    await patchRecord(db, 'weightEntries', id, {
      ...fields,
      history: historyAfter(now, fields.kg ?? now.kg, at),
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

/** Deletes several weigh-ins at once (tombstones, into the trash). */
export async function deleteWeights(db: UserDb, ids: readonly string[]) {
  await db.transaction('rw', [db.weightEntries, db.outbox], async () => {
    for (const id of ids) await deleteRecord(db, 'weightEntries', id);
  });
}

/** Undo of `deleteWeights`. */
export async function restoreWeights(db: UserDb, ids: readonly string[]) {
  await db.transaction('rw', [db.weightEntries, db.outbox], async () => {
    for (const id of ids) await restoreRecord(db, 'weightEntries', id);
  });
}
