import { get, N, type FoodEntry, type ISODate } from '@ft/shared';
import type { DeskData } from '../data/buildDeskData';
import { entryName } from '../shared/entryName';
import { askedAt, type Held } from './history';
import { afterMeal, type AfterMeal } from './readings';

/** A meal of the diary with the measured curve around it. */
export interface MealCurve extends AfterMeal {
  id: string;
  date: ISODate;
  name: string;
  /** When it began, epoch ms. */
  at: number;
  /** Whole grams; null when none of its entries says anything about carbs. */
  carbs: number | null;
  kcal: number;
  /** What was eaten: the name of the saved meal, else the foods. */
  foods: string;
  entries: readonly FoodEntry[];
}

/** The sum of what the entries say about a nutrient; null when none of them says anything. */
export const knownSum = (entries: readonly FoodEntry[], code: string): number | null =>
  entries.some((e) => e.nutrients[code] !== undefined)
    ? entries.reduce((sum, e) => sum + get(e.nutrients, code), 0)
    : null;

/** The carbs of a day in grams; null when nothing eaten that day says anything about them. */
export const carbsOf = (desk: DeskData, date: ISODate): number | null =>
  knownSum(
    desk.mealsOf(date).flatMap((m) => m.entries),
    N.carbs,
  );

/** The meals of a day as they stand in the diary now, in the order they were eaten. */
export function mealCurvesOf(desk: DeskData, held: Held, date: ISODate): MealCurve[] {
  return desk.mealsOf(date).map((m) => {
    const carbs = knownSum(m.entries, N.carbs);
    return {
      ...afterMeal(held, m.eatenAt, askedAt(held)),
      id: m.id,
      date,
      name: m.name,
      at: m.eatenAt,
      carbs: carbs === null ? null : Math.round(carbs),
      kcal: m.entries.reduce((sum, e) => sum + get(e.nutrients, N.kcal), 0),
      foods: [...new Set(m.entries.map((e) => entryName(desk, e)))].join(', '),
      entries: m.entries,
    };
  });
}
