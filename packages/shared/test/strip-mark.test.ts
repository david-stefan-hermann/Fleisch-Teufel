import { describe, expect, it } from 'vitest';
import { uniformWeek } from '../src/goals.js';
import { daySums, dayVerdict, overLevel, stripMark, stripMarkOf, summarizeDay } from '../src/diary.js';
import type { ExerciseEntry, FoodEntry, Goal } from '../src/schemas.js';

const DATE = '2026-10-07';
const goal: Goal = {
  id: 'g',
  updatedAt: 1,
  deleted: false,
  validFrom: '2026-01-01',
  days: uniformWeek({ kcal: 2000, proteinG: 150, fatG: 70, carbsG: 200 }),
  micros: {},
};

const food = (kcal: number): FoodEntry => ({
  id: `f-${kcal}`,
  updatedAt: 1,
  deleted: false,
  date: DATE,
  meal: 0,
  loggedAt: 1,
  foodId: null,
  source: 'quick',
  name: 'x',
  brand: null,
  grams: null,
  portionLabel: null,
  portionGrams: null,
  quantity: 1,
  per100: null,
  nutrients: { ENERCC: kcal },
  mealId: null,
  aiAnalysisId: null,
  groupId: null,
  groupName: null,
  photoId: null,
  photoIds: null,
  note: null,
  diaryMealId: null,
});

const training = (kcal: number): ExerciseEntry => ({
  id: `ex-${kcal}`,
  purgedAt: null,
  updatedAt: 1,
  deleted: false,
  date: DATE,
  typeKey: 'running',
  name: 'Laufen',
  minutes: 30,
  intensity: 'moderate',
  met: 9.8,
  weightKg: 80,
  kcal,
  loggedAt: 1,
  note: null,
  templateId: null,
  groupId: null,
  groupName: null,
  photoIds: null,
  steps: null,
  distanceM: null,
});
const steps = (kcal: number): ExerciseEntry => ({
  ...training(kcal),
  id: `s:${DATE}`,
  typeKey: 'steps',
  name: 'Schritte',
  steps: 8000,
  distanceM: 6000,
});

const day = (
  entries: FoodEntry[],
  exercises: ExerciseEntry[] = [],
  settings = { addExerciseCalories: true, addStepsCalories: true },
  goals = [goal],
) => summarizeDay({ date: DATE, entries, exercises, goals, settings });

describe('day verdict', () => {
  it('needs a food entry and a goal', () => {
    expect(dayVerdict(day([]))).toBeNull();
    expect(dayVerdict(day([], [training(300)]))).toBeNull();
    expect(dayVerdict(day([food(2500)], [], undefined, []))).toBeNull();
  });

  it('is over from 1 kcal above the budget, exactly the budget is within', () => {
    expect(dayVerdict(day([food(2000)]))).toBe('ok');
    expect(dayVerdict(day([food(2001)]))).toBe('over');
  });

  it('counts credited training and only credited steps', () => {
    expect(dayVerdict(day([food(2200)], [training(300)]))).toBe('ok');
    expect(
      dayVerdict(day([food(2200)], [steps(300)], { addExerciseCalories: true, addStepsCalories: false })),
    ).toBe('over');
    expect(dayVerdict(day([food(2200)], [steps(300)]))).toBe('ok');
  });
});

describe('over level', () => {
  it('steps at 10 % and 25 % above the budget', () => {
    expect(overLevel(2001, 2000)).toBe(1);
    expect(overLevel(2200, 2000)).toBe(1);
    expect(overLevel(2201, 2000)).toBe(2);
    expect(overLevel(2500, 2000)).toBe(2);
    expect(overLevel(2501, 2000)).toBe(3);
    expect(overLevel(4000, 2000)).toBe(3);
  });
});

describe('strip mark', () => {
  it('training kcal without steps, level only when over', () => {
    const m = stripMark(day([food(2450)], [training(300), steps(200)]), true);
    expect(m).toMatchObject({
      food: true,
      training: true,
      verdict: 'ok',
      level: null,
      eatenKcal: 2450,
      budgetKcal: 2500,
      trainingKcal: 300,
    });
    expect(stripMark(day([food(2600)]), false)).toMatchObject({ verdict: 'over', level: 3 });
  });

  it('training not credited keeps its kcal and does not raise the budget', () => {
    const m = stripMark(
      day([food(2100)], [training(300)], { addExerciseCalories: false, addStepsCalories: true }),
      true,
    );
    expect(m).toMatchObject({ verdict: 'over', level: 1, budgetKcal: 2000, trainingKcal: 300 });
  });
});

describe('sums of many days', () => {
  const settingsOf = (exercise: boolean, step: boolean) => ({
    addExerciseCalories: exercise,
    addStepsCalories: step,
  });

  it('gives every day the mark summarizeDay gives', () => {
    const dates = ['2026-10-05', '2026-10-06', DATE, '2026-10-08'];
    // Fractions, so a rounding in another order would show.
    const entries = dates.flatMap((date, i) =>
      [333.33333, 812.44446, 900.5 + i * 90].map((kcal) => ({ ...food(kcal), id: `${date}-${kcal}`, date })),
    );
    const exercises = [
      { ...training(280.4), date: dates[0]! },
      { ...training(99.6), date: dates[2]! },
      steps(210.5),
    ];
    const deleted = [{ ...food(5000), deleted: true }];
    for (const settings of [settingsOf(true, true), settingsOf(false, true), settingsOf(true, false)])
      for (const goals of [[goal], []]) {
        const sums = daySums([...entries, ...deleted], exercises);
        for (const date of dates) {
          const summary = summarizeDay({ date, entries, exercises, goals, settings });
          const trained = exercises.some((e) => e.date === date && e.typeKey !== 'steps');
          expect(stripMarkOf(date, sums.get(date)!, goals, settings)).toEqual(stripMark(summary, trained));
        }
      }
  });

  it('knows only days with a live record; steps alone are no training', () => {
    const sums = daySums([{ ...food(100), deleted: true }], [steps(200)]);
    expect([...sums.keys()]).toEqual([DATE]);
    expect(sums.get(DATE)).toMatchObject({ entryCount: 0, training: false, stepsKcal: 200 });
  });
});
