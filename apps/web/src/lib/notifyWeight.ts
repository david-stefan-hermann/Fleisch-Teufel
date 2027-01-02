import type { UserDb } from '@/db/dexie';
import { weightChange, type WeightWrite } from '@/db/weights';
import { fmt2 } from './format';
import { notify } from './notify';
import { notifyChanged } from './notifyChanged';

/**
 * The toast after a weight was logged or changed: with "Rückgängig", which takes a new one out again (like every log,
 * `notifyLogged`) and puts a replaced one back (`notifyWeightReplaced`). `same`: what a save says that changed nothing.
 */
export function notifyWeight(db: UserDb, write: WeightWrite, same: string): void {
  const { prev, record } = write;
  if (notifyWeightReplaced(db, write)) return;
  if (prev && !prev.deleted) return void notify.success(same);
  notifyChanged(db, 'Gewicht', weightChange(write), { message: `${fmt2(record.kg)} kg eingetragen` });
}

/**
 * The toast after a weight was written over another one of its day: both values and "Rückgängig", which puts
 * the old record back. A deleted weight still in the trash counts too (its value would be gone from there).
 * Returns false, without a toast, when nothing was lost: then the page says what it did.
 */
export function notifyWeightReplaced(db: UserDb, write: WeightWrite): boolean {
  const { prev, record } = write;
  if (!prev || prev.purgedAt || (!prev.deleted && prev.kg === record.kg)) return false;
  notifyChanged(db, 'Gewicht', weightChange(write), {
    message: prev.deleted
      ? `${fmt2(record.kg)} kg eingetragen`
      : `Gewicht von ${fmt2(prev.kg)} auf ${fmt2(record.kg)}\u00a0kg geändert`,
  });
  return true;
}
