import { addDays, dayId, uuidv7, type MealItem } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import { logFoodEntry, logParts, logTrainings } from '@/db/entries';
import { setPinned } from '@/db/pins';
import { mealSuggestions } from '@/db/suggestions';
import { trainingHistory } from '@/db/trainingSuggestions';
import { saveRecord } from '@/db/write';

/*
 * Pin plan block 2, the diary chips "Zuletzt" (D13): a pinned food or saved meal moves to the front
 * among what the meal suggests anyway, nothing joins that the meal never had; pinned sports join the
 * pinned saved trainings at the front of the training chips.
 */

const db = () => new UserDb(`sp-${uuidv7()}`);
const TODAY = '2026-10-24';
const breakfast = (date: string) => dayId.diaryMeal(date, 0);

const item = (name: string, kcal = 100): MealItem => ({
  foodId: `bls:${name}`,
  source: 'bls',
  name,
  brand: null,
  grams: 100,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 100,
  per100: { ENERCC: kcal },
  nutrients: { ENERCC: kcal },
});
const entry = (name: string, meal = 0) => ({ ...item(name), meal, mealId: null, aiAnalysisId: null });

describe('food chips with pins (D13)', () => {
  it('a pinned food moves first among the meal’s suggestions; a pinned food the meal never had stays out', async () => {
    const d = db();
    for (let i = 1; i <= 5; i++) await logFoodEntry(d, entry('Hafer'), addDays(TODAY, -i));
    await logFoodEntry(d, entry('Ei'), addDays(TODAY, -20));
    await logFoodEntry(d, entry('Brot', 1), addDays(TODAY, -1));
    // Today's breakfast exists (its suggestions are keyed by it).
    await logFoodEntry(d, entry('Heute'), TODAY);
    expect((await mealSuggestions(d, TODAY, breakfast(TODAY))).map((s) => s.name)).toEqual(['Hafer', 'Ei']);

    await setPinned(d, { kind: 'food', ref: 'bls:Ei', name: 'Ei' }, true);
    await setPinned(d, { kind: 'food', ref: 'bls:Brot', name: 'Brot' }, true);
    expect((await mealSuggestions(d, TODAY, breakfast(TODAY))).map((s) => s.name)).toEqual(['Ei', 'Hafer']);

    await setPinned(d, { kind: 'food', ref: 'bls:Ei', name: 'Ei' }, false);
    expect((await mealSuggestions(d, TODAY, breakfast(TODAY))).map((s) => s.name)).toEqual(['Hafer', 'Ei']);
  });

  it('a pinned saved meal moves first', async () => {
    const d = db();
    for (let i = 1; i <= 4; i++) await logFoodEntry(d, entry('Hafer'), addDays(TODAY, -i));
    await logFoodEntry(d, entry('Heute'), TODAY);
    const meal = await saveRecord(d, 'meals', {
      id: uuidv7(),
      name: 'Bowl',
      items: [item('Reis')],
      photoId: null,
      cookedGrams: null,
    });
    const day = addDays(TODAY, -30);
    await logParts(
      d,
      [
        {
          kind: 'group',
          items: [item('Reis'), item('Huhn')],
          mealId: meal.id,
          groupName: null,
          aiAnalysisId: null,
          photoIds: [],
        },
      ],
      { date: day, meal: 0, diaryMealId: null },
    );
    expect((await mealSuggestions(d, TODAY, breakfast(TODAY))).map((s) => s.name)).toEqual(['Hafer', 'Bowl']);
    await setPinned(d, { kind: 'meal', ref: meal.id, name: 'Bowl' }, true);
    expect((await mealSuggestions(d, TODAY, breakfast(TODAY))).map((s) => s.name)).toEqual(['Bowl', 'Hafer']);
  });
});

const run = (typeKey: string) => ({
  typeKey,
  name: typeKey,
  minutes: 30,
  intensity: 'moderate' as const,
  met: 6,
  weightKg: 80,
  kcal: 200,
  note: null,
  templateId: null,
});

describe('training chips with pinned sports', () => {
  it('a pinned sport joins the front; a pinned sport never logged stays out', async () => {
    const d = db();
    for (let i = 1; i <= 4; i++) await logTrainings(d, addDays(TODAY, -i), [run('running')]);
    await logTrainings(d, addDays(TODAY, -30), [run('yoga')]);
    expect((await trainingHistory(d, TODAY)).suggestions.map((s) => s.key)).toEqual(['running', 'yoga']);
    await setPinned(d, { kind: 'sport', ref: 'yoga', name: 'Yoga' }, true);
    await setPinned(d, { kind: 'sport', ref: 'swimming', name: 'Schwimmen' }, true);
    const h = await trainingHistory(d, TODAY);
    expect(h.suggestions.map((s) => [s.key, s.pinned])).toEqual([
      ['yoga', true],
      ['running', false],
    ]);
  });
});
