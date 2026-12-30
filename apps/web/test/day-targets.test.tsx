import { targetsForDate, uuidv7, type ExerciseEntry, type Goal } from '@ft/shared';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { useDayTargets } from '@/hooks/data';

/*
 * "Anteil am Budget" of a food, meal or group: the kcal at the budget of its day (goal plus credited training and
 * steps), macros and micros at their targets.
 */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));

const DAY = '2026-12-18';
const goal = {
  id: 'g:2026-11-01',
  updatedAt: 1,
  deleted: false,
  validFrom: '2026-11-01',
  days: Array.from({ length: 7 }, () => ({ kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 })),
  micros: {},
} as Goal;
const training = (id: string, date: string, typeKey: string, kcal: number) =>
  ({
    id,
    date,
    typeKey,
    name: typeKey,
    kcal,
    minutes: 30,
    loggedAt: 1,
    updatedAt: 1,
    deleted: false,
  }) as ExerciseEntry;

beforeEach(async () => {
  db = new UserDb(`x-${uuidv7()}`);
  await db.goals.put(goal);
  await db.exerciseEntries.bulkPut([
    training('x1', DAY, 'run', 300),
    training(`s:${DAY}`, DAY, 'steps', 200),
    training('x2', '2026-12-17', 'run', 900),
  ]);
});
afterEach(() => {
  cleanup();
  void db.delete();
});

describe('useDayTargets', () => {
  it.each([
    [true, true, 2500],
    [true, false, 2300],
    [false, true, 2200],
    [false, false, 2000],
  ])('training credited %s, steps %s: %i kcal', async (addExerciseCalories, addStepsCalories, kcal) => {
    await db.settings.put({ ...DEFAULT_SETTINGS, addExerciseCalories, addStepsCalories });
    const { result } = renderHook(() => useDayTargets(DAY));
    await waitFor(() => expect(result.current).toEqual({ ...targetsForDate([goal], DAY), kcal }));
  });

  it('is what every page measures at: none takes the goal without the training', () => {
    const root = join(import.meta.dirname, '../src/features');
    const using = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx') && readFileSync(join(root, f), 'utf8').includes('targetsForDate'))
      // The gallery; the own food's editor shows micros only.
      .filter((f) => !f.startsWith('design') && !f.endsWith('CustomFoodPage.tsx'));
    expect(using).toEqual([]);
  });
});
