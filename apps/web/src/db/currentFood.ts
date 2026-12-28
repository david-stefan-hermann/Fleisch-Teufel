/**
 * Diary entries and the ingredients of saved meals carry a copy of their food (name, brand, values). For the
 * diary that is the point: what is logged is logged. A list that offers the food again ("Häufig", "Kürzlich",
 * "Zuletzt", saved meals) reads the copy through here, so it shows and logs the food as its page does now. Only
 * reading: no stored record is rewritten when a food changes. The rule itself is in `@ft/shared`
 * (`currentCopies.ts`), where the server's assistant reads it too; here is what comes out of Dexie.
 *
 * Own foods and the Open Food Facts products of this device are looked up. A BLS food never changes; a deleted
 * food, or one this device does not have, keeps the copy.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  mealWithCurrentFoods,
  withCurrentFood,
  type CurrentFood,
  type CurrentFoods,
  type Meal,
  type MealItem,
} from '@ft/shared';
import type { UserDb } from './dexie';

export { mealWithCurrentFoods, withCurrentFood, type CurrentFood, type CurrentFoods };

/**
 * From this many ids on, the whole table is read in one request: `bulkGet` asks IndexedDB once per id, which
 * takes a tenth of a second and more for the foods of a long diary (the tables hold hundreds of rows).
 */
const READ_ALL_FROM = 40;

/** The foods of `ids` as they are now, in one read per table. */
export async function currentFoods(
  db: UserDb,
  ids: Iterable<string | null>,
): Promise<Map<string, CurrentFood>> {
  const own: string[] = [];
  const off: string[] = [];
  for (const id of new Set(ids)) {
    if (!id || id.startsWith('bls:')) continue;
    (id.startsWith('off:') ? off : own).push(id);
  }
  const readOwn = () => (own.length < READ_ALL_FROM ? db.customFoods.bulkGet(own) : db.customFoods.toArray());
  const readOff = () =>
    off.length < READ_ALL_FROM
      ? db.foodCache.bulkGet(off)
      : db.foodCache.where('id').startsWith('off:').toArray();
  const [customs, products] = await Promise.all([own.length ? readOwn() : [], off.length ? readOff() : []]);
  const out = new Map<string, CurrentFood>();
  for (const c of customs) if (c && !c.deleted) out.set(c.id, c);
  for (const p of products) if (p) out.set(p.id, p);
  return out;
}

/** Ingredients with their foods of now. */
export async function currentItems<T extends MealItem>(db: UserDb, items: readonly T[]): Promise<T[]> {
  const foods = await currentFoods(
    db,
    items.map((i) => i.foodId),
  );
  return items.map((i) => withCurrentFood(i, foods));
}

/** Saved meals with the foods of now (one read for all of them). */
export async function currentMeals(db: UserDb, meals: readonly Meal[]): Promise<Meal[]> {
  const foods = await currentFoods(
    db,
    meals.flatMap((m) => m.items.map((i) => i.foodId)),
  );
  return meals.map((m) => mealWithCurrentFoods(m, foods));
}
