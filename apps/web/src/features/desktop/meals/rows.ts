/** The rows of the meals list: what a saved meal is for the chosen amount, and what search and filter find. */
import {
  get,
  mealNutrients,
  mealWeightGrams,
  multiplyNutrients,
  N,
  sameMealName,
  searchKey,
  type FoodEntry,
  type ISODate,
  type Meal,
  type NutrientMap,
} from '@ft/shared';

export const BASES = [
  { value: '100', label: '100 g' },
  { value: 'portion', label: 'Portion' },
  { value: 'kcal', label: '100 kcal' },
] as const;
export type Basis = (typeof BASES)[number]['value'];

export interface MealUse {
  count: number;
  last: ISODate | null;
  /** The names of the diary meals it was logged into, the most frequent first. */
  names: readonly string[];
}
const UNUSED: MealUse = { count: 0, last: null, names: [] };

export interface MealRow {
  meal: Meal;
  /** For 100 g, the whole portion or 100 kcal; null without the weight or the kcal that needs. */
  n: NutrientMap | null;
  grams: number | null;
  use: MealUse;
}

/** A saved meal for the chosen amount, weighed as in its editor: after cooking, else the raw ingredients. */
export function valuesFor(meal: Meal, basis: Basis): Pick<MealRow, 'n' | 'grams'> {
  const whole = mealNutrients(meal.items);
  const weight = mealWeightGrams(meal);
  if (basis === 'portion') return { n: whole, grams: weight };
  if (basis === '100')
    return weight === null
      ? { n: null, grams: null }
      : { n: multiplyNutrients(whole, 100 / weight), grams: 100 };
  const kcal = get(whole, N.kcal);
  // Exactly 100 for every meal: what rounding leaves is no order.
  return kcal
    ? {
        n: { ...multiplyNutrients(whole, 100 / kcal), [N.kcal]: 100 },
        grams: weight && (weight * 100) / kcal,
      }
    : { n: null, grams: null };
}

/** A value of the row; null when no ingredient says it (a missing value is not 0). */
export const valueOf = (row: Pick<MealRow, 'n'>, code: string): number | null => row.n?.[code] ?? null;

/** Protein per 100 kcal. */
export function densityOf(row: Pick<MealRow, 'n'>): number | null {
  const kcal = valueOf(row, N.kcal);
  const protein = valueOf(row, N.protein);
  return kcal && protein !== null ? (protein / kcal) * 100 : null;
}

const byCount = (names: ReadonlyMap<string, ReadonlySet<string>>) =>
  [...names].sort((a, b) => b[1].size - a[1].size).map(([name]) => name);

/**
 * How often each saved meal was logged (a logging is its group), on which day last and into which diary meals.
 * `nameOf`: the name of the diary meal an entry is in.
 */
export function mealUses(
  entries: readonly FoodEntry[],
  nameOf: (entry: FoodEntry) => string | undefined,
): Map<string, MealUse> {
  const found = new Map<string, { loggings: Set<string>; last: ISODate; names: Map<string, Set<string>> }>();
  for (const e of entries) {
    if (e.deleted || !e.mealId) continue;
    let use = found.get(e.mealId);
    if (!use) found.set(e.mealId, (use = { loggings: new Set(), last: e.date, names: new Map() }));
    use.loggings.add(e.groupId ?? e.id);
    if (e.date > use.last) use.last = e.date;
    const name = nameOf(e);
    if (name) use.names.set(name, (use.names.get(name) ?? new Set()).add(e.groupId ?? e.id));
  }
  return new Map(
    [...found].map(([id, u]) => [id, { count: u.loggings.size, last: u.last, names: byCount(u.names) }]),
  );
}

/** What a search compares: the meal's name and those of its ingredients. */
export const mealText = (meal: Meal) => searchKey([meal.name, ...meal.items.map((i) => i.name)].join(' '));

export function mealRows(
  meals: readonly Meal[],
  uses: ReadonlyMap<string, MealUse>,
  basis: Basis,
): (MealRow & { text: string })[] {
  return meals.map((meal) => ({
    meal,
    ...valuesFor(meal, basis),
    use: uses.get(meal.id) ?? UNUSED,
    text: mealText(meal),
  }));
}

/** The rows every word of the search is in, and, with `slot`, that were logged into a meal of that name. */
export function findRows<R extends MealRow & { text: string }>(
  rows: readonly R[],
  query: string,
  slot: string | null,
): R[] {
  const words = searchKey(query).split(' ').filter(Boolean);
  return rows.filter(
    (r) =>
      words.every((w) => r.text.includes(w)) &&
      (slot === null || r.use.names.some((n) => sameMealName(n, slot))),
  );
}

/** The id of the meal an address of the editor is about. */
export const mealOf = (href: string | null): string | null =>
  href === null ? null : decodeURIComponent(/^\/meals\/([^/?]+)/.exec(href)?.[1] ?? '') || null;
