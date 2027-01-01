/**
 * Where the plan of a day stands in the table of the diary: each dish with the meal it would be logged into
 * (`mealOfPlanned`), else under a head of its own at the time that meal is usually eaten. No React, no database.
 */
import { planMealOf, type ISODate } from '@ft/shared';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import { mealOfPlanned, type PlannedEntry } from '@/db/plan';
import type { DiaryPlan } from '@/hooks/plan';

export type DiaryBlock =
  | { meal: DiaryDayMeal; planned: PlannedEntry[] }
  | { meal: null; name: string; eatenAt: number; planned: PlannedEntry[] };

export function diaryBlocks(
  date: ISODate,
  meals: readonly DiaryDayMeal[],
  plan: DiaryPlan | undefined,
  standard: readonly string[],
): DiaryBlock[] {
  const blocks: DiaryBlock[] = meals.map((meal) => ({ meal, planned: [] }));
  if (plan?.date !== date) return blocks;
  const own = new Map<string, Extract<DiaryBlock, { meal: null }>>();
  for (const p of plan.planned) {
    const { slot, mealName } = planMealOf(p.mealName, standard);
    const found = mealOfPlanned(meals, { date, slot, mealName }, p.mealName);
    if (found) {
      blocks.find((b) => b.meal === found)!.planned.push(p);
      continue;
    }
    const key = p.mealName.toLowerCase();
    const had = own.get(key);
    if (had) had.planned.push(p);
    else own.set(key, { meal: null, name: p.mealName, eatenAt: plan.times.get(p.entry.id)!, planned: [p] });
  }
  // The meals keep their order; a planned one stands before the first that is eaten later.
  for (const block of [...own.values()].sort((a, b) => a.eatenAt - b.eatenAt)) {
    const at = blocks.findIndex((b) => (b.meal ? b.meal.eatenAt : b.eatenAt) > block.eatenAt);
    blocks.splice(at < 0 ? blocks.length : at, 0, block);
  }
  return blocks;
}
