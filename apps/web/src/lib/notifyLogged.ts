import type { UserDb } from '@/db/dexie';
import { deleteRecord, restoreRecord } from '@/db/write';
import { notify } from './notify';

/** The diary tables a log writes into. */
type LoggedTable = 'foodEntries' | 'exerciseEntries';

/**
 * The one toast after something was logged into the diary, on every way there is: `what` (the name in „…“,
 * with a target or "von gestern" where the way says one) and "eingetragen", without kcal, with "Rückgängig".
 * The undo takes back exactly the entries `ids` and puts back the entries the log `replaced`, in one
 * transaction. A diary meal the log began is then empty, so the diary no longer shows it.
 */
export function notifyLogged(
  db: UserDb,
  table: LoggedTable,
  ids: readonly string[],
  what: string,
  replaced: readonly string[] = [],
): void {
  notify.undo(`${what} eingetragen`, () => {
    void db.transaction('rw', [db.table(table), db.outbox], async () => {
      for (const id of ids) await deleteRecord(db, table, id);
      for (const id of replaced) await restoreRecord(db, table, id);
    });
  });
}
