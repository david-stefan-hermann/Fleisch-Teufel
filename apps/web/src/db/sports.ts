/**
 * Own sports (`exerciseTypes`: name and MET value). What is logged keeps the name, MET and kcal it was logged
 * with (`exerciseEntries`), and a saved training carries a copy of the sport's name. A list that offers a sport
 * again (saved trainings, "Zuletzt") reads that copy through here, so one sport has one name everywhere: the twin
 * of `currentFood.ts`. Only reading: no stored record is rewritten when a sport is renamed. A deleted sport, or
 * one this device does not have, keeps the copy.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  trainingWithCurrentSports,
  type CustomExerciseType,
  type ExerciseTemplate,
  type OwnSports,
} from '@ft/shared';
import type { Change, UserDb } from './dexie';
import { deleteRecord, patchRecord, trackChange } from './write';

export { trainingWithCurrentSports, type OwnSports };

export async function ownSports(db: UserDb): Promise<OwnSports> {
  return new Map((await db.exerciseTypes.filter((t) => !t.deleted).toArray()).map((t) => [t.id, t]));
}

/** Saved trainings with the names of now (one read for all of them). */
export async function currentTrainings(
  db: UserDb,
  trainings: readonly ExerciseTemplate[],
): Promise<ExerciseTemplate[]> {
  const sports = await ownSports(db);
  return trainings.map((t) => trainingWithCurrentSports(t, sports));
}

/**
 * Changes an own sport; `patch` holds only what the person changed, so another field changed on another device
 * meanwhile stays. Returns what it wrote (`undoChange`), null when it is gone (deleted meanwhile, also on another device): never revived.
 */
export async function updateSport(
  db: UserDb,
  id: string,
  patch: Partial<Pick<CustomExerciseType, 'name' | 'met'>>,
): Promise<Change | null> {
  return db.transaction('rw', [db.exerciseTypes, db.outbox], async () => {
    const change = trackChange();
    const prev = await db.exerciseTypes.get(id);
    if (!prev || prev.deleted) return null;
    await patchRecord(db, 'exerciseTypes', id, patch);
    return change;
  });
}

/** Deletes an own sport; what was logged with it, the saved trainings that hold it and its pin stay. */
export const deleteSport = (db: UserDb, id: string) => deleteRecord(db, 'exerciseTypes', id);
