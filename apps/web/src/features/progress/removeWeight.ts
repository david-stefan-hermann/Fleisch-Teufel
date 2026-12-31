import type { WeightEntry } from '@ft/shared';
import type { UserDb } from '@/db/dexie';
import { deleteRecord, restoreRecord } from '@/db/write';
import { notify } from '@/lib/notify';

/** Deletes a weigh-in; the toast puts it back. */
export async function removeWeightWithUndo(db: UserDb, w: Pick<WeightEntry, 'id'>) {
  await deleteRecord(db, 'weightEntries', w.id);
  notify.undo('Gewicht gelöscht', () => void restoreRecord(db, 'weightEntries', w.id));
}
