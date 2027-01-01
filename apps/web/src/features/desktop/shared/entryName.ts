import type { FoodEntry } from '@ft/shared';
import type { DeskData } from '../data/buildDeskData';

/**
 * What an entry, or the meal it was logged with, is called. `groupName` is empty while a logged meal keeps its name:
 * then the saved meal tells it, also a deleted one (as in the diary, `MealCard`).
 */
export const entryName = (
  desk: Pick<DeskData, 'savedMealName'>,
  e: Pick<FoodEntry, 'name' | 'groupId' | 'groupName' | 'mealId'>,
): string => (e.groupId ? e.groupName || (e.mealId && desk.savedMealName(e.mealId)) || 'Meal' : e.name);
