/**
 * Diary entries and the ingredients of saved meals carry a copy of their food (name, brand, values). For the
 * diary that is the point: what is logged is logged. A list that offers the food again ("Häufig", "Kürzlich",
 * "Zuletzt", saved meals) reads the copy through here, so it shows and logs the food as its page does now. Only
 * reading: no stored record is rewritten when a food changes.
 *
 * Own foods and the Open Food Facts products of this device are looked up. A BLS food never changes; a deleted
 * food, or one this device does not have, keeps the copy.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { scaleNutrients, type Food, type Meal, type MealItem, type NutrientMap } from '@ft/shared';
import type { UserDb } from './dexie';

/** What a copy takes from its food. */
export type CurrentFood = Pick<Food, 'name' | 'brand' | 'nutrients'>;
export type CurrentFoods = ReadonlyMap<string, CurrentFood>;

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

/** Same values, whatever the order of the keys (the server's `jsonb` sorts them its own way). */
function sameNutrients(a: NutrientMap, b: NutrientMap): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

/**
 * The entry or ingredient with its food of now. The amount and the weight of its portion stay
 * (`docs/features/amounts.md`, "One portion per name"); the same object when nothing differs.
 */
export function withCurrentFood<
  T extends Pick<MealItem, 'foodId' | 'name' | 'brand' | 'grams' | 'per100' | 'nutrients'>,
>(item: T, foods: CurrentFoods): T {
  const food = item.foodId ? foods.get(item.foodId) : undefined;
  if (!food) return item;
  const { name, brand, nutrients: per100 } = food;
  if (item.grams !== null && !(item.per100 && sameNutrients(item.per100, per100)))
    return { ...item, name, brand, per100, nutrients: scaleNutrients(per100, item.grams) };
  return item.name === name && item.brand === brand ? item : { ...item, name, brand };
}

/** `withCurrentFood` for every ingredient of a saved meal; the same object when nothing differs. */
export function mealWithCurrentFoods(meal: Meal, foods: CurrentFoods): Meal {
  const items = meal.items.map((i) => withCurrentFood(i, foods));
  return items.some((it, i) => it !== meal.items[i]) ? { ...meal, items } : meal;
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
