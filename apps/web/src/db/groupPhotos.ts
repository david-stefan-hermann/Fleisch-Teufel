/**
 * What is logged is logged: a meal group and a training package keep their picture for good, whatever
 * happens to the saved meal or training later. What was logged before that rule may have no photo list of
 * its own (`ownPhotoIds` null) and shows its saved thing's photo (`groupPicture`). This device turns that
 * picture into the group's own list once, after a sync (`SyncEngine`). The writes are `backfillRecord`:
 * weaker than any edit a person made.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  groupPicture,
  isStepsEntry,
  ownPhotoIds,
  packageIdOf,
  type ExerciseEntry,
  type FoodEntry,
  type GroupPhotoFields,
} from '@ft/shared';
import type { Table } from 'dexie';
import type { UserDb } from './dexie';
import type { RecordVersion } from './editorDraft';
import { followGroupDraft, groupEntries, groupVersion } from './groupDraft';
import { followTrainingGroupDraft, trainingGroupEntries } from './trainingGroupDraft';
import { backfillRecord } from './write';

type GroupEntry = GroupPhotoFields & { id: string; date: string; updatedAt: number };

/** What the takeover needs to know about meal groups or training packages. */
interface PhotoSide<E extends GroupEntry> {
  /** The tables of its transaction. */
  tables: Table[];
  /** Live entries of a saved thing that `match`. */
  find(match: (e: E) => boolean): Promise<E[]>;
  groupId(e: E): string;
  /** The saved meal or training an entry of `find` was logged from, also a deleted one. */
  saved(e: E): Promise<{ photoId?: string | null } | undefined>;
  /** The live entries of the group, in diary order. */
  entries(groupId: string, date: string): Promise<E[]>;
  write(id: string, photoIds: string[]): Promise<unknown>;
  /** Lets an open draft of the group follow. */
  follow(groupId: string, date: string, before: RecordVersion): Promise<void>;
}

const mealSide = (db: UserDb): PhotoSide<FoodEntry> => ({
  tables: [db.foodEntries, db.meals, db.outbox, db.kv],
  find: (match) =>
    db.foodEntries.filter((e) => !e.deleted && !!e.groupId && !!e.mealId && match(e)).toArray(),
  groupId: (e) => e.groupId!,
  saved: (e) => db.meals.get(e.mealId!),
  entries: (groupId, date) => groupEntries(db, groupId, date),
  write: (id, photoIds) => backfillRecord(db, 'foodEntries', id, { photoId: photoIds[0] ?? null, photoIds }),
  follow: (groupId, date, before) => followGroupDraft(db, groupId, date, before, new Map()),
});

const trainingSide = (db: UserDb): PhotoSide<ExerciseEntry> => ({
  tables: [db.exerciseEntries, db.exerciseTemplates, db.outbox, db.kv],
  // With a saved training every entry is part of a package (`packageIdOf`), also one without a `groupId`.
  find: (match) =>
    db.exerciseEntries.filter((e) => !e.deleted && !!e.templateId && !isStepsEntry(e) && match(e)).toArray(),
  groupId: (e) => packageIdOf(e)!,
  saved: (e) => db.exerciseTemplates.get(e.templateId!),
  entries: (groupId, date) => trainingGroupEntries(db, groupId, date),
  write: (id, photoIds) => backfillRecord(db, 'exerciseEntries', id, { photoIds }),
  follow: (groupId, date, before) => followTrainingGroupDraft(db, groupId, date, before),
});

/** Gives every live group of a saved meal without a photo list of its own the picture it shows (`adoptPhotos`). */
export const adoptGroupPhotos = (db: UserDb): Promise<number> => adoptPhotos(db, mealSide(db));

/** The same for logged training packages. */
export const adoptTrainingPhotos = (db: UserDb): Promise<number> => adoptPhotos(db, trainingSide(db));

/**
 * Gives every live group with entries without a list of their own the picture it shows: the first own list
 * any of its entries has (an older app adds a part without one), else `groupPicture` (the saved thing's
 * photo, also a deleted one's, else an empty list). A group whose saved thing is not on this device yet
 * waits. Idempotent: an own list (also an empty one) is never written again, and two devices doing it at
 * once write the same value under the same version. An open draft of the group follows, so it gets no
 * conflict banner. Returns the number of entries written.
 */
async function adoptPhotos<E extends GroupEntry>(db: UserDb, side: PhotoSide<E>): Promise<number> {
  return db.transaction('rw', side.tables, async () => {
    let written = 0;
    for (const sample of samples(side, await side.find((e) => ownPhotoIds(e) === null))) {
      const saved = await side.saved(sample);
      if (!saved) continue;
      const entries = await side.entries(side.groupId(sample), sample.date);
      const own = entries.map(ownPhotoIds).find((ids) => ids !== null);
      const targets = entries.filter((e) => ownPhotoIds(e) === null);
      written += await backfillPhotos(side, sample, entries, targets, own ?? groupPicture(sample, saved).ids);
    }
    return written;
  });
}

/** Commit time of the first deployed version in which logging writes the list: later groups are empty on purpose. */
export const PHOTO_RULE_SINCE = Date.parse('2026-12-21T19:25:29Z');
/** When the repair is deployed: a list emptied later was emptied by a person. */
export const EMPTIED_UNTIL = Date.parse('2026-12-23T00:00:00Z');

/**
 * The first takeover wrote an empty list for groups whose meal was deleted, which also means "the person
 * removed the photos". This gives such a group its meal's photo back (a tombstone keeps `photoId`, also one
 * removed from the trash for good), only when all of this holds:
 *
 * 1. every live entry of the group has an empty list,
 * 2. its meal is on this device, deleted, and has a photo,
 * 3. the group was logged before the rule (`PHOTO_RULE_SINCE`),
 * 4. the lists were written before this repair shipped (`EMPTIED_UNTIL`), and
 * 5. after the meal was deleted (a purged meal no longer tells when: its version moved with the purge).
 *
 * Idempotent: a repaired list is not empty, and one a person empties afterwards is newer than
 * `EMPTIED_UNTIL`. Returns the number of entries written.
 */
export async function restoreEmptiedGroupPhotos(db: UserDb): Promise<number> {
  const side = mealSide(db);
  return db.transaction('rw', side.tables, async () => {
    const isEmptied = (e: FoodEntry) =>
      ownPhotoIds(e)?.length === 0 && e.loggedAt < PHOTO_RULE_SINCE && e.updatedAt < EMPTIED_UNTIL;
    let written = 0;
    for (const sample of samples(side, await side.find(isEmptied))) {
      const meal = await db.meals.get(sample.mealId!);
      if (!meal?.deleted || !meal.photoId) continue;
      const entries = await side.entries(side.groupId(sample), sample.date);
      if (!entries.every((e) => isEmptied(e) && (!!meal.purgedAt || meal.updatedAt <= e.updatedAt))) continue;
      written += await backfillPhotos(side, sample, entries, entries, [meal.photoId]);
    }
    return written;
  });
}

/** One entry per group and day. */
function samples<E extends GroupEntry>(side: PhotoSide<E>, entries: readonly E[]): Iterable<E> {
  return new Map(entries.map((e) => [`${side.groupId(e)}|${e.date}`, e])).values();
}

/** Writes the list onto `targets` of the group `entries`; an open draft of the group follows. */
async function backfillPhotos<E extends GroupEntry>(
  side: PhotoSide<E>,
  sample: E,
  entries: readonly E[],
  targets: readonly E[],
  photoIds: string[],
): Promise<number> {
  const before = groupVersion(entries);
  let written = 0;
  try {
    for (const e of targets) {
      await side.write(e.id, photoIds);
      written++;
    }
  } catch {
    // A record the write checks refuse (an older app's record): it keeps showing what it showed.
  }
  if (written) await side.follow(side.groupId(sample), sample.date, before);
  return written;
}
