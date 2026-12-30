import type { UserDb } from '@/db/dexie';
import { restoreRecord } from '@/db/write';
import { errorMessage } from './api';
import { notify } from './notify';

/**
 * „„…“ gelöscht“ with "Rückgängig" for an own food or own sport. Deleted for good in the trash while the toast is still
 * there, nothing is left to bring back, and the toast says so.
 */
export function notifyDeleted(
  db: UserDb,
  table: 'customFoods' | 'exerciseTypes',
  { id, name }: { id: string; name: string },
): void {
  notify.undo(
    `„${name}“ gelöscht`,
    () =>
      void restoreRecord(db, table, id).then(
        (restored) => {
          if (!restored) notify(`„${name}“ ist endgültig gelöscht`);
        },
        (e: unknown) => notify.error(errorMessage(e)),
      ),
  );
}
