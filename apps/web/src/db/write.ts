/**
 * All local writes to synced tables go through here: the record gets a new version
 * (`updatedAt`, strictly increasing) and is queued in the outbox in the same transaction,
 * so a crash can never leave a change that is not scheduled for upload.
 */
import {
  absorbLook,
  absorbWeight,
  entrySessionId,
  incomingWins,
  isMergedTable,
  meetTraining,
  nextVersion,
  requiredId,
  sessionEntryId,
  settleSession,
  stableStringify,
  stampTraining,
  SYNC_SCHEMAS,
  type AnySyncRecord,
  type ExerciseEntry,
  type MergedTable,
  type SessionRow,
  type Settings,
  type SyncRecordMap,
  type SyncTable,
  type TrainingChange,
  type TrainingSession,
  type WeightEntry,
  writeEntry,
} from '@ft/shared';
import Dexie, { type Table, type Transaction } from 'dexie';
import type { Change, UserDb } from './dexie';

/**
 * Tables whose tombstones show in the trash and can be removed from it for good ("Papierkorb leeren"):
 * the record gets `purgedAt` and stays a tombstone for the sync. Own foods and own sports leave it emptied
 * (`EMPTIED`).
 */
export const PURGEABLE_TABLES = [
  'weightEntries',
  'meals',
  'exerciseTemplates',
  'exerciseEntries',
  'progressPhotos',
  'shoppingLists',
  'trainingPlans',
  'trainingSessions',
  'trainingChanges',
] as const;
export type PurgeableTable = (typeof PURGEABLE_TABLES)[number];

/** The name an own food or own sport has once it was deleted for good. */
export const EMPTIED_NAME = '(endgültig gelöscht)';

/**
 * Own foods and own sports have no `purgedAt`: deleted for good, their tombstone loses its content instead, on the
 * server and on every device. Nothing reads the content of a deleted one but the trash (entries, meals and
 * trainings carry copies).
 */
const EMPTIED = {
  customFoods: { name: EMPTIED_NAME, brand: null, barcode: null, nutrients: {}, portions: [] },
  exerciseTypes: { name: EMPTIED_NAME, met: 1 },
} satisfies { [T in SyncTable]?: Partial<SyncRecordMap[T]> };
type EmptiedTable = keyof typeof EMPTIED;

/** Every table with a section in the trash. */
export type TrashTable = PurgeableTable | EmptiedTable;

const isEmptied = (table: SyncTable, record: object): boolean => {
  const empty = EMPTIED[table as EmptiedTable];
  return (
    !!empty &&
    Object.entries(empty).every(
      ([k, v]) => stableStringify((record as Record<string, unknown>)[k]) === stableStringify(v),
    )
  );
};

/** Whether a deleted record was deleted for good and shows in no trash. */
export const isPurged = (table: SyncTable, record: AnySyncRecord): boolean =>
  isEmptied(table, record) || !!(record as { purgedAt?: number | null }).purgedAt;

/** The fields that make a deleted record of `table` one that was deleted for good (none for the other tables). */
export function purgedFields(db: UserDb, table: SyncTable): Record<string, unknown> {
  if (isPurgeable(table)) return { purgedAt: Date.now() + db.clockOffset };
  return EMPTIED[table as EmptiedTable] ?? {};
}

export function isPurgeable(table: SyncTable): table is PurgeableTable {
  return (PURGEABLE_TABLES as readonly string[]).includes(table);
}

/** What the running transactions wrote so far, for those that asked (`trackChange`). */
const tracked = new WeakMap<Transaction, { change: Change; known: Map<string, Change[number]> }>();

/**
 * Called inside a transaction: the returned list takes every record written in it from now on, also by the
 * functions it calls, each once (as it was before the first write, as the last one left it). `undoChange`
 * (`change.ts`) takes the list back. A second call in the same transaction starts a new list and ends the first.
 */
export function trackChange(): Change {
  const tx = Dexie.currentTransaction;
  if (!tx) throw new Error('trackChange needs a transaction');
  const change: Change = [];
  tracked.set(tx, { change, known: new Map() });
  return change;
}

function track(table: SyncTable, prev: AnySyncRecord | undefined, record: AnySyncRecord): void {
  for (let tx: Transaction | undefined = Dexie.currentTransaction; tx; tx = tx.parent) {
    const list = tracked.get(tx);
    if (!list) continue;
    // By key: one change can hold thousands of records (a plan duplicated with its history).
    const key = `${table} ${record.id}`;
    const known = list.known.get(key);
    if (known) known.record = record;
    else {
      const entry = { table, prev: prev ?? null, record };
      list.known.set(key, entry);
      list.change.push(entry);
    }
  }
}

type Input<T extends SyncTable> = Omit<SyncRecordMap[T], 'updatedAt' | 'deleted' | 'purgedAt'> & {
  deleted?: boolean;
  purgedAt?: number | null;
};

export async function saveRecord<T extends SyncTable>(
  db: UserDb,
  table: T,
  input: Input<T>,
): Promise<SyncRecordMap[T]> {
  return (await writeRecord(db, table, input.id, () => input))!;
}

/**
 * Saves a record over the stored one: fields the input does not name keep their stored value. Use it
 * wherever a page builds a record from its form fields, so a field added by a newer app version
 * (synced in, unknown to this code) survives the save instead of being dropped. `build` gets the
 * record as stored right now (read in the write transaction). Always a live record afterwards.
 */
export async function upsertRecord<T extends SyncTable>(
  db: UserDb,
  table: T,
  id: string,
  build: (prev: SyncRecordMap[T] | undefined) => Input<T>,
): Promise<SyncRecordMap[T]> {
  return (await writeRecord(db, table, id, (prev) => {
    const input = build(prev);
    return { ...prev, ...input, deleted: input.deleted ?? false } as Input<T>;
  }))!;
}

/**
 * Partial update of an existing record. The current version is read inside the write transaction,
 * so a pull (or a second patch) landing in between cannot be overwritten with stale fields.
 */
export async function patchRecord<T extends SyncTable>(
  db: UserDb,
  table: T,
  id: string,
  patch: Partial<Omit<SyncRecordMap[T], 'id' | 'updatedAt'>>,
): Promise<SyncRecordMap[T] | undefined> {
  return writeRecord(db, table, id, (prev) => (prev ? ({ ...prev, ...patch } as Input<T>) : undefined));
}

/**
 * `patchRecord` for a derived field, written by a one-time takeover (`db/groupPhotos.ts`): the version is
 * the stored one plus 1 ms instead of the current time. It still beats the stored version (so it uploads
 * and reaches the other devices), two devices starting from the same record write the same content under
 * the same version, and an edit another device made meanwhile but has not uploaded yet stays newer and
 * wins. Never for something a person did: it would lose against older edits.
 */
export async function backfillRecord<T extends SyncTable>(
  db: UserDb,
  table: T,
  id: string,
  patch: Partial<Omit<SyncRecordMap[T], 'id' | 'updatedAt'>>,
): Promise<SyncRecordMap[T] | undefined> {
  // `nextVersion` with a time before every record gives the stored version plus 1.
  return writeRecord(
    db,
    table,
    id,
    (prev) => (prev ? ({ ...prev, ...patch } as Input<T>) : undefined),
    () => 0,
  );
}

/** Read-modify-write of one record and its outbox entry in a single transaction; `now` is the time it is stamped with. */
async function writeRecord<T extends SyncTable>(
  db: UserDb,
  table: T,
  id: string,
  build: (prev: SyncRecordMap[T] | undefined) => Input<T> | undefined,
  now: () => number = () => Date.now() + db.clockOffset,
): Promise<SyncRecordMap[T] | undefined> {
  return db.transaction('rw', [db.syncTable(table), db.outbox], async () => {
    const t = db.syncTable(table);
    const prev = (await t.get(id)) as SyncRecordMap[T] | undefined;
    const input = build(prev);
    if (!input) return undefined;
    const deleted = input.deleted ?? false;
    // Nothing is left to bring back (an undo that comes after the final deletion).
    if (!deleted && prev && isEmptied(table, prev) && isEmptied(table, input)) return undefined;
    const next = {
      ...input,
      // A live record is never purged: deleting it again puts it back into the trash.
      ...(isPurgeable(table) && { purgedAt: deleted ? (input.purgedAt ?? null) : null }),
      deleted,
      updatedAt: nextVersion(prev?.updatedAt, now()),
    } as SyncRecordMap[T];
    const record = (
      isMergedTable(table)
        ? stampTraining(table, prev as SessionRow | undefined, next as SessionRow, db.device)
        : table === 'exerciseEntries'
          ? await entryOfSession(db, prev as ExerciseEntry | undefined, next as ExerciseEntry)
          : next
    ) as typeof next;
    // Validate before it can ever reach the server (a rejected record would be dropped there).
    validate(table, record);
    await t.put(record);
    await queueRecord(db, table, record);
    track(table, prev, record);
    return record;
  });
}

/**
 * The diary entry of a training session as it is to be stored: what the person changed with it goes into the session at once
 * (`writeEntry`), so that two devices only ever merge sessions. Every other entry, and one whose session this device does not
 * have yet, as it is. `UserDb.transaction` brings the tables along.
 */
async function entryOfSession(
  db: UserDb,
  prev: ExerciseEntry | undefined,
  next: ExerciseEntry,
): Promise<ExerciseEntry> {
  const sessionId = entrySessionId(next.id);
  const session = sessionId === null ? undefined : await db.trainingSessions.get(sessionId);
  if (!session) return next;
  const written = writeEntry(session, prev, next, db.device);
  noteRefused(written.refused);
  await keepLost(db, written.lost);
  if (written.session !== session) {
    await db.trainingSessions.put(written.session);
    await queueRecord(db, 'trainingSessions', written.session);
  }
  return written.entry;
}

/** Something derived that does not pass its schema is not stored: a fault of the app, which must not stay unseen. */
function noteRefused(refused: readonly string[] | undefined): void {
  if (refused?.length) console.error('training data not stored', refused);
}

/** The checks of the server's push: the schema and the fixed id of one-per-day records. */
function validate(table: SyncTable, record: SyncRecordMap[SyncTable]): void {
  SYNC_SCHEMAS[table].parse(record);
  const expected = requiredId(table, record as unknown as Record<string, unknown>);
  if (expected !== null && record.id !== expected) throw new Error(`id must be ${expected}`);
}

/**
 * Takes a record from a JSON backup as it is, with the version it had (`updatedAt` is kept), so the
 * last-write-wins rule decides against the device and later the server: a newer change or deletion
 * there always beats the backup. A weight that is replaced stays among the day's earlier ones (`absorbWeight`);
 * a training session or row is merged with the one of the device (`takeMerged`), and session and diary entry settle.
 * Returns false when the device's record wins (nothing written).
 */
export async function importRecord<T extends SyncTable>(
  db: UserDb,
  table: T,
  backup: SyncRecordMap[T],
): Promise<boolean> {
  validate(table, backup);
  return db.transaction('rw', takenTables(db, [table]), async () => {
    const t = db.syncTable(table);
    const local = await t.get(backup.id);
    const met: MetEntries = new Map();
    noteMet(met, table, local, backup);
    if (isMergedTable(table) && local) {
      const taken = await takeMerged(db, table, local, backup);
      if (taken !== local) await queueRecord(db, table, taken);
      await settleMet(db, met);
      return taken !== local;
    }
    if (!incomingWins(local, backup)) return settleMet(db, met);
    const record =
      table === 'weightEntries' && local
        ? absorbWeight(backup as WeightEntry, local as WeightEntry)
        : table === 'settings' && local
          ? absorbLook(backup as Settings, local as Settings)
          : backup;
    await t.put(record);
    await queueRecord(db, table, record);
    await settleMet(db, met);
    return true;
  });
}

/** Puts a stored record into the outbox, inside the transaction that stored it. */
export const queueRecord = (db: UserDb, table: SyncTable, { id, updatedAt }: AnySyncRecord) =>
  db.outbox.put({ key: `${table}:${id}`, table, id, updatedAt });

/** The tables that taking in records of `tables` writes (pull, backup), for the transaction around it. */
export const takenTables = (db: UserDb, tables: readonly SyncTable[]): Table[] => [
  ...new Set<Table>([
    ...tables.map((t) => db.syncTable(t)),
    ...(tables.some((t) => isMergedTable(t) || t === 'exerciseEntries')
      ? [db.trainingSessions, db.trainingChanges, db.exerciseEntries]
      : []),
    db.outbox,
  ]),
];

/**
 * Takes in another version of a training session or row (pull, backup) in the place of last write wins: both are
 * merged (`mergeTraining`), and a value that gave way is stored as a change, unless that change is known, a deleted
 * one too. Returns the record that is stored now, `local` itself when nothing was to be taken; whether it has to go
 * up is up to the caller, the changes are in the outbox. Inside a transaction over `takenTables`.
 */
export async function takeMerged(
  db: UserDb,
  table: MergedTable,
  local: AnySyncRecord,
  incoming: AnySyncRecord,
): Promise<AnySyncRecord> {
  const { record, lost, refused } = meetTraining(table, local as SessionRow, incoming as SessionRow);
  noteRefused(refused);
  if (record !== local) await db.syncTable(table).put(record);
  await keepLost(db, lost);
  return record;
}

async function keepLost(db: UserDb, lost: readonly TrainingChange[]): Promise<void> {
  for (const change of lost) {
    if (await db.trainingChanges.get(change.id)) continue;
    await db.trainingChanges.put(change);
    await queueRecord(db, 'trainingChanges', change);
  }
}

/** Training sessions that were taken in, or their diary entry: by the session, every version of the entry that met. */
export type MetEntries = Map<string, ExerciseEntry[]>;
/** Notes a record that is taken in, with the one it meets here, also when that one wins. */
export function noteMet(
  met: MetEntries,
  table: SyncTable,
  local: AnySyncRecord | undefined,
  incoming: AnySyncRecord,
): void {
  const id = table === 'trainingSessions' ? incoming.id : entrySessionId(incoming.id);
  if (id === null || (table !== 'trainingSessions' && table !== 'exerciseEntries')) return;
  const versions = met.get(id) ?? [];
  if (table === 'exerciseEntries')
    for (const v of [local, incoming]) if (v) versions.push(v as ExerciseEntry);
  met.set(id, versions);
}

/**
 * Settles these sessions with their diary entries (`settleSession`) after records were taken in. What changes goes into the
 * outbox; the answer is whether anything did. Inside a transaction over `takenTables`.
 */
export async function settleMet(db: UserDb, met: MetEntries): Promise<boolean> {
  let changed = false;
  for (const [id, versions] of met) if (await settleStored(db, id, versions)) changed = true;
  return changed;
}

/** Settles one session as it is stored with its entry and `others`, versions of that which are stored no more. */
export async function settleStored(
  db: UserDb,
  sessionId: string,
  others: readonly ExerciseEntry[] = [],
): Promise<boolean> {
  const session: TrainingSession | undefined = await db.trainingSessions.get(sessionId);
  const stored = await db.exerciseEntries.get(sessionEntryId(sessionId));
  if (!session || !stored) return false;
  const settled = settleSession(session, [stored, ...others]);
  noteRefused(settled.refused);
  await keepLost(db, settled.lost);
  if (settled.session !== session) {
    await db.trainingSessions.put(settled.session);
    await queueRecord(db, 'trainingSessions', settled.session);
  }
  const { entry } = settled;
  const isSame = !entry || stableStringify(entry) === stableStringify(stored);
  if (!isSame) {
    await db.exerciseEntries.put(entry);
    await queueRecord(db, 'exerciseEntries', entry);
  }
  return !isSame || settled.session !== session;
}

/** Soft delete (tombstone) so the deletion syncs to other devices. */
export async function deleteRecord(db: UserDb, table: SyncTable, id: string): Promise<void> {
  await patchRecord(db, table, id, { deleted: true } as never);
}

/**
 * Restores a soft-deleted record (undo, trash); a live record is never purged (`purgedAt` back to null).
 * False when there is nothing to restore: no such record, or an own food or sport that was deleted for good.
 */
export async function restoreRecord(db: UserDb, table: SyncTable, id: string): Promise<boolean> {
  return !!(await patchRecord(db, table, id, { deleted: false } as never));
}

/**
 * `restoreRecord` for many at once (the undo of deleting several): one transaction, so all or none come back and whatever
 * watches the table reads it once, not once per record. Returns how many came back.
 */
export async function restoreRecords(db: UserDb, table: SyncTable, ids: readonly string[]): Promise<number> {
  return db.transaction('rw', [db.syncTable(table), db.outbox], async () => {
    let restored = 0;
    for (const id of ids) if (await restoreRecord(db, table, id)) restored++;
    return restored;
  });
}
