import type { AiAnalysisResult, MealItem } from '@ft/shared';
import { addAnalysisToDraft, chosenFoods } from '@/db/aiDraft';
import type { UserDb } from '@/db/dexie';
import { aiMealItems } from '@/db/entries';
import { addItemsToGroupDraft } from '@/db/groupDraft';
import { addItemsToMealDraft } from '@/db/mealDraft';
import { addItemsToMealLog } from '@/db/mealLogDraft';
import { rememberFood } from '@/foods/foodService';
import type { FoodInto } from '@/lib/into';

/** A target that takes ingredients as they are (an AI review takes foods, `addFoodToDraft`). */
export type ItemInto = Exclude<FoodInto, { kind: 'ai' }>;

/**
 * Adds ingredients to the draft of a saved meal, of a meal being logged or of a diary group (`date` is its day).
 * Returns false when the target is gone.
 */
export function addItemsToTarget(
  db: UserDb,
  into: ItemInto,
  items: readonly MealItem[],
  date: string,
): Promise<boolean> {
  switch (into.kind) {
    case 'meal':
      return addItemsToMealDraft(db, into.mealId, items);
    case 'log':
      return addItemsToMealLog(db, into.mealId, into.visit, items);
    case 'group':
      return addItemsToGroupDraft(db, into.groupId, date, items);
  }
}

/**
 * Adds what an analysis found (photos taken in the food search) to a target, below what it has: its name, photo
 * and other ingredients stay. An AI review takes the rows with their candidates, every other target the first
 * candidate at the model's grams. Returns how many were added (0: nothing usable), or null when the target is gone.
 */
export async function addAnalysisToTarget(
  db: UserDb,
  into: FoodInto,
  result: AiAnalysisResult,
  date: string,
): Promise<number | null> {
  const chosen = chosenFoods(result);
  const count = into.kind === 'ai' ? result.items.length : chosen.length;
  if (count === 0) return 0;
  // Before the target: a failure here must leave it untouched, or the next try would add everything twice.
  for (const { food } of chosen) if (!food.estimated) await rememberFood(db, food);
  const ok =
    into.kind === 'ai'
      ? await addAnalysisToDraft(db, into.localId, result)
      : await addItemsToTarget(db, into, aiMealItems(chosen), date);
  return ok ? count : null;
}

export const targetGoneText = (into: FoodInto | null): string =>
  into?.kind === 'group'
    ? 'Den Eintrag gibt es nicht mehr'
    : into?.kind === 'ai'
      ? 'Die Analyse gibt es nicht mehr'
      : 'Das Meal gibt es nicht mehr';
