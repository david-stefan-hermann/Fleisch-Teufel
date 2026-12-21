/**
 * What is logged is logged: a meal group keeps its photos for good, whatever happens to the saved meal
 * later. Groups logged before that rule may have no photo list of their own (`photoIds` null and no
 * `photoId`) and show their saved meal's photo (`groupPicture`). This device turns that picture into the
 * group's own list once, after a sync (`SyncEngine`). The writes are `backfillRecord`: weaker than any edit
 * a person made.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { groupPicture, ownPhotoIds, type FoodEntry } from '@ft/shared';
import type { UserDb } from './dexie';
import { followGroupDraft, groupEntries, groupVersion } from './groupDraft';
import { backfillRecord } from './write';

/**
 * Gives every live group of a saved meal with entries without a list of their own the picture it shows: the
 * first own list any of its entries has, else `groupPicture` (the meal's photo, also a deleted one's, else an
 * empty list). A group whose meal is not on this device yet waits. Idempotent: an own list (also an empty
 * one) is never written again, and two devices doing it at once write the same value under the same version.
 * An open draft of the group follows (`followGroupDraft`), so it gets no conflict banner. Returns the number
 * of entries written.
 */
export async function adoptGroupPhotos(db: UserDb): Promise<number> {
  return db.transaction('rw', [db.foodEntries, db.meals, db.outbox, db.kv], async () => {
    const without = await db.foodEntries
      .filter((e) => !e.deleted && !!e.groupId && !!e.mealId && ownPhotoIds(e) === null)
      .toArray();
    let written = 0;
    for (const sample of groupSamples(without)) {
      const meal = await db.meals.get(sample.mealId!);
      if (!meal) continue;
      const entries = await groupEntries(db, sample.groupId!, sample.date);
      const own = entries.map(ownPhotoIds).find((ids) => ids !== null);
      const targets = entries.filter((e) => ownPhotoIds(e) === null);
      written += await backfillPhotos(db, entries, targets, own ?? groupPicture(sample, meal).ids);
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
  return db.transaction('rw', [db.foodEntries, db.meals, db.outbox, db.kv], async () => {
    const isEmptied = (e: FoodEntry) =>
      ownPhotoIds(e)?.length === 0 && e.loggedAt < PHOTO_RULE_SINCE && e.updatedAt < EMPTIED_UNTIL;
    const emptied = await db.foodEntries
      .filter((e) => !e.deleted && !!e.groupId && !!e.mealId && isEmptied(e))
      .toArray();
    let written = 0;
    for (const sample of groupSamples(emptied)) {
      const meal = await db.meals.get(sample.mealId!);
      if (!meal?.deleted || !meal.photoId) continue;
      const entries = await groupEntries(db, sample.groupId!, sample.date);
      if (!entries.every((e) => isEmptied(e) && (!!meal.purgedAt || meal.updatedAt <= e.updatedAt))) continue;
      written += await backfillPhotos(db, entries, entries, [meal.photoId]);
    }
    return written;
  });
}

/** One entry per group and day. */
function groupSamples(entries: readonly FoodEntry[]): Iterable<FoodEntry> {
  return new Map(entries.map((e) => [`${e.groupId}|${e.date}`, e])).values();
}

/** Writes the list onto `targets` of the group `entries`; an open draft of the group follows. */
async function backfillPhotos(
  db: UserDb,
  entries: readonly FoodEntry[],
  targets: readonly FoodEntry[],
  ids: string[],
): Promise<number> {
  const first = entries[0];
  if (!first) return 0;
  const before = groupVersion(entries);
  let written = 0;
  try {
    for (const e of targets) {
      await backfillRecord(db, 'foodEntries', e.id, { photoId: ids[0] ?? null, photoIds: ids });
      written++;
    }
  } catch {
    // A record the write checks refuse (an older app's record): it keeps showing what it showed.
  }
  if (written) await followGroupDraft(db, first.groupId!, first.date, before, new Map());
  return written;
}
