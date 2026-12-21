/**
 * What is logged is logged: a meal group keeps its photos for good, whatever happens to the saved meal
 * later. Groups logged before that rule may have no photo list of their own (`photoIds` null and no
 * `photoId`) and show their saved meal's current photo (`groupPicture`). This device turns that picture
 * into the group's own list once, through the normal write path, after a sync (`SyncEngine`).
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { groupPicture, ownPhotoIds, type FoodEntry } from '@ft/shared';
import type { UserDb } from './dexie';
import { followGroupDraft, groupEntries, groupVersion } from './groupDraft';
import { patchRecord } from './write';

/**
 * Gives every live group of a saved meal without a list of its own the picture it shows now as its own
 * list (`groupPicture`: the live meal's photo, else an empty list). A group whose meal is not on this
 * device yet waits. Idempotent: a group with a list (also an empty one) is never written again, and two
 * devices doing it at once write the same value (LWW keeps one). An open draft of the group follows
 * (`followGroupDraft`), so it gets no conflict banner. Returns the number of entries written.
 */
export async function adoptGroupPhotos(db: UserDb): Promise<number> {
  return db.transaction('rw', [db.foodEntries, db.meals, db.outbox, db.kv], async () => {
    const legacy = await db.foodEntries
      .filter((e) => !e.deleted && !!e.groupId && !!e.mealId && ownPhotoIds(e) === null)
      .toArray();
    const groups = new Map<string, FoodEntry>();
    for (const e of legacy) groups.set(`${e.groupId}|${e.date}`, e);
    let written = 0;
    for (const sample of groups.values()) {
      const groupId = sample.groupId!;
      const entries = await groupEntries(db, groupId, sample.date);
      const first = entries[0];
      // The group already shows a list of its own (an entry added later carries it).
      if (!first?.mealId || ownPhotoIds(first) !== null) continue;
      const meal = await db.meals.get(first.mealId);
      if (!meal) continue;
      const ids = groupPicture(first, meal).ids;
      const before = groupVersion(entries);
      try {
        for (const e of entries) {
          if (ownPhotoIds(e) !== null) continue;
          await patchRecord(db, 'foodEntries', e.id, { photoId: ids[0] ?? null, photoIds: ids });
          written++;
        }
      } catch {
        // A record the write checks refuse (an older app's record): it keeps showing its stand-in.
        continue;
      }
      await followGroupDraft(db, groupId, sample.date, before, new Map());
    }
    return written;
  });
}
