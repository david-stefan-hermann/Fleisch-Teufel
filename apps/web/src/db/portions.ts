import { portionKey, uuidv7, type CustomFood, type Portion } from '@ft/shared';
import type { UserDb } from './dexie';
import { deleteRecord, patchRecord, saveRecord, upsertRecord } from './write';

/**
 * Keeps a portion of the person's own for a food ("Eigene Portion" on the food page). One portion per name:
 * a name the food already has from the person gets the new weight (entries keep theirs), else it is new.
 * With `id` that portion is changed, also its name.
 */
export async function saveUserPortion(
  db: UserDb,
  foodId: string,
  portion: Portion,
  id?: string,
): Promise<void> {
  await db.transaction('rw', [db.foodPortions, db.outbox], async () => {
    const same = await db.foodPortions
      .where('foodId')
      .equals(foodId)
      .filter((p) => !p.deleted && portionKey(p) === portionKey(portion))
      .toArray();
    const keep = id ?? same.sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id;
    // An older double of the name would come back once the kept one is deleted.
    for (const p of same) if (p.id !== keep) await deleteRecord(db, 'foodPortions', p.id);
    const { label, grams } = portion;
    if (keep) await patchRecord(db, 'foodPortions', keep, { label, grams });
    else await saveRecord(db, 'foodPortions', { id: uuidv7(), foodId, label, grams });
  });
}

/**
 * Deletes a portion of the person's own, with the older ones of its name that earlier versions stored beside it
 * (`latestPortions` hides them; they would come back). Returns the deleted ids, for the undo.
 */
export async function deleteUserPortion(db: UserDb, id: string): Promise<string[]> {
  return db.transaction('rw', [db.foodPortions, db.outbox], async () => {
    const portion = await db.foodPortions.get(id);
    if (!portion || portion.deleted) return [];
    const doubles = await db.foodPortions
      .where('foodId')
      .equals(portion.foodId)
      .filter((p) => !p.deleted && p.updatedAt <= portion.updatedAt && portionKey(p) === portionKey(portion))
      .toArray();
    for (const p of doubles) await deleteRecord(db, 'foodPortions', p.id);
    return doubles.map((p) => p.id);
  });
}

/**
 * Saves an own food from its editor. The editor lists the portions of the food together with those added on
 * the food page (`takenOver`, ids of `foodPortions`): they are part of the food's own list from now on, so
 * their records go, in the same transaction. One added meanwhile stays.
 */
export async function saveCustomFood(
  db: UserDb,
  id: string,
  fields: Omit<CustomFood, 'id' | 'updatedAt' | 'deleted'>,
  takenOver: readonly string[] = [],
): Promise<CustomFood> {
  return db.transaction('rw', [db.customFoods, db.foodPortions, db.outbox], async () => {
    // Over the stored record: fields the form does not know (newer app version) stay.
    const record = await upsertRecord(db, 'customFoods', id, () => ({ id, ...fields }));
    for (const portionId of takenOver) await deleteUserPortion(db, portionId);
    return record;
  });
}
