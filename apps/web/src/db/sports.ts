/**
 * Own sports (`exerciseTypes`: name and MET value). What is logged keeps the name, MET and kcal it was logged
 * with (`exerciseEntries`), and a saved training carries a copy of the sport's name. A list that offers a sport
 * again (saved trainings, "Zuletzt") reads that copy through here, so one sport has one name everywhere: the twin
 * of `currentFood.ts`. Only reading: no stored record is rewritten when a sport is renamed. A deleted sport, or
 * one this device does not have, keeps the copy.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import type { CustomExerciseType, ExerciseTemplate } from '@ft/shared';
import type { UserDb } from './dexie';
import { deleteRecord, patchRecord } from './write';

/** The live own sports by id. */
export type OwnSports = ReadonlyMap<string, Pick<CustomExerciseType, 'id' | 'name' | 'met'>>;

export async function ownSports(db: UserDb): Promise<OwnSports> {
  return new Map((await db.exerciseTypes.filter((t) => !t.deleted).toArray()).map((t) => [t.id, t]));
}

/** A saved training with the names its own sports have now; the same object when nothing differs. */
export function trainingWithCurrentSports(t: ExerciseTemplate, sports: OwnSports): ExerciseTemplate {
  const named = <T extends { typeKey: string; typeName: string }>(item: T): T => {
    const name = sports.get(item.typeKey)?.name;
    return name === undefined || name === item.typeName ? item : { ...item, typeName: name };
  };
  const first = named(t);
  const extraItems = t.extraItems?.map(named);
  return extraItems?.some((it, i) => it !== t.extraItems![i]) ? { ...first, extraItems } : first;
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
 * meanwhile stays. False when it is gone (deleted meanwhile, also on another device): never revived.
 */
export async function updateSport(
  db: UserDb,
  id: string,
  patch: Partial<Pick<CustomExerciseType, 'name' | 'met'>>,
): Promise<boolean> {
  return db.transaction('rw', [db.exerciseTypes, db.outbox], async () => {
    const prev = await db.exerciseTypes.get(id);
    if (!prev || prev.deleted) return false;
    await patchRecord(db, 'exerciseTypes', id, patch);
    return true;
  });
}

/** Deletes an own sport; what was logged with it, the saved trainings that hold it and its pin stay. */
export const deleteSport = (db: UserDb, id: string) => deleteRecord(db, 'exerciseTypes', id);
