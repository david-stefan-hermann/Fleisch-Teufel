import { describe, expect, it } from 'vitest';
import { addDays, dateRange } from '../src/dates.js';
import { measuredExpenditure, targetFromExpenditure, weekSummary } from '../src/expenditure.js';
import { N } from '../src/nutrients.js';
import { dailyRows, isCompleteDay, periodStats, type DailyRow } from '../src/reports.js';
import type { ExerciseEntry, FoodEntry, Goal, WeightEntry } from '../src/schemas.js';
import { buildWeightModel, modelDays } from '../src/weightModel.js';

const row = (date: string, kcal: number | null, over: Partial<DailyRow> = {}): DailyRow => ({
  date,
  logged: kcal !== null,
  mealsLogged: kcal === null ? 0 : 3,
  completed: false,
  nutrients: kcal === null ? {} : { [N.kcal]: kcal, [N.protein]: 100 },
  targetKcal: 2000,
  targetProteinG: 120,
  targetFatG: 70,
  targetCarbsG: 200,
  exerciseKcal: 0,
  stepsKcal: 0,
  exerciseMinutes: 0,
  trainings: 0,
  hasGoal: true,
  steps: null,
  distanceM: null,
  weightKg: null,
  ...over,
});

/** The measured expenditure of daily rows on their last day, as the app asks for it. */
function measured(
  rows: DailyRow[],
  weights: { date: string; kg: number }[],
  credit = { exercise: true, steps: true },
) {
  const [from, date] = [rows[0]!.date, rows.at(-1)!.date];
  const days = modelDays({ rows, weights, from, to: date, credit, losing: false });
  const model = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2500 });
  return measuredExpenditure({ date, days, model, weights }).estimate!;
}

describe('complete days', () => {
  it('counts a day as complete with two meals or when it was closed', () => {
    expect(isCompleteDay(row('2026-10-01', 1800, { mealsLogged: 1 }))).toBe(false);
    expect(isCompleteDay(row('2026-10-01', 1800, { mealsLogged: 2 }))).toBe(true);
    expect(isCompleteDay(row('2026-10-01', 500, { mealsLogged: 1, completed: true }))).toBe(true);
    expect(isCompleteDay(row('2026-10-01', null, { completed: true }))).toBe(false);
  });

  it('averages over complete days only, falling back to logged days', () => {
    const rows = [
      row('2026-10-20', 2000),
      row('2026-10-21', 2200),
      row('2026-10-22', 400, { mealsLogged: 1 }), // half a day: not in the average
      row('2026-10-23', null),
    ];
    const st = periodStats(rows);
    expect(st).toMatchObject({ loggedDays: 3, completeDays: 2, basis: 'complete' });
    expect(st.avg.kcal).toBe(2100);
    // 2000 of 2000 is in the target, 2200 is over it.
    expect(st.daysOnTarget).toBe(1);
    expect(st.basisDates).toEqual(['2026-10-20', '2026-10-21']);
    const half = periodStats([row('2026-10-22', 400, { mealsLogged: 1 })]);
    expect(half).toMatchObject({ loggedDays: 1, completeDays: 0, basis: 'logged' });
    expect(half.avg.kcal).toBe(400);
  });
});

describe('target from an expenditure', () => {
  it('turns an expenditure into a target with the weekly rate, the deficit cap and the minimum', () => {
    expect(targetFromExpenditure(2550, -0.5, { sex: 'male' })).toBe(2000);
    expect(targetFromExpenditure(2550, 0, { sex: null })).toBe(2550);
    expect(targetFromExpenditure(2550, -1, { sex: 'male' })).toBe(1910);
    expect(targetFromExpenditure(1600, -1, { sex: 'female' })).toBe(1200);
    expect(targetFromExpenditure(1600, -1, { sex: null })).toBe(1350);
  });
});

describe('week summary', () => {
  it('sums up a Monday-to-Sunday week', () => {
    const week = dateRange('2026-10-12', '2026-10-18');
    const rows = week.map((d, i) =>
      i === 6
        ? row(d, null)
        : i === 5
          ? row(d, 700, { mealsLogged: 1 })
          : row(d, 1900 + i * 20, { exerciseKcal: 100 }),
    );
    const before = dateRange('2026-09-21', '2026-10-11').map((date) => ({ date, kg: 80 }));
    const s = weekSummary(rows, [
      ...before,
      { date: '2026-10-12', kg: 80 },
      { date: '2026-10-19', kg: 79 }, // next week: not counted
      { date: '2026-10-16', kg: 79 },
    ]);
    expect(s).toMatchObject({
      from: '2026-10-12',
      to: '2026-10-18',
      completeDays: 5,
      loggedDays: 6,
      weighIns: 2,
    });
    expect(s.avgKcal).toBe(1940);
    expect(s.avgBudgetKcal).toBe(2100);
    expect(weekSummary(rows, [], { creditExercise: false }).avgBudgetKcal).toBe(2000);
    expect(s.avgProteinG).toBe(100);
    // The trend follows a single weigh-in after four days by a third.
    expect(s.weightDeltaKg).toBe(-0.34);
    expect(weekSummary(rows, [{ date: '2026-10-12', kg: 80 }]).weightDeltaKg).toBeNull();
    expect(
      weekSummary(
        week.map((d) => row(d, null)),
        [],
      ).avgKcal,
    ).toBeNull();
  });
});

// The worked cases of the inventory of November 2026 (Z1 to Z3; the plan 2026-11-bestandsaufnahme.md, removed
// from docs/plans in the December 2026 cleanup, see git history), on real daily rows.
describe('numbers from the inventory of November 2026', () => {
  let n = 0;
  const food = (date: string, meal: number, kcal: number) =>
    ({
      id: `f${n++}`,
      updatedAt: 1,
      deleted: false,
      date,
      meal,
      loggedAt: n,
      nutrients: { [N.kcal]: kcal },
    }) as unknown as FoodEntry;
  const training = (date: string, kcal: number) =>
    ({
      id: `x${n++}`,
      updatedAt: 1,
      deleted: false,
      date,
      typeKey: 'running',
      minutes: 45,
      kcal,
    }) as unknown as ExerciseEntry;
  const weight = (date: string, kg: number) =>
    ({ id: `w:${date}`, updatedAt: 1, deleted: false, date, kg }) as WeightEntry;
  const goal = {
    id: 'g:2026-01-01',
    validFrom: '2026-01-01',
    deleted: false,
    updatedAt: 1,
    days: Array.from({ length: 7 }, () => ({ kcal: 2000, proteinG: 150, fatG: 60, carbsG: 200 })),
  } as unknown as Goal;

  it('Z1: training that is not credited stays in the expenditure', () => {
    // 60 days at 2 800 kcal with 400 kcal training each, weight flat.
    const to = '2026-11-10';
    const span = dateRange(addDays(to, -60), to);
    const rows = dailyRows({
      diaryMeals: [],
      from: span[0]!,
      to,
      entries: span.flatMap((d) => [food(d, 0, 1300), food(d, 2, 1500)]),
      exercises: span.map((d) => training(d, 400)),
      weights: [],
      goals: [goal],
    });
    const weights = span.filter((_, i) => i % 3 === 0).map((d) => ({ date: d, kg: 80 }));
    const plain = measured(rows, weights, { exercise: false, steps: false });
    expect(Math.abs(plain.kcal - 2800)).toBeLessThanOrEqual(40);
    expect(plain.exerciseAvg).toBe(0);
    // Credited, the training goes onto the budget and comes off the base.
    const credited = measured(rows, weights);
    expect(Math.abs(credited.kcal - 2400)).toBeLessThanOrEqual(40);
    expect(credited).toMatchObject({ intakeAvg: 2800, exerciseAvg: 400 });
  });

  it('Z2: the running day counts only once it is closed', () => {
    // 20 days at 2 500 kcal, today breakfast and lunch with 1 200 kcal at 12:30.
    const today = '2026-11-10';
    const span = dateRange(addDays(today, -20), today);
    const entries = span.flatMap((d) =>
      d === today ? [food(d, 0, 500), food(d, 1, 700)] : [food(d, 0, 1000), food(d, 2, 1500)],
    );
    const rows = dailyRows({
      diaryMeals: [],
      from: span[0]!,
      to: today,
      entries,
      exercises: [],
      weights: [],
      goals: [goal],
    });
    const week = periodStats(rows.slice(-7), { today });
    expect(week.avg.kcal).toBe(2500);
    expect(week.completeDays).toBe(6);
    expect(week.loggedDays).toBe(7);
    expect(isCompleteDay(rows.at(-1)!, { today })).toBe(false);
    expect(isCompleteDay(rows.at(-1)!)).toBe(true);
    expect(isCompleteDay({ ...rows.at(-1)!, completed: true }, { today })).toBe(true);
    const weights = span.filter((_, i) => i % 3 === 0).map((d) => ({ date: d, kg: 80 }));
    // The half day does not go into the measured expenditure either.
    expect(
      modelDays({ rows, weights, from: span[0]!, to: today, credit: {} as never, losing: false }).at(-1)!
        .kcal,
    ).toBeNull();
  });

  it('Z3: week card and report show the same budget and trend', () => {
    const from = '2026-11-02';
    const to = '2026-11-08';
    const weights = [
      ...dateRange('2026-10-12', '2026-11-01').map((d) => weight(d, 81)),
      weight('2026-11-02', 81),
      weight('2026-11-03', 80),
      weight('2026-11-07', 80.6),
      weight('2026-11-08', 80.5),
    ];
    const rows = dailyRows({
      diaryMeals: [],
      from,
      to,
      entries: dateRange(from, to).flatMap((d) => [food(d, 0, 1000), food(d, 2, 1200)]),
      exercises: [training('2026-11-03', 500), training('2026-11-05', 500)],
      weights,
      goals: [goal],
    });
    const card = weekSummary(rows, weights);
    const report = periodStats(rows, { weights });
    expect(card.avgBudgetKcal).toBe(2143);
    expect(report.avgBudgetKcal).toBe(2143);
    expect(card.weightDeltaKg).toBe(-0.23);
    expect(report.weightTrendKg).toBe(-0.23);
    // Without credited training the budget is the target.
    expect(periodStats(rows, { creditExercise: false }).avgBudgetKcal).toBe(2000);
    expect(weekSummary(rows, weights, { creditExercise: false }).avgBudgetKcal).toBe(2000);
  });
});
