/** Records for the tests of the desktop's diary table. */
import { dayId, eatenAtOf, type FoodEntry } from '@ft/shared';
import type { UserDb } from '@/db/dexie';
import { readDay } from '@/db/diaryMeals';
import { saveRecord } from '@/db/write';

export const DATE = '2026-11-19';
export const at = (hour: number, minute = 0) => eatenAtOf(DATE, hour, minute);

/** One entry; every 100 g have 100 kcal. */
export async function put(
  db: UserDb,
  id: string,
  meal: number,
  loggedAt: number,
  over: Partial<FoodEntry> = {},
): Promise<void> {
  await saveRecord(db, 'foodEntries', {
    id,
    date: DATE,
    meal,
    loggedAt,
    foodId: 'bls:X912033',
    source: 'bls',
    name: id,
    brand: null,
    grams: 100,
    portionLabel: '1 g',
    portionGrams: 1,
    quantity: 100,
    per100: { ENERCC: 100 },
    nutrients: { ENERCC: 100 },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
    ...over,
  });
}

export const group = { groupId: 'g', groupName: 'Bowl' };

/** Breakfast: Brei, Bowl (Reis, Bohnen), Kaffee; lunch: Suppe, Brot. */
export async function seed(db: UserDb): Promise<void> {
  await put(db, 'Brei', 0, at(8));
  await put(db, 'Reis', 0, at(8, 5), group);
  await put(db, 'Bohnen', 0, at(8, 6), { ...group, grams: 200, quantity: 200, nutrients: { ENERCC: 200 } });
  await put(db, 'Kaffee', 0, at(8, 10));
  await put(db, 'Suppe', 1, at(12));
  await put(db, 'Brot', 1, at(12, 10));
}

export const mealId = (slot: number) => dayId.diaryMeal(DATE, slot);
/** The day as `{ meal: [entry ids] }`. */
export const shape = async (db: UserDb) =>
  Object.fromEntries((await readDay(db, DATE)).map((m) => [m.name, m.entries.map((e) => e.id)]));
export const times = async (db: UserDb) =>
  Object.fromEntries((await db.foodEntries.toArray()).map((e) => [e.id, e.loggedAt]));
