import type { Meal } from '@ft/shared';
import { currentItems, currentMeals } from '@/db/currentFood';
import type { UserDb } from '@/db/dexie';
import type { MealDraft } from '@/db/mealDraft';

/** How both modes of the meal editor read the meal and their draft: with its foods as they are now. */
export const mealSource = {
  tables: (db: UserDb) => [db.meals, db.customFoods, db.foodCache],
  stored: async (db: UserDb, id: string) => {
    const meal = await db.meals.get(id);
    return meal && (await currentMeals(db, [meal]))[0];
  },
  // The stored draft copied its foods when it was written.
  current: async <D extends MealDraft>(db: UserDb, draft: D): Promise<D> => ({
    ...draft,
    items: await currentItems(db, draft.items),
  }),
  version: (meal: Meal) => String(meal.updatedAt),
};

export const isIngredientSearch = (pathname: string) => pathname === '/add';
