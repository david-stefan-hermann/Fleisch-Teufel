/**
 * What is logged or saved carries a copy of its food (name, brand, values) or sport (name). A list or search that
 * offers it again reads the copy through here, in the app and on the server (the assistant). Only reading: no
 * stored record is rewritten. A deleted food or sport, or one the caller does not have, keeps the copy.
 */
import type { NutrientMap } from './nutrients.js';
import { scaleNutrients } from './nutrition.js';
import type { CustomExerciseType, ExerciseTemplate, Food, Meal, MealItem } from './schemas.js';

/** What a copy takes from its food. */
export type CurrentFood = Pick<Food, 'name' | 'brand' | 'nutrients'>;
export type CurrentFoods = ReadonlyMap<string, CurrentFood>;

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
export function mealWithCurrentFoods<T extends Pick<Meal, 'items'>>(meal: T, foods: CurrentFoods): T {
  const items = meal.items.map((i) => withCurrentFood(i, foods));
  return items.some((it, i) => it !== meal.items[i]) ? { ...meal, items } : meal;
}

/** The live own sports by id. */
export type OwnSports = ReadonlyMap<string, Pick<CustomExerciseType, 'id' | 'name'>>;

/** A saved training with the names its own sports have now; the same object when nothing differs. */
export function trainingWithCurrentSports<
  T extends Pick<ExerciseTemplate, 'typeKey' | 'typeName' | 'extraItems'>,
>(t: T, sports: OwnSports): T {
  const named = <I extends { typeKey: string; typeName: string }>(item: I): I => {
    const name = sports.get(item.typeKey)?.name;
    return name === undefined || name === item.typeName ? item : { ...item, typeName: name };
  };
  const first = named(t);
  const extraItems = t.extraItems?.map(named);
  return extraItems?.some((it, i) => it !== t.extraItems![i]) ? { ...first, extraItems } : first;
}
