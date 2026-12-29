import type { UserDb } from '@/db/dexie';
import { undoWeight, type WeightWrite } from '@/db/weights';
import { fmt2 } from './format';
import { notify } from './notify';

/**
 * The toast after a weight was written over another one of its day: both values and "Rückgängig", which puts
 * the old record back. A deleted weight still in the trash counts too (its value would be gone from there).
 * Returns false, without a toast, when nothing was lost: then the page says what it did.
 */
export function notifyWeightReplaced(db: UserDb, write: WeightWrite): boolean {
  const { prev, record } = write;
  if (!prev || prev.purgedAt || (!prev.deleted && prev.kg === record.kg)) return false;
  notify.undo(
    prev.deleted
      ? `${fmt2(record.kg)} kg eingetragen`
      : `Gewicht von ${fmt2(prev.kg)} auf ${fmt2(record.kg)}\u00a0kg geändert`,
    () =>
      void undoWeight(db, write).then((undone) => {
        if (!undone) notify('Gewicht inzwischen neu geändert');
      }),
  );
  return true;
}
