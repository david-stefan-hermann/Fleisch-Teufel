import type { MealItem } from '@ft/shared';
import type { UserDb } from '@/db/dexie';
import { addItemsToGroupDraft } from '@/db/groupDraft';
import { addItemsToMealDraft } from '@/db/mealDraft';
import { addItemsToMealLog } from '@/db/mealLogDraft';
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

export const targetGoneText = (into: FoodInto | null): string =>
  into?.kind === 'group'
    ? 'Den Eintrag gibt es nicht mehr'
    : into?.kind === 'ai'
      ? 'Die Analyse gibt es nicht mehr'
      : 'Das Meal gibt es nicht mehr';
