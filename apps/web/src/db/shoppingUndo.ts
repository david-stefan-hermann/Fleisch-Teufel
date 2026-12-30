/**
 * Deletions on the shopping pages that can still be taken back after the app was ended (iOS ends it in the background):
 * entries never go to the trash. Only deletions, for one day: the other steps write old values, which after a while would
 * overwrite newer ones. Each record is kept with the version its deletion had, and only what still is exactly that deletion
 * comes back; what was changed since, here or on another device, stays.
 *
 * `undoShoppingChange` is the way back from a step that was taken back ("Wiederholen") and from there again.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import type { SyncTable } from '@ft/shared';
import { undoChange } from './change';
import type { Change, UndoStep, UserDb } from './dexie';
import { runUndo } from './undo';

export interface KeptDeletion {
  key: string;
  /** The page it belongs to: a list's id, or the overview. */
  scope: string;
  label: string;
  at: number;
  records: { table: SyncTable; id: string; updatedAt: number }[];
}

const KEY = 'shoppingUndo';
export const KEEP_DELETION_MS = 24 * 60 * 60 * 1000;
const MOST = 50;

const stored = async (db: UserDb) => ((await db.kv.get(KEY))?.value as KeptDeletion[] | undefined) ?? [];

const store = (db: UserDb, kept: readonly KeptDeletion[]) =>
  kept.length > 0 ? db.kv.put({ key: KEY, value: kept }) : db.kv.delete(KEY);

/** Whether undoing these steps only brings deleted records back. */
export const isDeletion = (undo: readonly UndoStep[]) =>
  undo.length > 0 && undo.every((s) => s.kind === 'restore');

/** The records of a deletion as they are now, those that came back or were written since left out. */
async function stillDeleted(db: UserDb, records: KeptDeletion['records']): Promise<KeptDeletion['records']> {
  const out: KeptDeletion['records'] = [];
  for (const r of records) {
    const now = await db.syncTable(r.table).get(r.id);
    if (now?.deleted && now.updatedAt === r.updatedAt) out.push(r);
  }
  return out;
}

/** Keeps a deletion that was just made (`undo`: its steps, `isDeletion`). */
export async function keepDeletion(
  db: UserDb,
  entry: Pick<KeptDeletion, 'key' | 'scope' | 'label'>,
  undo: readonly UndoStep[],
): Promise<void> {
  const ids = undo.flatMap((s) => (s.kind === 'restore' ? s.ids.map((id) => ({ table: s.table, id })) : []));
  await db.transaction('rw', [db.kv, ...tablesOf(db, ids)], async () => {
    const records: KeptDeletion['records'] = [];
    for (const r of ids) {
      const now = await db.syncTable(r.table).get(r.id);
      if (now?.deleted) records.push({ ...r, updatedAt: now.updatedAt });
    }
    if (records.length === 0) return;
    const at = Date.now();
    const others = (await stored(db)).filter((k) => k.at > at - KEEP_DELETION_MS);
    await store(db, [...others, { ...entry, at, records }].slice(-MOST));
  });
}

/** What can still be taken back, the oldest first; what is too old or has nothing left to bring back is dropped. */
export async function readKeptDeletions(db: UserDb, now = Date.now()): Promise<KeptDeletion[]> {
  const kept = (await stored(db)).filter((k) => k.at > now - KEEP_DELETION_MS);
  const out: KeptDeletion[] = [];
  for (const k of kept) if ((await stillDeleted(db, k.records)).length > 0) out.push(k);
  return out;
}

export async function forgetDeletion(db: UserDb, key: string): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const kept = await stored(db);
    if (kept.some((k) => k.key === key))
      await store(
        db,
        kept.filter((k) => k.key !== key),
      );
  });
}

/** The steps that bring back what a change deleted. */
export const deletedIn = (change: Change): UndoStep[] =>
  change
    .filter((c) => c.record.deleted)
    .map((c) => ({ kind: 'restore', table: c.table, ids: [c.record.id] }));

/**
 * Puts every record of a change back as it was before it (`undoChange`), each for itself, an entry together with its
 * photos: what was written since, here or on another device, stays. Returns how many stayed. In the caller's transaction.
 */
export async function undoShoppingChange(db: UserDb, change: Change): Promise<number> {
  const entries = new Set(change.filter((c) => c.table === 'shoppingItems').map((c) => c.record.id));
  const parts = new Map<string, Change>();
  for (const c of change) {
    const itemId = 'itemId' in c.record && c.table === 'shoppingPhotos' ? String(c.record.itemId) : '';
    const key = entries.has(itemId) ? `shoppingItems:${itemId}` : `${c.table}:${c.record.id}`;
    parts.set(key, [...(parts.get(key) ?? []), c]);
  }
  let stayed = 0;
  for (const part of parts.values()) if (!(await undoChange(db, part))) stayed++;
  return stayed;
}

/** Brings back what is still deleted as it was then. */
export async function undoDeletion(db: UserDb, { key, records }: KeptDeletion): Promise<void> {
  await db.transaction('rw', [db.kv, db.outbox, ...tablesOf(db, records)], async () => {
    const steps = (await stillDeleted(db, records)).map(({ table, id }): UndoStep => ({
      kind: 'restore',
      table,
      ids: [id],
    }));
    await runUndo(db, steps);
    await forgetDeletion(db, key);
  });
}

const tablesOf = (db: UserDb, records: readonly { table: SyncTable }[]) =>
  [...new Set(records.map((r) => r.table))].map((t) => db.syncTable(t));
