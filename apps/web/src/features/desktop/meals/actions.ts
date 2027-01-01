/** What a person does with rows of the meals list on a computer: the app's functions and toasts. No React. */
import { uuidv7, type Meal } from '@ft/shared';
import { copySavedMealsToClipboard, copySavedMealToClipboard, whileCopying } from '@/db/clipboard';
import type { UserDb } from '@/db/dexie';
import { mealItem } from '@/db/mealDraft';
import { mealPin, readPinIndex, setPinned } from '@/db/pins';
import { deleteRecord, restoreRecords, saveRecord } from '@/db/write';
import { fmt0 } from '@/lib/format';
import { notify, notifyCopied } from '@/lib/notify';

/** A meal takes this many ingredients (`mealSchema`). */
export const MAX_ITEMS = 100;

export const nameOfMeals = (meals: readonly Meal[]) =>
  meals.length === 1 ? `„${meals[0]!.name}“` : `${fmt0(meals.length)} Meals`;

export async function copyMeals(db: UserDb, meals: readonly Meal[]): Promise<void> {
  const [first] = meals;
  if (!first) return;
  const name = meals.length === 1 ? first.name : `${fmt0(meals.length)} Meals`;
  await whileCopying<unknown>(
    meals.length === 1 ? copySavedMealToClipboard(db, first) : copySavedMealsToClipboard(db, name, meals),
  );
  notifyCopied(name);
}

export async function pinMeals(db: UserDb, meals: readonly Meal[], on: boolean): Promise<void> {
  const pins = await readPinIndex(db);
  const changed = meals.filter((meal) => pins.isPinned(mealPin(meal)) !== on);
  if (changed.length === 0) return;
  const pinAll = (to: boolean) =>
    db.transaction('rw', [db.pins, db.outbox, db.foodCache], async () => {
      for (const meal of changed) await setPinned(db, mealPin(meal), to);
    });
  await pinAll(on);
  notify.undo(`${nameOfMeals(changed)} ${on ? 'angepinnt' : 'nicht mehr angepinnt'}`, () => void pinAll(!on));
}

export async function deleteMeals(db: UserDb, meals: readonly Meal[]): Promise<void> {
  if (meals.length === 0) return;
  await db.transaction('rw', [db.meals, db.outbox], async () => {
    for (const meal of meals) await deleteRecord(db, 'meals', meal.id);
  });
  notify.undo(
    `${nameOfMeals(meals)} gelöscht`,
    () =>
      void restoreRecords(
        db,
        'meals',
        meals.map((m) => m.id),
      ),
  );
}

/** One new meal with the ingredients of all of them. */
export async function joinMeals(db: UserDb, name: string, meals: readonly Meal[]): Promise<void> {
  const id = uuidv7();
  const items = meals.flatMap((m) => m.items).map(mealItem);
  await saveRecord(db, 'meals', {
    id,
    name: name.trim().slice(0, 120),
    items,
    photoId: meals.find((m) => m.photoId)?.photoId ?? null,
    cookedGrams: null,
  });
  notify.undo(`„${name.trim()}“ gespeichert`, () => void deleteRecord(db, 'meals', id));
}
