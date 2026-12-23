/**
 * Changes the server makes itself (the steps import, the shopping list API). They go through the normal
 * `push`, so every device gets them with its next pull and the rules of the sync hold for them too.
 */
import { nextVersion, type SyncTable } from '@ft/shared';
import type { Db } from '../db/client.js';
import { lockUser, push } from './service.js';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

type Stored = { id: string; updatedAt: number };

export interface ServerWriter {
  /** Read inside this transaction: no device can push in between. */
  tx: Tx;
  /**
   * Queues a record. `prev` is the stored one (undefined: new). A device may run up to five minutes ahead, so
   * the version is `nextVersion` of the stored one and always beats it. An unchanged record is not written.
   */
  put<T extends Stored>(table: SyncTable, prev: T | undefined, next: Omit<T, 'updatedAt'>): void;
}

const sameFields = (prev: Stored, next: object) =>
  Object.entries(next).every(
    ([k, v]) => JSON.stringify((prev as Record<string, unknown>)[k] ?? null) === JSON.stringify(v ?? null),
  );

/** Runs `fn` under the sync lock of the account and pushes what it queued, all of it or nothing. */
export async function serverWrite<R>(
  db: Db,
  userId: string,
  fn: (w: ServerWriter) => Promise<R>,
  now = Date.now(),
): Promise<R> {
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const records: { table: SyncTable; data: Record<string, unknown> & { id: string } }[] = [];
    const result = await fn({
      tx,
      put(table, prev, next) {
        if (prev && sameFields(prev, next)) return;
        records.push({ table, data: { ...next, updatedAt: nextVersion(prev?.updatedAt, now) } as never });
      },
    });
    if (records.length) {
      const { stale, rejected } = await push(tx, userId, { records }, now);
      // Ids and reasons only, never contents.
      if (stale.length || rejected.length)
        throw new Error(`server write not applied: ${JSON.stringify({ stale, rejected })}`);
    }
    return result;
  });
}
