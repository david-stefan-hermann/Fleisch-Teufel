import { describe, expect, it } from 'vitest';
import { averageMicroTargets, goalForDate, microTarget, targetsForDate, uniformWeek } from '../src/goals.js';
import { microStatus, QUICK_TITLE_MAX, quickEntryTitle, summarizeDay } from '../src/diary.js';
import { dailyRows, dayBudget, periodStats } from '../src/reports.js';
import { isStraySteps, stepsEntryOf } from '../src/exercise.js';
import type { DiaryMeal, ExerciseEntry, FoodEntry, Goal } from '../src/schemas.js';

const goal = (validFrom: string, kcal: number, weekend?: number): Goal => ({
  id: `g:${validFrom}`,
  updatedAt: 1,
  deleted: false,
  validFrom,
  days: uniformWeek({ kcal, proteinG: 150, fatG: 70, carbsG: 200 }).map((d, i) =>
    i >= 5 && weekend ? { ...d, kcal: weekend } : d,
  ),
  micros: {},
});

const entry = (date: string, meal: number, kcal: number, extra: Record<string, number> = {}): FoodEntry => ({
  id: `${date}-${meal}-${kcal}`,
  updatedAt: 1,
  deleted: false,
  date,
  meal,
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
  nutrients: { ENERCC: kcal, ...extra },
  mealId: null,
  aiAnalysisId: null,
  groupId: null,
  groupName: null,
  photoId: null,
  photoIds: null,
  note: null,
  diaryMealId: null,
});

const exercise = (date: string, kcal: number): ExerciseEntry => ({
  id: `ex-${date}`,
  purgedAt: null,
  updatedAt: 1,
  deleted: false,
  date,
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

describe('goals', () => {
  const goals = [goal('2026-09-01', 2000), goal('2026-10-01', 1800, 2200)];

  it('picks the goal valid on a date (history)', () => {
    expect(goalForDate(goals, '2026-09-15')!.id).toBe('g:2026-09-01');
    expect(goalForDate(goals, '2026-10-07')!.id).toBe('g:2026-10-01');
    expect(goalForDate(goals, '2026-01-01')!.id).toBe('g:2026-09-01');
    expect(goalForDate([{ ...goals[1]!, deleted: true }], '2026-10-07')).toBeUndefined();
  });

  it('resolves weekday-specific targets', () => {
    expect(targetsForDate(goals, '2026-10-07').kcal).toBe(1800); // Wednesday
    expect(targetsForDate(goals, '2026-10-10').kcal).toBe(2200); // Saturday
    expect(targetsForDate([], '2026-10-10').kcal).toBe(2000); // fallback
  });

  it('derives DGE micro targets from energy', () => {
    expect(microTarget('FIBT', 2000)).toBe(30);
    expect(microTarget('NACL', 2000)).toBe(6);
    expect(microTarget('SUGAR', 2000)).toBe(50); // 10 % of 2000 kcal / 4
    expect(microTarget('FASAT', 1800)).toBe(20); // 10 % of 1800 kcal / 9
    expect(microTarget('FIBT', 2000, 40)).toBe(40);
    expect(microStatus(25, { grams: 30, kind: 'min' })).toBe('low');
    expect(microStatus(7, { grams: 6, kind: 'max' })).toBe('high');
  });
});

describe('day summary & reports', () => {
  const goals = [goal('2026-10-01', 2000)];
  const entries = [
    entry('2026-10-07', 0, 500),
    entry('2026-10-07', 2, 700),
    entry('2026-10-08', 1, 900),
    { ...entry('2026-10-07', 1, 999), deleted: true },
  ];

  it('computes goal − food + exercise', () => {
    const s = summarizeDay({
      date: '2026-10-07',
      entries,
      exercises: [exercise('2026-10-07', 300)],
      goals,
      settings: { addExerciseCalories: true },
    });
    expect(s.food.ENERCC).toBe(1200);
    expect(s.budgetKcal).toBe(2300);
    expect(s.remainingKcal).toBe(1100);
    const off = summarizeDay({
      date: '2026-10-07',
      entries,
      exercises: [exercise('2026-10-07', 300)],
      goals,
      settings: { addExerciseCalories: false },
    });
    expect(off.remainingKcal).toBe(800);
  });

  it('credits steps apart from trainings', () => {
    const steps: ExerciseEntry = {
      ...exercise('2026-10-07', 250),
      id: 's:2026-10-07',
      typeKey: 'steps',
      name: 'Schritte',
      minutes: 76,
      steps: 8432,
      distanceM: 6100,
    };
    const day = (addStepsCalories: boolean | null, addExerciseCalories = true) =>
      summarizeDay({
        date: '2026-10-07',
        entries,
        exercises: [exercise('2026-10-07', 300), steps],
        goals,
        settings: { addExerciseCalories, addStepsCalories },
      });
    expect(day(null)).toMatchObject({
      exerciseKcal: 550,
      stepsKcal: 250,
      creditedKcal: 550,
      budgetKcal: 2550,
    });
    expect(day(false)).toMatchObject({ exerciseKcal: 550, creditedKcal: 300, budgetKcal: 2300 });
    expect(day(true, false)).toMatchObject({ creditedKcal: 250, budgetKcal: 2250 });

    const [row] = dailyRows({
      diaryMeals: [],
      from: '2026-10-07',
      to: '2026-10-07',
      entries,
      exercises: [exercise('2026-10-07', 300), steps],
      weights: [],
      goals,
    });
    // kcal with the steps, "Trainingszeit" without them.
    expect(row).toMatchObject({
      exerciseKcal: 550,
      stepsKcal: 250,
      exerciseMinutes: 30,
      steps: 8432,
      distanceM: 6100,
    });
    expect(dayBudget(row!, true, false)).toBe(2300);
    // Minutes, kcal and count of the trainings are the same records; the steps stand on their own.
    expect(periodStats([row!])).toMatchObject({
      trainings: 1,
      trainingMinutes: 30,
      trainingKcal: 300,
      stepsKcal: 250,
    });
  });

  it('counts steps once, only s:<date>', () => {
    const steps = (id: string, kcal: number): ExerciseEntry => ({
      ...exercise('2026-10-07', kcal),
      id,
      typeKey: 'steps',
      name: 'Schritte',
      minutes: 76,
      steps: 8432,
      distanceM: 6100,
    });
    // An older app copied yesterday's steps as a training under a fresh id (the server refuses it).
    const exercises = [steps('s:2026-10-07', 234), steps('0192-stray', 333), exercise('2026-10-07', 300)];
    expect(isStraySteps(exercises[1]!)).toBe(true);
    expect(isStraySteps(exercises[0]!)).toBe(false);
    expect(stepsEntryOf(exercises, '2026-10-07')?.id).toBe('s:2026-10-07');
    expect(stepsEntryOf([steps('0192-stray', 333)], '2026-10-07')).toBeUndefined();
    expect(
      summarizeDay({
        date: '2026-10-07',
        entries,
        exercises,
        goals,
        settings: { addExerciseCalories: true },
      }),
    ).toMatchObject({ exerciseKcal: 534, stepsKcal: 234 });
    const [row] = dailyRows({
      diaryMeals: [],
      from: '2026-10-07',
      to: '2026-10-07',
      entries,
      exercises,
      weights: [],
      goals,
    });
    expect(row).toMatchObject({ exerciseKcal: 534, stepsKcal: 234, exerciseMinutes: 30 });
  });

  it('aggregates periods over logged days only', () => {
    const rows = dailyRows({
      diaryMeals: [],
      from: '2026-10-06',
      to: '2026-10-08',
      entries,
      exercises: [exercise('2026-10-07', 300)],
      weights: [
        { id: 'w:2026-10-06', updatedAt: 1, deleted: false, date: '2026-10-06', kg: 80, purgedAt: null },
        { id: 'w:2026-10-08', updatedAt: 1, deleted: false, date: '2026-10-08', kg: 79.4, purgedAt: null },
      ],
      goals,
    });
    expect(rows).toHaveLength(3);
    expect(rows[0]!.logged).toBe(false);
    const st = periodStats(rows);
    expect(st.loggedDays).toBe(2);
    // The 8th has one meal only (a half day): the averages take the complete 7th.
    expect(st.completeDays).toBe(1);
    expect(st.basis).toBe('complete');
    expect(rows.map((r) => r.mealsLogged)).toEqual([0, 2, 1]);
    expect(st.avg.kcal).toBe(1200);
    expect(st.daysOnTarget).toBe(0);
    expect(st.avgVerdict).toBe('under');
    // Two weigh-ins are no trend.
    expect(st.weightTrendKg).toBeNull();
    expect(st.trainingMinutes).toBe(30);
    // Averages of all codes over the complete day, and the average daily targets.
    expect(st.avgNutrients).toEqual({ ENERCC: 1200 });
    expect(st.avgTargets).toEqual({ kcal: 2000, proteinG: 150, fatG: 70, carbsG: 200 });
  });

  it('counts trainings as the training card lists them: a package is one, steps are none', () => {
    const at = (id: string, over: Partial<ExerciseEntry> = {}): ExerciseEntry => ({
      ...exercise('2026-10-07', 100),
      id,
      ...over,
    });
    const rows = dailyRows({
      diaryMeals: [],
      from: '2026-10-07',
      to: '2026-10-08',
      entries: [],
      exercises: [
        at('a', { groupId: 'p1', templateId: 't1' }),
        at('b', { groupId: 'p1', templateId: 't1' }),
        // The same saved training a second time that day is a second package.
        at('c', { groupId: 'p2', templateId: 't1' }),
        at('d'),
        at('e'),
        at('gone', { deleted: true }),
        at('s:2026-10-07', { typeKey: 'steps', steps: 5000 }),
        at('f', { date: '2026-10-08' }),
      ],
      weights: [],
      goals,
    });
    expect(rows.map((r) => r.trainings)).toEqual([4, 1]);
    // Trainings of days without food count too.
    expect(periodStats(rows)).toMatchObject({
      trainings: 5,
      trainingMinutes: 180,
      trainingKcal: 600,
      stepsKcal: 100,
    });
  });

  it('counts diary meals, not indexes: two snacks are two meals', () => {
    const snack = (id: string, diaryMealId: string | null) => ({
      ...entry('2026-11-19', 3, 200),
      id,
      diaryMealId,
    });
    const rows = dailyRows({
      diaryMeals: [],
      from: '2026-11-18',
      to: '2026-11-19',
      entries: [
        // An old day: entries without a meal of their own form one meal per index.
        { ...entry('2026-11-18', 3, 100), id: 'o1' },
        { ...entry('2026-11-18', 3, 100), id: 'o2' },
        // Two meals named "Snacks" share index 3; two entries of one of them still count once.
        snack('a', 'meal-a'),
        snack('b', 'meal-b'),
        snack('c', 'meal-b'),
      ],
      exercises: [],
      weights: [],
      goals,
    });
    expect(rows.map((r) => r.mealsLogged)).toEqual([1, 2]);
    expect(periodStats(rows).completeDays).toBe(1);
  });

  it('counts the meals the diary shows: an entry without a meal joins the meal of its index', () => {
    const day = '2026-11-19';
    const meal = (id: string, date: string, slot: number): DiaryMeal => ({
      id,
      updatedAt: 1,
      deleted: false,
      date,
      name: 'Snacks',
      eatenAt: 0,
      slot,
      timeEdited: false,
      bolus: null,
    });
    const rows = dailyRows({
      from: day,
      to: day,
      entries: [
        { ...entry(day, 3, 100), id: 'own', diaryMealId: 'snack' },
        // Logged by an older app into the same index: the diary shows it in "snack".
        { ...entry(day, 3, 200), id: 'older', loggedAt: 2 },
        // Moved here from another day by an older app, still naming that day's meal.
        { ...entry(day, 3, 300), id: 'moved', diaryMealId: 'yesterday', loggedAt: 3 },
      ],
      diaryMeals: [meal('snack', day, 3), meal('yesterday', '2026-11-18', 3)],
      exercises: [],
      weights: [],
      goals,
    });
    expect(rows[0]!.mealsLogged).toBe(1);
  });

  it('averages every nutrient code and the weekday targets of logged days', () => {
    const rows = dailyRows({
      diaryMeals: [],
      from: '2026-10-09',
      to: '2026-10-11',
      entries: [
        entry('2026-10-09', 0, 1000, { PROT625: 60, FIBT: 20, VITC: 50 }),
        entry('2026-10-10', 0, 3000, { PROT625: 140, FIBT: 30 }),
      ],
      exercises: [],
      weights: [],
      // Weekend (Saturday 10th) has more kcal, the unlogged Sunday does not count.
      goals: [goal('2026-10-01', 2000, 2600)],
    });
    const st = periodStats(rows);
    expect(st.avgNutrients).toEqual({ ENERCC: 2000, PROT625: 100, FIBT: 25, VITC: 25 });
    expect(st.avgTargets.kcal).toBe(2300);
    expect(st.avgTargets.proteinG).toBe(150);
  });

  it('has empty averages without logged days', () => {
    const st = periodStats(
      dailyRows({
        diaryMeals: [],
        from: '2026-10-09',
        to: '2026-10-10',
        entries: [],
        exercises: [],
        weights: [],
        goals: [],
      }),
    );
    expect(st.avgNutrients).toEqual({});
    expect(st.avgTargets).toEqual({ kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 });
  });
});

describe('quick entry title', () => {
  it('is "Schnelleingabe" without a text', () => {
    expect(quickEntryTitle('')).toBe('Schnelleingabe');
    expect(quickEntryTitle('  \n ')).toBe('Schnelleingabe');
    expect(quickEntryTitle(null)).toBe('Schnelleingabe');
  });

  it('is the text itself while it is short, its first line only', () => {
    expect(quickEntryTitle('  Döner mit allem ')).toBe('Döner mit allem');
    expect(quickEntryTitle('\nKantine:  Schnitzel\nmit Pommes und Salat')).toBe('Kantine: Schnitzel');
    const exact = 'x'.repeat(QUICK_TITLE_MAX);
    expect(quickEntryTitle(exact)).toBe(exact);
  });

  it('cuts a long text at a word boundary with an ellipsis', () => {
    const text =
      'Beim Italiener gegessen. Pizza Salami, dazu ein kleiner gemischter Salat. Danach noch ein Espresso.';
    const title = quickEntryTitle(text);
    expect(title).toBe('Beim Italiener gegessen. Pizza Salami, dazu ein kleiner…');
    expect(title.length).toBeLessThanOrEqual(QUICK_TITLE_MAX);
    // A word that ends exactly at the limit stays whole.
    const fits = `${'a'.repeat(29)} ${'b'.repeat(29)} und mehr`;
    expect(quickEntryTitle(fits)).toBe(`${'a'.repeat(29)} ${'b'.repeat(29)}…`);
    // One endless word is cut where it is.
    expect(quickEntryTitle('y'.repeat(200))).toBe(`${'y'.repeat(QUICK_TITLE_MAX - 1)}…`);
  });

  it('never cuts an emoji in half', () => {
    // The emoji (two UTF-16 units) sits exactly on the cut: it stays whole, no lone surrogate.
    const text = `${'y'.repeat(QUICK_TITLE_MAX - 2)}🍕🍕🍕 und mehr`;
    const title = quickEntryTitle(text);
    expect(title).toBe(`${'y'.repeat(QUICK_TITLE_MAX - 2)}🍕…`);
    expect(() => encodeURIComponent(title)).not.toThrow(); // throws on a lone surrogate
    expect(Array.from(title)).toHaveLength(QUICK_TITLE_MAX);
    // A family emoji of several code points is kept whole or left out.
    const family = '👨‍👩‍👧';
    const long = `${'y'.repeat(QUICK_TITLE_MAX - 3)}${family} und mehr`;
    expect(quickEntryTitle(long)).toBe(`${'y'.repeat(QUICK_TITLE_MAX - 3)}…`);
    // Short texts with emoji count their characters, not UTF-16 units.
    const pizzas = '🍕'.repeat(QUICK_TITLE_MAX);
    expect(quickEntryTitle(pizzas)).toBe(pizzas);
  });
});

describe('micronutrient targets of an average day', () => {
  it('averages the targets of the days, not the last one', () => {
    const goals = [goal('2026-10-01', 2000), { ...goal('2026-10-04', 3000), micros: { FIBT: 40 } }];
    const m = averageMicroTargets(goals, ['2026-10-02', '2026-10-03', '2026-10-04']);
    // Fibre: twice the default 30 g, once an own 40 g.
    expect(m.FIBT).toEqual({ grams: 33.33, kind: 'min', custom: true });
    // Sugar follows the kcal target: 10 % of 2000, 2000 and 3000 kcal.
    const sugar = (kcal: number) => microTarget('SUGAR', kcal);
    expect(m.SUGAR.grams).toBeCloseTo((2 * sugar(2000) + sugar(3000)) / 3, 1);
    expect(m.SUGAR.custom).toBe(false);
  });
});
