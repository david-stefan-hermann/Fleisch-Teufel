/** What the diary suggests from the week plan: where it stands, and when a meal it begins is eaten. */
import { dayId, eatenAtOf, uuidv7 } from '@ft/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import { addPlanned, logPlanned, usualEatenAt, type PlannedEntry } from '@/db/plan';
import { diaryBlocks } from '@/features/desktop/diary/planned';

const STANDARD = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'];
const DATE = '2026-11-19';
const at = (hour: number) => eatenAtOf(DATE, hour, 0);

const meal = (id: string, name: string, hour: number, over: object = {}) =>
  ({
    id,
    name,
    eatenAt: at(hour),
    virtual: false,
    entries: [],
    pending: [],
    ...over,
  }) as never as DiaryDayMeal;
const planned = (id: string, mealName: string, slot = 0) =>
  ({ entry: { id, slot }, name: id, mealName }) as never as PlannedEntry;

const shape = (meals: DiaryDayMeal[], list: [PlannedEntry, number][], date = DATE) =>
  diaryBlocks(
    DATE,
    meals,
    { date, planned: list.map(([p]) => p), times: new Map(list.map(([p, h]) => [p.entry.id, at(h)])) },
    STANDARD,
  ).map((b) => [b.meal ? b.meal.id : b.name, ...b.planned.map((p) => p.entry.id)]);

describe('diaryBlocks', () => {
  it('puts a dish into the last meal of its name, a standard one also into the meal without a record', () => {
    const virtual = meal(dayId.diaryMeal(DATE, 1), 'Mittag alt', 12, { virtual: true });
    const meals = [meal('a', 'Snacks', 10), virtual, meal('b', 'snacks', 16)];
    expect(
      shape(meals, [
        [planned('s', 'Snacks', 3), 15],
        [planned('l', 'Mittagessen', 1), 12],
      ]),
    ).toEqual([['a'], [virtual.id, 'l'], ['b', 's']]);
  });

  it('gives a meal the day does not have one head, at its usual time', () => {
    const meals = [meal('a', 'Frühstück', 8), meal('b', 'Abendessen', 19)];
    expect(
      shape(meals, [
        [planned('n', 'Nachts', 3), 23],
        [planned('p1', 'Pre-Workout', 3), 17],
        [planned('l', 'Mittagessen', 1), 12],
        [planned('p2', 'pre-workout', 3), 17],
      ]),
    ).toEqual([['a'], ['Mittagessen', 'l'], ['Pre-Workout', 'p1', 'p2'], ['b'], ['Nachts', 'n']]);
  });

  it('shows nothing of another day that was read before', () => {
    expect(shape([], [[planned('l', 'Mittagessen', 1), 12]], '2026-11-18')).toEqual([]);
  });
});

describe('a planned dish of a past day', () => {
  let db: UserDb;
  beforeEach(() => {
    db = new UserDb(`desk-planned-${uuidv7()}`);
  });

  it('begins its own meal at the time it is usually eaten, once', async () => {
    await db.diaryMeals.put({
      ...{ id: 'earlier', date: '2026-11-10', name: 'Pre-Workout', slot: 3, deleted: false },
      eatenAt: eatenAtOf('2026-11-10', 17, 30),
    } as never);
    const items = [
      {
        ...{ foodId: null, source: 'custom', name: 'Banane', brand: null, grams: 100, quantity: 100 },
        ...{ portionLabel: null, portionGrams: null, per100: {}, nutrients: { ENERCC: 90 } },
      },
    ] as never;
    const place = { date: DATE, slot: 3, mealName: 'Pre-Workout' };
    const { ids } = await addPlanned(db, [{ name: 'Banane', mealId: null, items, portions: 1, ...place }], {
      today: DATE,
    });
    const [a, b] = await Promise.all([logPlanned(db, ids), logPlanned(db, ids)]);
    expect(a.entryIds.length + b.entryIds.length).toBe(1);
    const made = (await db.diaryMeals.toArray()).filter((m) => m.date === DATE);
    expect(made.map((m) => m.eatenAt)).toEqual([await usualEatenAt(db, place)]);
    expect(made[0]!.eatenAt).toBe(eatenAtOf(DATE, 17, 30));
  });
});
