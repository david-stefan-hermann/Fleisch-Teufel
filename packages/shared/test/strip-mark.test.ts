import { describe, expect, it } from 'vitest';
import { addDays } from '../src/dates.js';
import { uniformWeek } from '../src/goals.js';
import { daySums, stripMarkOf, summarizeDay } from '../src/diary.js';
import { kcalVerdict, overLevel } from '../src/dayVerdict.js';
import { weekSummary } from '../src/expenditure.js';
import {
  dailyKcal,
  dailyRows,
  dayRowVerdict,
  isCompleteDay,
  isCountedDay,
  periodStats,
  weeklyKcal,
} from '../src/reports.js';
import { isLosing, type GoalKind } from '../src/tdee.js';
import type { DayNote, DiaryMeal, ExerciseEntry, FoodEntry, Goal } from '../src/schemas.js';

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

const both = {
  addExerciseCalories: true,
  addStepsCalories: true,
  goalKind: 'maintain' as GoalKind,
  weeklyRateKg: 0,
};
const losing = { ...both, goalKind: 'lose' as GoalKind, weeklyRateKg: -0.4 };
const TODAY = '2026-10-20';
const note = (date: string): DayNote => ({
  id: `n:${date}`,
  updatedAt: 1,
  deleted: false,
  date,
  note: '',
  completedAt: 1,
});

/** The mark of `DATE` as the strip and the calendar build it. */
function markOf(
  entries: FoodEntry[],
  exercises: ExerciseEntry[] = [],
  { settings = both, goals = [goal], notes = [] as DayNote[], today = TODAY } = {},
) {
  const sums = daySums(entries, exercises, [], notes).get(DATE)!;
  return stripMarkOf(DATE, sums, goals, settings, today);
}
/** `kcal` in two meals: a complete day. */
const meals = (kcal: number) => [
  { ...food(500), id: 'm0' },
  { ...food(kcal - 500), id: 'm1', meal: 2 },
];

describe('kcal verdict', () => {
  const at = (eatenKcal: number, complete = true, budgetKcal = 2000, hasGoal = true, losing = false) =>
    kcalVerdict({ eatenKcal, budgetKcal, complete, hasGoal, losing });

  // Share of a budget of 2000: verdict of a complete day, of an incomplete one, step of red.
  it.each([
    [50, 1000, 'under', null, null],
    [94.9, 1898, 'under', null, null],
    [95, 1900, 'ok', null, null],
    [100, 2000, 'ok', null, null],
    [105, 2100, 'ok', null, null],
    [105.1, 2102, 'over', 'over', 1],
    [110, 2200, 'over', 'over', 1],
    [110.1, 2202, 'over', 'over', 2],
    [125, 2500, 'over', 'over', 2],
    [125.1, 2502, 'over', 'over', 3],
  ] as const)('%s %% of the budget', (_percent, eaten, complete, incomplete, level) => {
    expect(at(eaten)).toBe(complete);
    expect(at(eaten, false)).toBe(incomplete);
    if (level) expect(overLevel(eaten, 2000)).toBe(level);
  });

  // Losing weight: from 75 % on, the upper end is the same.
  it.each([
    [50, 1000, 'under', null],
    [74.9, 1498, 'under', null],
    [75, 1500, 'ok', null],
    [94.9, 1898, 'ok', null],
    [105, 2100, 'ok', null],
    [105.1, 2102, 'over', 'over'],
  ] as const)('losing weight, %s %% of the budget', (_percent, eaten, complete, incomplete) => {
    expect(at(eaten, true, 2000, true, true)).toBe(complete);
    expect(at(eaten, false, 2000, true, true)).toBe(incomplete);
  });

  it('keeps both ends for budgets whose share is no exact floating point number', () => {
    for (let budget = 1200; budget <= 4000; budget += 20) {
      expect(at((budget / 20) * 21, true, budget)).toBe('ok');
      expect(at((budget / 20) * 21 + 1, true, budget)).toBe('over');
      expect(at((budget / 20) * 19, true, budget)).toBe('ok');
      expect(at((budget / 20) * 19 - 1, true, budget)).toBe('under');
      expect(at((budget / 20) * 15, true, budget, true, true)).toBe('ok');
      expect(at((budget / 20) * 15 - 1, true, budget, true, true)).toBe('under');
    }
  });

  it('compares the whole kcal on the screen', () => {
    expect(at(2100.4)).toBe('ok');
    expect(at(2100.5)).toBe('over');
    expect(at(1899.5)).toBe('ok');
  });

  it('gives none without a goal or a budget', () => {
    expect(at(5000, true, 2000, false)).toBeNull();
    expect(at(5000, true, 0)).toBeNull();
    expect(at(1000, true, 2000, false, true)).toBeNull();
  });
});

describe('strip mark', () => {
  it('needs a food entry and a goal', () => {
    expect(markOf([], [training(300)])).toMatchObject({ food: false, training: true, verdict: null });
    expect(markOf(meals(2500), [], { goals: [] })).toMatchObject({ food: true, verdict: null, level: null });
  });

  it('counts credited training and only credited steps, the same for a goal to gain', () => {
    expect(markOf(meals(2300), [training(300)]).verdict).toBe('ok');
    expect(markOf(meals(2000), [training(300)]).verdict).toBe('under');
    expect(markOf(meals(2300), [steps(300)]).verdict).toBe('ok');
    expect(
      markOf(meals(2300), [steps(300)], { settings: { ...both, addStepsCalories: false } }).verdict,
    ).toBe('over');
    // Gaining is a higher kcal target and nothing else: short of it is under, never good.
    const gain = { ...goal, days: uniformWeek({ kcal: 3200, proteinG: 170, fatG: 90, carbsG: 420 }) };
    expect(markOf(meals(3000), [], { goals: [gain] }).verdict).toBe('under');
    expect(markOf(meals(3300), [], { goals: [gain] }).verdict).toBe('ok');
    expect(markOf(meals(3400), [], { goals: [gain] }).verdict).toBe('over');
  });

  it('losing weight: from 75 % of the budget on is in the target, on a past day whatever the goal was then', () => {
    const at = (kcal: number, goalKind: GoalKind | null, weeklyRateKg = 0) =>
      markOf(meals(kcal), [], { settings: { ...both, goalKind, weeklyRateKg } as typeof both }).verdict;
    for (const kind of ['maintain', 'gain_beginner', 'gain_advanced'] as const)
      expect([at(1600, kind), at(1898, kind), at(1900, kind)]).toEqual(['under', 'under', 'ok']);
    expect([at(1498, 'lose'), at(1500, 'lose'), at(2100, 'lose'), at(2102, 'lose')]).toEqual([
      'under',
      'ok',
      'ok',
      'over',
    ]);
    // Settings from before the goals: the sign of the rate.
    expect([at(1600, null, -0.5), at(1600, null, 0)]).toEqual(['ok', 'under']);
    // Half a day and the running one stay without a verdict.
    expect(markOf([food(1800)], [], { settings: losing }).verdict).toBeNull();
    expect(markOf(meals(1800), [], { settings: losing, today: DATE }).verdict).toBeNull();
  });

  it('an incomplete day has no verdict until it is over; closing it judges it', () => {
    expect(markOf([food(1000)]).verdict).toBeNull();
    expect(markOf([food(2000)]).verdict).toBeNull();
    expect(markOf([food(2101)]).verdict).toBe('over');
    expect(markOf([food(1000)], [], { notes: [note(DATE)] }).verdict).toBe('under');
  });

  it('the running day stays without one until it is closed, unless it is over', () => {
    const today = { today: DATE };
    expect(markOf(meals(1000), [], today).verdict).toBeNull();
    expect(markOf(meals(2000), [], today).verdict).toBeNull();
    expect(markOf(meals(2101), [], today)).toMatchObject({ verdict: 'over', level: 1 });
    expect(markOf(meals(2000), [], { ...today, notes: [note(DATE)] }).verdict).toBe('ok');
  });

  it('training kcal without steps, level only when over', () => {
    expect(markOf(meals(2450), [training(300), steps(200)])).toEqual({
      food: true,
      training: true,
      verdict: 'ok',
      level: null,
      eatenKcal: 2450,
      budgetKcal: 2500,
      trainingKcal: 300,
    });
    expect(markOf(meals(2600))).toMatchObject({ verdict: 'over', level: 3 });
  });

  it('training not credited keeps its kcal and does not raise the budget', () => {
    expect(
      markOf(meals(2110), [training(300)], { settings: { ...both, addExerciseCalories: false } }),
    ).toMatchObject({ verdict: 'over', level: 1, budgetKcal: 2000, trainingKcal: 300 });
  });
});

describe('one verdict everywhere', () => {
  it('strip, calendar, calorie card, reports and history agree on every day', () => {
    const verdicts = new Set<string>();
    for (const settings of [both, { ...both, addStepsCalories: false }, losing])
      for (const goals of [[goal], []])
        for (const percent of [40, 74.9, 75, 94.9, 95, 97.3, 100, 104.99, 105, 105.1, 110, 125, 140])
          for (const mealCount of [1, 2])
            for (const closed of [false, true])
              for (const today of [DATE, TODAY]) {
                const exercises = [training(280.4), steps(210.5)];
                const credited = 280 + (settings.addStepsCalories ? 211 : 0);
                // Halves of a kcal too: a rounding in another order would show.
                const kcal = ((2000 + credited) * percent) / 100;
                const entries = mealCount === 1 ? [food(kcal)] : meals(kcal);
                const notes = closed ? [note(DATE)] : [];
                const mark = markOf(entries, exercises, { settings, goals, notes, today });
                const summary = summarizeDay({ date: DATE, entries, exercises, goals, settings });
                const rows = dailyRows({
                  from: DATE,
                  to: DATE,
                  entries,
                  diaryMeals: [],
                  exercises,
                  weights: [],
                  goals,
                  notes,
                });
                const opts = {
                  creditExercise: settings.addExerciseCalories,
                  creditSteps: settings.addStepsCalories,
                  losing: isLosing(settings),
                  today,
                };
                const stats = periodStats(rows, opts);
                const history = dailyKcal(rows, opts)[0]!;
                // The block of seven days that ends with this one.
                const [week] = weeklyKcal(
                  dailyRows({
                    from: addDays(DATE, -6),
                    to: DATE,
                    entries,
                    diaryMeals: [],
                    exercises,
                    weights: [],
                    goals,
                    notes,
                  }),
                  opts,
                );
                expect(history.verdict).toBe(mark.verdict);
                expect(dayRowVerdict(rows[0]!, opts)).toBe(mark.verdict);
                // Losing, a grey day counts nowhere: alone in its week it leaves an average without a verdict.
                const grey = opts.losing && mark.verdict === 'under';
                expect(isCountedDay(rows[0]!, opts)).toBe(isCompleteDay(rows[0]!, opts) && !grey);
                expect([stats.completeDays, week!.complete, history.complete]).toEqual(
                  isCountedDay(rows[0]!, opts) ? [1, 1, true] : [0, 0, false],
                );
                expect(week!.verdict).toBe(grey ? null : mark.verdict);
                expect(stats.avgVerdict).toBe(grey ? null : mark.verdict);
                expect(stats.daysOnTarget).toBe(mark.verdict === 'ok' ? 1 : 0);
                expect(summary.over).toBe(mark.verdict === 'over');
                // And they stand on the same numbers, as does the week card.
                const card = weekSummary(rows, [], opts);
                expect([history.budget, week!.budget, stats.avgBudgetKcal, card.avgBudgetKcal]).toEqual(
                  Array(4).fill(mark.budgetKcal),
                );
                expect([history.kcal, week!.avgKcal, stats.avg.kcal, card.avgKcal]).toEqual(
                  Array(4).fill(mark.eatenKcal),
                );
                expect(summary.budgetKcal).toBe(mark.budgetKcal);
                verdicts.add(String(mark.verdict));
              }
    expect([...verdicts].sort()).toEqual(['null', 'ok', 'over', 'under']);
  });

  it('week card, reports and history have the same averages of a week', () => {
    const dates = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08'];
    const entries = dates.flatMap((date, i) =>
      [700.4, 900.5 + i * 210].map((kcal, k) => ({ ...food(kcal), id: `${date}-${k}`, date, meal: k })),
    );
    // Half a day: in no average.
    entries.push({ ...food(300), id: 'half', date: '2026-10-09' });
    const exercises = [{ ...training(280.4), date: dates[1]! }, steps(210.5)];
    const rows = dailyRows({
      from: '2026-10-05',
      to: '2026-10-11',
      entries,
      diaryMeals: [],
      exercises,
      weights: [],
      goals: [goal],
    });
    const stats = periodStats(rows);
    const [week] = weeklyKcal(rows);
    const card = weekSummary(rows, []);
    expect(stats.completeDays).toBe(4);
    expect([week!.avgKcal, card.avgKcal]).toEqual([stats.avg.kcal, stats.avg.kcal]);
    expect([week!.budget, card.avgBudgetKcal]).toEqual([stats.avgBudgetKcal, stats.avgBudgetKcal]);
    expect(week!.verdict).toBe(stats.avgVerdict);
    // The average of a week has the same lower end while losing.
    expect([stats.avgVerdict, stats.daysOnTarget]).toEqual(['under', 0]);
    const lose = periodStats(rows, { losing: true });
    expect([lose.avgVerdict, lose.daysOnTarget]).toEqual(['ok', 3]);
    expect(weeklyKcal(rows, { losing: true })[0]!.verdict).toBe('ok');
  });

  it('losing weight, a grey day is in no average, closed or not; other goals count it', () => {
    const kcal = [1500, 1498, 1498, 2000];
    const entries = kcal.flatMap((k, i) =>
      [500, k - 500].map((part, n) => ({
        ...food(part),
        id: `${i}-${n}`,
        date: addDays('2026-10-05', i),
        meal: n,
      })),
    );
    const rows = dailyRows({
      from: '2026-10-05',
      to: '2026-10-11',
      entries,
      diaryMeals: [],
      exercises: [],
      weights: [],
      goals: [goal],
      notes: [note('2026-10-07')],
    });
    const lose = { losing: true };
    expect(periodStats(rows, lose)).toMatchObject({ loggedDays: 4, completeDays: 2, avg: { kcal: 1750 } });
    expect(weeklyKcal(rows, lose)[0]).toMatchObject({ complete: 2, avgKcal: 1750 });
    expect(weekSummary(rows, [], lose)).toMatchObject({ loggedDays: 4, completeDays: 2, avgKcal: 1750 });
    expect(dailyKcal(rows, lose).map((d) => d.verdict)).toEqual(['ok', 'under', 'under', 'ok']);
    expect(periodStats(rows)).toMatchObject({ completeDays: 4, avg: { kcal: 1624 } });
    // No day left that counts: the average of the logged ones, like with half days only.
    expect(periodStats(rows.slice(1, 3), lose)).toMatchObject({
      completeDays: 0,
      basis: 'logged',
      avg: { kcal: 1498 },
      avgVerdict: null,
    });
    expect(
      weeklyKcal(
        rows.map((r) => ({ ...r, logged: false })),
        lose,
      )[0]!.avgKcal,
    ).toBeNull();
  });
});

describe('sums of many days', () => {
  it('knows only days with a live record; steps alone are no training, a closed day is no record', () => {
    const sums = daySums(
      [{ ...food(100), deleted: true }],
      [steps(200)],
      [],
      [note(DATE), note('2026-10-09')],
    );
    expect([...sums.keys()]).toEqual([DATE]);
    expect(sums.get(DATE)).toMatchObject({ entryCount: 0, training: false, stepsKcal: 200, mealsLogged: 0 });
  });

  it('counts the meals the diary shows, also two of one name', () => {
    const snack = (id: string): DiaryMeal => ({
      id,
      updatedAt: 1,
      deleted: false,
      date: DATE,
      slot: 3,
      name: 'Snacks',
      eatenAt: 1,
      timeEdited: false,
      bolus: null,
    });
    const entries = ['a', 'b'].map((id) => ({ ...food(1000), id: `e${id}`, meal: 3, diaryMealId: id }));
    const sums = daySums(entries, [], [snack('a'), snack('b')], []);
    expect(sums.get(DATE)).toMatchObject({ entryCount: 2, mealsLogged: 2 });
  });
});
