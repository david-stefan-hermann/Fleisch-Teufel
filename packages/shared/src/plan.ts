/**
 * The week plan: the pure half (which meal a planned entry belongs to, what it holds, what it became in the diary).
 * Reads and writes are in `apps/web/src/db/plan.ts`, the shopping list from it in `planShopping.ts`.
 */
import { sameMealName } from './dayMeals.js';
import type { NutrientMap } from './nutrients.js';
import { multiplyNutrients, sumNutrients } from './nutrition.js';
import { mealNutrients, mealRawGrams } from './recipes.js';
import type { FoodEntry, Meal, MealItem, PlanEntry } from './schemas.js';

/** A row of the plan: a standard meal (`mealName` null), or an own one at its name. */
export interface PlanMeal {
  slot: number;
  mealName: string | null;
}

/** The index an own meal of the plan has; only its name tells it apart. */
export const OWN_PLAN_SLOT = 3;

/** What the meal is called now; `standard`: `settings.mealNames`. */
export const planMealName = (m: PlanMeal, standard: readonly string[]): string =>
  m.mealName ?? standard[m.slot] ?? '';

/** The row of the plan for a meal of this name: a standard one is its index, any other an own one. */
export function planMealOf(name: string, standard: readonly string[]): PlanMeal {
  const slot = standard.findIndex((s) => sameMealName(s, name));
  return slot >= 0 ? { slot, mealName: null } : { slot: OWN_PLAN_SLOT, mealName: name.trim() };
}

/**
 * Whether two places are the same row. An own name that a standard meal has now counts as that one; two standard meals
 * stay two, also under one name.
 */
export const samePlanMeal = (a: PlanMeal, b: PlanMeal, standard: readonly string[]): boolean =>
  a.mealName === null && b.mealName === null
    ? a.slot === b.slot
    : sameMealName(planMealName(a, standard), planMealName(b, standard));

/** Fixed ids of what a planned entry becomes in the diary: two devices that log it write the same records. */
export const planLogId = (planId: string, n: number): string => `${planLogPrefix(planId)}${n}`;
export const planLogPrefix = (planId: string): string => `pe:${planId}:`;
/** The group of a logged dish. */
export const planLogGroup = (planId: string): string => `pe:${planId}`;

/**
 * Whether it is in the diary. `made`: the diary entries made from it on this device, deleted ones too. All deleted: it was
 * not eaten after all and is planned again. None at all: they have not arrived yet.
 */
export const isPlanLogged = (
  entry: Pick<PlanEntry, 'loggedAt'>,
  made: readonly Pick<FoodEntry, 'deleted'>[],
): boolean => (entry.loggedAt ?? null) !== null && (made.length === 0 || made.some((e) => !e.deleted));

/** Nutrients of so many portions. */
export const planNutrients = (items: readonly Pick<MealItem, 'nutrients'>[], portions: number): NutrientMap =>
  multiplyNutrients(mealNutrients(items), portions);

/** The portions that weigh `grams`; null without a weight. */
export function planPortionsFor(items: readonly Pick<MealItem, 'grams'>[], grams: number): number | null {
  const weight = mealRawGrams(items);
  return weight > 0 && grams > 0 ? grams / weight : null;
}

/** Sum of several planned entries. */
export const sumPlanned = (list: readonly { nutrients: NutrientMap }[]): NutrientMap =>
  sumNutrients(list.map((e) => e.nutrients));

/**
 * How many portions of a saved meal these items are (rounded to ten thousandths: a sixteenth of a big pot counts); null when it is another dish: another food, or
 * one of them more or less than the others.
 */
export function portionsOfMeal(meal: Pick<Meal, 'items'>, items: readonly MealItem[]): number | null {
  if (meal.items.length !== items.length) return null;
  const pairs = meal.items.map((m, i) => [m, items[i]!] as const);
  const [first, eaten] = pairs[0]!;
  const share = (m: MealItem, i: MealItem) =>
    m.grams && i.grams ? i.grams / m.grams : m.quantity > 0 ? i.quantity / m.quantity : 0;
  const factor = share(first, eaten);
  if (!(factor > 0)) return null;
  const same = pairs.every(
    ([m, i]) =>
      m.foodId === i.foodId &&
      (m.foodId !== null || m.name === i.name) &&
      (m.grams === null) === (i.grams === null) &&
      (m.grams === null
        ? Math.abs(m.quantity * factor - i.quantity) < 0.01
        : Math.abs(m.grams * factor - i.grams!) < 1),
  );
  return same ? Math.max(0.0001, Math.round(factor * 10_000) / 10_000) : null;
}
