import {
  addDays,
  dailyRows,
  dateRange,
  diffDays,
  eatenAtOf,
  isCountedDay,
  N,
  periodStats,
  type DailyRow,
  type FoodEntry,
} from '@ft/shared';
import { describe, expect, it } from 'vitest';
import type { WeightModels } from '@/lib/weightModelStore';
import { buildDeskData, daysOf, type DayMap, type DeskData } from '@/features/desktop/data/deskData';
import { changes, clockOf, overDays, trainingDays } from '@/features/desktop/shared/findings';
import { MEASURES, measureOf, meanOf, sourceOf, valuesIn } from '@/features/desktop/shared/measures';
import { mealNamesOf } from '@/features/desktop/shared/mealNames';
import {
  countedDays,
  isOff,
  nutrientDef,
  nutrientRows,
  roomOf,
  sourceText,
  stateOf,
} from '@/features/desktop/shared/nutrients';
import { barsPanel, coursePanels, kcalPanel } from '@/features/desktop/shared/panels';
import { account, food, goalFrom, settingsOf, weighIn, type Account } from './desk-records';

const TODAY = '2026-12-06';
const NOW = eatenAtOf(TODAY, 14, 20);
const NO_MODEL: WeightModels = { days: [], weights: [], phases: [], models: null };

const build = (a: Partial<Account>, today = TODAY, now = NOW, days?: DayMap): DeskData =>
  buildDeskData({
    today,
    now,
    settings: a.settings ?? settingsOf(),
    goals: a.goals ?? [],
    weights: a.weights ?? [],
    days:
      days ??
      daysOf({
        entries: a.entries ?? [],
        exercises: a.exercises ?? [],
        meals: a.meals ?? [],
        notes: a.notes ?? [],
      }),
    model: NO_MODEL,
    savedMeals: new Map(),
  });
/** Every number a page can ask for over the last 30 days, as plain values. */
const numbers = (d: DeskData) => {
  const from = addDays(d.today, -29);
  return {
    rows: d.rows,
    marks: [...d.dayMarks()].sort(([a], [b]) => a.localeCompare(b)),
    stats: d.statsIn(from, d.today),
    meals: d.rows.map((r) => d.mealsOf(r.date)),
    uses: d.foodUse(d.rowsIn(from, d.today)).map((u) => [u.foodId, u.count, u.grams, u.of(N.kcal), u.last]),
    weekly: d.weeklyMeans(from, d.today, (r) => d.nutrientOf(r, N.kcal)),
    trend: d.trend,
    panels: coursePanels(
      d,
      MEASURES.map((m) => m.key),
      { from, to: d.today, grain: 'day', compare: false },
    ).map((p) => p.series.map((s) => [...s.values])),
  };
};

const full = account('2026-06-01', TODAY);
const desk = build(full);

describe('the days', () => {
  it('are the rows of the reports, over the whole time', () => {
    const { entries, exercises, weights, goals, notes, meals } = full;
    const rows = dailyRows({
      from: '2026-06-01',
      to: TODAY,
      entries,
      exercises,
      weights,
      goals,
      notes,
      diaryMeals: meals,
    });
    expect(desk.rows).toEqual(rows);
    expect(desk.statsIn('2026-11-07', TODAY)).toEqual(
      periodStats(rows.slice(-30), { losing: true, today: TODAY, phases: [], weights }),
    );
  });

  it('counts a day as the app does: losing weight not one below 75 % of its budget', () => {
    const day = '2026-12-03';
    const two = (kcal: number) => [food(1, day, 0, kcal / 2), food(2, day, 1, kcal / 2)];
    const of = (kcal: number, goalKind: 'lose' | 'maintain') =>
      build({
        entries: two(kcal),
        goals: [goalFrom('2026-01-01', 2000)],
        settings: settingsOf({ goalKind }),
      });
    const state = (d: DeskData) => [d.isComplete(d.rowByDate.get(day)!), d.dayVerdictOf(day)];
    expect(state(of(1498, 'lose'))).toEqual([false, 'under']);
    expect(state(of(1500, 'lose'))).toEqual([true, 'ok']);
    expect(state(of(1498, 'maintain'))).toEqual([true, 'under']);
    expect(of(1498, 'lose').verdictOf(1600, 2000)).toBe('ok');
    expect(of(1498, 'maintain').verdictOf(1600, 2000)).toBe('under');
    expect(countedDays(of(1498, 'lose'), '2026-12-01', TODAY)).toHaveLength(0);
  });

  it('gives a period outside the data nothing and one across its start its part', () => {
    expect(desk.rowsIn('2020-01-01', '2020-02-01')).toEqual([]);
    expect(desk.rowsIn('2026-05-20', '2026-06-02').map((r) => r.date)).toEqual(['2026-06-01', '2026-06-02']);
    expect(desk.rowsIn(TODAY, addDays(TODAY, 9))).toHaveLength(1);
  });

  it('finds the entries of a meal with and without a record', () => {
    for (const date of dateRange('2026-11-01', '2026-11-12')) {
      const meals = desk.mealsOf(date);
      expect(meals.flatMap((m) => m.entries)).toHaveLength(desk.entriesOf(date).length);
      for (const m of meals) expect(desk.entriesOfMeal(m.id)).toBe(m.entries);
    }
    expect(desk.entriesOfMeal('nothing')).toEqual([]);
  });

  it('adds up what was eaten to the sum of the days', () => {
    const [from, to] = ['2026-11-01', '2026-11-30'];
    const all = desk.rowsIn(from, to).reduce((s, r) => s + desk.nutrientOf(r, N.kcal), 0);
    expect(desk.foodUse(desk.rowsIn(from, to)).reduce((s, u) => s + u.of(N.kcal), 0)).toBeCloseTo(all, 3);
  });
});

describe('a change', () => {
  const change = (entries: FoodEntry[], date: string) => {
    const days = daysOf({ ...full, notes: full.notes });
    const before = build(full, TODAY, NOW, days);
    numbers(before);
    const fresh = daysOf({ ...full, entries });
    const after = build({ ...full, entries }, TODAY, NOW, new Map(days).set(date, fresh.get(date)!));
    return { before, after, fresh: build({ ...structuredClone(full), entries: structuredClone(entries) }) };
  };

  it('of one entry gives what a fresh calculation gives, and the other days stay the same objects', () => {
    const date = '2026-12-01';
    const { before, after, fresh } = change(
      [...full.entries, food(777_777, date, 1, 900)].map((e) =>
        e.date === date ? { ...e, updatedAt: 2 } : e,
      ),
      date,
    );
    expect(numbers(after)).toEqual(numbers(fresh));
    expect(numbers(after)).not.toEqual(numbers(before));
    const other = after.rows.filter((r) => r !== before.rowByDate.get(r.date));
    expect(other.map((r) => r.date)).toEqual([date]);
    expect(after.mealsOf('2026-11-30')).toBe(before.mealsOf('2026-11-30'));
  });

  it('of goals, settings, weights or the day leaves nothing old behind', () => {
    const days = daysOf(full);
    numbers(build(full, TODAY, NOW, days));
    const next: Partial<Account>[] = [
      { ...full, goals: [goalFrom('2026-01-01', 1900)] },
      {
        ...full,
        settings: settingsOf({
          goalKind: 'maintain',
          addExerciseCalories: false,
          mealNames: ['A', 'B', 'C', 'D'],
        }),
      },
      { ...full, weights: [...full.weights.slice(0, -1), weighIn(TODAY, 80)] },
    ];
    for (const a of next)
      expect(numbers(build(a, TODAY, NOW, days))).toEqual(numbers(build(structuredClone(a))));
    const tomorrow = addDays(TODAY, 1);
    const rolled = build(full, tomorrow, NOW + 864e5, days);
    expect(numbers(rolled)).toEqual(numbers(build(structuredClone(full), tomorrow, NOW + 864e5)));
    // Yesterday is over: its two meals make it a whole day now.
    expect([desk, rolled].map((d) => d.isComplete(d.rowByDate.get(TODAY)!))).toEqual([false, true]);
  });
});

describe('little data', () => {
  const from = addDays(TODAY, -6);
  const course = {
    from,
    to: TODAY,
    grain: 'day',
    compare: true,
    prev: { from: addDays(from, -7), to: addDays(from, -1) },
  } as const;
  const everything = (d: DeskData) => {
    numbers(d);
    for (const grain of ['hour', 'day', 'week', 'month'] as const)
      coursePanels(
        d,
        MEASURES.map((m) => m.key),
        { ...course, grain },
      );
    coursePanels(d, ['weight', 'steps'], course);
    changes(d, from, TODAY, 5, null);
    overDays(d, from, TODAY);
    trainingDays(d, from, TODAY);
    clockOf(d, measureOf('kcal'), from, TODAY);
    return nutrientRows(d, from, TODAY, course.prev);
  };

  it('an empty account is today alone, without a verdict, a trend or a forecast', () => {
    const d = build({});
    expect(d.firstDay).toBe(TODAY);
    expect(d.rows).toHaveLength(1);
    const rows = everything(d);
    expect(rows.every((r) => !isOff(d, r) && stateOf(d, r) === null)).toBe(true);
    expect(rows.filter((r) => r.d.source === 'own').every((r) => r.target === null)).toBe(true);
    expect([d.trendOn(TODAY), d.formulaOn(TODAY), d.expenditureNow, d.energyIn(from, TODAY)]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(d.forecast(14)).toEqual([]);
    expect(d.dayMarks().size).toBe(0);
    expect(d.verdictOf(3000, 2000)).toBeNull();
    expect(d.dayOf(TODAY).budgetKcal).toBe(2000);
  });

  it('one day: no goal gives no verdict, the running day counts nowhere yet', () => {
    const d = build({ entries: [food(1, TODAY, 0, 800), food(2, TODAY, 1, 900)] });
    everything(d);
    expect(d.firstDay).toBe(TODAY);
    expect(d.dayVerdictOf(TODAY)).toBeNull();
    expect(valuesIn(d, measureOf('kcal'), TODAY, TODAY)).toEqual([]);
    expect(valuesIn(d, measureOf('kcal'), TODAY, TODAY, true)).toEqual([1700]);
    expect(countedDays(d, TODAY, TODAY)).toHaveLength(1);
  });

  it('weights alone: the trend begins with the first weigh-in', () => {
    const d = build({ weights: [weighIn('2026-12-01', 90), weighIn('2026-12-05', 88)] });
    everything(d);
    expect(d.firstDay).toBe('2026-12-01');
    expect([d.trendOn('2026-11-30'), d.trendOn('2026-12-01')]).toEqual([null, 90]);
    // On the way between two weigh-ins, as the line of "Fortschritt".
    expect(d.trendOn('2026-12-03')).toBeCloseTo((90 + d.trend[1]!.kg) / 2, 6);
    expect(d.trendOn(TODAY)).toBe(d.trend[1]!.kg);
    expect(d.formulaOn(TODAY)).toBeGreaterThan(1500);
  });
});

describe('the shared measures', () => {
  const [from, to] = ['2026-11-07', '2026-12-05'];

  it('average as the reports do', () => {
    const stats = desk.statsIn(from, to);
    expect(stats.basis).toBe('complete');
    expect(Math.round(meanOf(valuesIn(desk, measureOf('kcal'), from, to))!)).toBe(stats.avg.kcal);
    const rows = nutrientRows(desk, from, to, null);
    const of = (code: string) => rows.find((r) => r.d.code === code)!;
    expect(of(N.protein).mean).toBeCloseTo(stats.avg.protein, 0);
    expect(Math.round(of(N.kcal).target!)).toBe(stats.avgBudgetKcal);
    expect(of(N.kcal).days).toBe(stats.completeDays);
    expect(of(N.kcal).met).toBe(
      desk.rowsIn(from, to).filter((r) => desk.isComplete(r) && desk.dayVerdictOf(r.date) === 'ok').length,
    );
  });

  it('without a complete day take the days with entries, as the reports do; the targets stand without any', () => {
    const goals = [goalFrom('2026-11-01', 2000)];
    const some = build({ goals, entries: [food(1, '2026-12-01', 0, 600), food(2, '2026-12-02', 0, 1000)] });
    const [a, b] = ['2026-11-30', '2026-12-03'];
    const stats = some.statsIn(a, b);
    expect(stats.basis).toBe('logged');
    const kcal = nutrientRows(some, a, b, null).find((r) => r.d.code === N.kcal)!;
    expect(kcal).toMatchObject({ mean: stats.avg.kcal, target: 2000, days: 2, whole: false, met: null });
    // Below the target says nothing of days that are not whole.
    expect(nutrientRows(some, a, b, null).some((r) => stateOf(some, r) === 'low')).toBe(false);
    const none = build({ goals, entries: [food(1, '2026-11-20', 0, 600)] });
    const rows = nutrientRows(none, a, b, null);
    expect(rows.find((r) => r.d.code === N.kcal)).toMatchObject({ target: 2000, days: 0, share: null });
    expect(rows.every((r) => r.target !== null && !isOff(none, r))).toBe(true);
  });

  it('judge a vitamin only where the data suffice', () => {
    const day = (vitc: number | undefined) =>
      build({
        entries: [
          food(1, '2026-12-01', 0, 1000, {
            nutrients: { [N.kcal]: 1000, ...(vitc === undefined ? {} : { VITC: vitc }) },
          }),
          food(2, '2026-12-01', 1, 1000, { nutrients: { [N.kcal]: 1000, VITC: 10 } }),
        ],
      });
    const rowOf = (d: DeskData) =>
      nutrientRows(d, '2026-12-01', '2026-12-01', null).find((r) => r.d.code === 'VITC')!;
    // Half of the kcal say nothing: below the target cannot be told, reached can.
    const half = day(undefined);
    expect(rowOf(half)).toMatchObject({ mean: 10, target: 110, known: 0.5, met: null, judged: 0 });
    expect(stateOf(half, rowOf(half))).toBeNull();
    const reached = day(200);
    expect(stateOf(reached, rowOf(reached))).toBe('ok');
    const low = day(20);
    expect(rowOf(low)).toMatchObject({ known: 1, met: 0, judged: 1 });
    expect(stateOf(low, rowOf(low))).toBe('low');
  });

  it('know the targets of the app and the reference values by profile', () => {
    const vitamins = (d: DeskData) => nutrientRows(d, from, to, null).filter((r) => r.d.group === 'Vitamine');
    expect(vitamins(desk).every((r) => r.target !== null)).toBe(true);
    const nobody = build({ settings: settingsOf({ sex: null }) });
    expect(vitamins(nobody).every((r) => r.target === null)).toBe(true);
    expect(sourceText(nobody, nutrientDef('VITC'), TODAY)).toContain('Profil');
    expect(sourceText(desk, nutrientDef('VITC'), TODAY)).toBe('DGE-Referenzwert, Nichtraucher');
    expect(sourceText(desk, nutrientDef(N.fiber), '2026-08-01')).toContain('DGE');
    expect(sourceText(desk, nutrientDef(N.fiber), TODAY)).toBe('Eigener Zielwert');
    expect(roomOf(desk, nutrientDef(N.kcal))).toEqual({ below: 25, above: 5 });
    expect(roomOf(build({ settings: settingsOf({ goalKind: 'maintain' }) }), nutrientDef(N.kcal))).toEqual({
      below: 5,
      above: 5,
    });
  });

  it('per hour hold all that was eaten, also without a meal record and in the night after', () => {
    const m = measureOf('kcal');
    const eaten = (r: DailyRow) => desk.nutrientOf(r, N.kcal);
    const total = desk.rowsIn(from, to).reduce((s, r) => s + eaten(r), 0);
    const hours = sourceOf(desk, m).hours!(from, to);
    expect([...hours.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(total, 3);
    expect([...hours.keys()].some((k) => k.endsWith('T01'))).toBe(false);
    const running = kcalPanel(desk, { from, to, grain: 'hour', compare: false }, 100).series.at(-1)!.values;
    for (const r of desk.rowsIn(from, to)) expect(running.get(`${r.date}T23`)).toBeCloseTo(eaten(r), 3);
    // By the clock the snack at one o'clock stays one, and it is the last meal of its day, not the first.
    const clock = clockOf(desk, m, from, to);
    expect(clock.hours[1]).toBeGreaterThan(0);
    expect(clock.first!).toBeGreaterThan(6 * 60);
  });

  it('after midnight the running day has all its hours', () => {
    const late = build(full, TODAY, eatenAtOf(TODAY, 1, 30, true));
    const values = (d: DeskData) =>
      barsPanel(
        d,
        measureOf(N.protein),
        { from: TODAY, to: TODAY, grain: 'hour', compare: false },
        100,
      ).series.at(-1)!.values;
    expect(values(late).size).toBe(24);
    expect(values(desk).size).toBe(15);
  });

  it('names the meals of the settings, then the own ones, then those of the diary', () => {
    const d = build({ settings: settingsOf({ customMealNames: ['Pre-Workout'] }) });
    expect(mealNamesOf(d, ['Brunch', 'Snacks']).slice(-2)).toEqual(['Pre-Workout', 'Brunch']);
  });

  it('lays the period before on the days of this one', () => {
    const c = {
      from: '2026-10-01',
      to: '2026-12-05',
      grain: 'day',
      compare: true,
      prev: { from: '2026-07-27', to: '2026-09-30' },
    } as const;
    const before = kcalPanel(desk, c, 100).series.find((s) => s.key === 'before')!;
    expect(before.values.has(c.from) && before.values.has(c.to)).toBe(true);
    expect(before.values.size).toBe(diffDays(c.from, c.to) + 1);
  });
});

it('judges every day as `isCountedDay` does', () => {
  expect(desk.rows.map(desk.isComplete)).toEqual(
    desk.rows.map((r) => isCountedDay(r, { losing: true, today: TODAY })),
  );
});
