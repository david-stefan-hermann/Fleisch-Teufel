import {
  addDays,
  bodyProfile,
  buildDayMeals,
  creditOf,
  dailyRows,
  dailyTrend,
  dateRange,
  dayBudget,
  daySums,
  diffDays,
  exponentialTrend,
  get,
  isCountedDay,
  isLosing,
  KCAL_PER_KG_BODY_WEIGHT,
  kcalVerdict,
  measuredExpenditure,
  N,
  parseUnrecordedMealId,
  periodStats,
  stripMarkOf,
  summarizeDay,
  targetsForDate,
  tdee,
  trendOn as trendAt,
  weekdayIndex,
  weightForDay,
  weightTrend,
  type Credit,
  type DailyRow,
  type DayMeal,
  type DayNote,
  type DaySummary,
  type DaySums,
  type ExerciseEntry,
  type Expenditure,
  type ExpenditureEstimate,
  type FoodEntry,
  type Goal,
  type ISODate,
  type KcalVerdict,
  type PeriodOptions,
  type PeriodStats,
  type ResolvedTargets,
  type Settings,
  type StripMark,
  type WeightEntry,
  type WeightPoint,
} from '@ft/shared';
import { blocksOf } from '@/components/desktop/blocks';
import { dayView, forecastChartModel } from '@/features/progress/forecastChart';
import type { WeightModels } from '@/lib/weightModelStore';
import type { DayMap, DayRecords } from './dayRecords';

export interface DeskInput {
  /** The app's day (`useToday`). */
  today: ISODate;
  /** Epoch ms, as of the last full hour or return to the page. */
  now: number;
  settings: Settings;
  /** Live goals. */
  goals: readonly Goal[];
  /** Live weigh-ins, by date. */
  weights: readonly WeightEntry[];
  days: DayMap;
  /** The app's weight model (`weightModelStore`). */
  model: WeightModels;
  /** Name of every saved meal, also of deleted ones, by id. */
  savedMeals: ReadonlyMap<string, string>;
}

export interface FoodUse {
  foodId: string;
  name: string;
  brand: string | null;
  source: string;
  count: number;
  grams: number;
  /** Sum of a nutrient over the period. */
  of: (code: string) => number;
  last: ISODate;
}
/** A day of the forecast: where the trend line goes and its 80 % band. */
export interface ForecastDay {
  date: ISODate;
  kg: number;
  lo: number;
  hi: number;
}
/** The energy of a period, on average per counted day, and what it lets the weight do. */
export interface EnergyBalance {
  eaten: number;
  movement: number;
  /** Expenditure without the credited movement. */
  need: number;
  needWithMovement: number;
  balance: number;
  expectedKg: number;
  /** "Veränderung" of the period (`weightTrend`); null with too few weigh-ins. */
  trendKg: number | null;
}

/** Everything a desktop page shows, calculated from the records of the device with the functions the phone uses. */
export interface DeskData {
  today: ISODate;
  /** Epoch ms, as of the last full hour or return to the page: for "until now", never for a clock. */
  now: number;
  /** The first day with food, movement or a weigh-in; today without any. */
  firstDay: ISODate;
  settings: Settings;
  goals: readonly Goal[];
  /** One row per calendar day from `firstDay` to today, ascending. A row stays the same object until its day changes. */
  rows: readonly DailyRow[];
  rowByDate: ReadonlyMap<ISODate, DailyRow>;
  rowsIn: (from: ISODate, to: ISODate) => readonly DailyRow[];
  credit: Credit;
  /** What the functions of `@ft/shared` need to judge a day as the phone does. */
  options: Readonly<PeriodOptions>;
  /** The kcal a day may have: its target plus the credited training and steps. */
  budgetOf: (r: DailyRow) => number;
  /** Whether a day counts (`isCountedDay`): complete and, losing weight, not below 75 % of its budget. */
  isComplete: (r: DailyRow) => boolean;
  nutrientOf: (r: DailyRow, code: string) => number;
  statsIn: (from: ISODate, to: ISODate) => PeriodStats;
  /** The day as the calorie card shows it. */
  dayOf: (date: ISODate) => DaySummary;
  targetsOn: (date: ISODate) => ResolvedTargets;
  entriesOf: (date: ISODate) => readonly FoodEntry[];
  /** Trainings and the steps. */
  exercisesOf: (date: ISODate) => readonly ExerciseEntry[];
  /** The meals of a day with their entries, as the diary shows them (also those without a record). */
  mealsOf: (date: ISODate) => readonly DayMeal[];
  entriesOfMeal: (diaryMealId: string) => readonly FoodEntry[];
  noteOf: (date: ISODate) => DayNote | undefined;
  /** The verdict of an average or a sum over counted days against its budget. */
  verdictOf: (eatenKcal: number, budgetKcal: number) => KcalVerdict | null;
  /** The verdict of a day as the calendar shows it; null without food and while it cannot be judged. */
  dayVerdictOf: (date: ISODate) => KcalVerdict | null;
  dayMarks: () => ReadonlyMap<ISODate, StripMark>;
  weightEntries: readonly WeightEntry[];
  weights: readonly WeightPoint[];
  /** The trend weight, a point per weigh-in (`exponentialTrend`). */
  trend: readonly WeightPoint[];
  /** The trend line on a day, between two weigh-ins on the way from one to the other; null before the first. */
  trendOn: (date: ISODate) => number | null;
  /** The expenditure without movement by the formula, on the weight valid on the day; null without a full profile. */
  formulaOn: (date: ISODate) => number | null;
  /** The measured expenditure without the credited movement (`measuredExpenditure`); null where the data do not suffice. */
  expenditureOn: (date: ISODate) => ExpenditureEstimate | null;
  /** The same with what it is made of, or why there is none. */
  expenditureStateOn: (date: ISODate) => Expenditure;
  readonly expenditureNow: ExpenditureEstimate | null;
  /** The forecast of "Fortschritt" from today on (first entry), as far ahead as asked; empty without one. */
  forecast: (days: number) => readonly ForecastDay[];
  energyIn: (from: ISODate, to: ISODate) => EnergyBalance | null;
  foodUse: (from: ISODate, to: ISODate, code?: string) => readonly FoodUse[];
  weekdayMeans: (from: ISODate, to: ISODate, value: (r: DailyRow) => number | null) => (number | null)[];
  weeklyMeans: (
    from: ISODate,
    to: ISODate,
    value: (r: DailyRow) => number | null,
  ) => { weekStart: ISODate; mean: number | null; days: number }[];
  blocksOf: typeof blocksOf;
  /** The model behind expenditure and forecast, for `forecastChartModel`. */
  model: WeightModels;
  savedMealName: (mealId: string) => string | undefined;
}

/** A mistyped year must not make a row for every day since. */
const MAX_DAYS = 20 * 366;

/** A value calculated on first use. */
function once<T>(make: () => T): () => T {
  let made: { value: T } | null = null;
  return () => (made ??= { value: make() }).value;
}
/** The same per key. */
function perKey<A extends unknown[], T>(make: (...args: A) => T, keyOf = (args: A) => args.join()) {
  const known = new Map<string, T>();
  return (...args: A): T => {
    const key = keyOf(args);
    if (!known.has(key)) known.set(key, make(...args));
    return known.get(key)!;
  };
}
const meanOf = (list: readonly number[]) =>
  list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;

// What only depends on a day's records and the goals is kept with them, so a change calculates its own day again.
interface RowMemo {
  goals: readonly Goal[];
  kg: number | null;
  row: DailyRow;
}
const rowMemo = new WeakMap<DayRecords, RowMemo>();
const emptyRows = new WeakMap<readonly Goal[], Map<ISODate, RowMemo>>();
const sumsMemo = new WeakMap<DayRecords, DaySums | null>();
const mealMemo = new WeakMap<DayRecords, { key: string; meals: DayMeal[] }>();

function rowOf(
  date: ISODate,
  day: DayRecords | undefined,
  goals: readonly Goal[],
  weight: WeightEntry | undefined,
): DailyRow {
  let empty = emptyRows.get(goals);
  if (!empty) emptyRows.set(goals, (empty = new Map()));
  const kg = weight?.kg ?? null;
  const known = day ? rowMemo.get(day) : empty.get(date);
  if (known && known.goals === goals && known.kg === kg) return known.row;
  const row = dailyRows({
    from: date,
    to: date,
    entries: day?.entries ?? [],
    diaryMeals: day?.meals ?? [],
    exercises: day?.exercises ?? [],
    weights: weight ? [weight] : [],
    goals,
    notes: day?.note ? [day.note] : [],
  })[0]!;
  const memo = { goals, kg, row };
  if (day) rowMemo.set(day, memo);
  else empty.set(date, memo);
  return row;
}

function sumsOf(day: DayRecords): DaySums | null {
  let sums = sumsMemo.get(day);
  if (sums === undefined) {
    sums = daySums(day.entries, day.exercises, day.meals, day.note ? [day.note] : []).get(day.date) ?? null;
    sumsMemo.set(day, sums);
  }
  return sums;
}

const NO_DAY = { entries: [], exercises: [] } as const;
const NO_MEALS: readonly DayMeal[] = [];

/**
 * Pure: the same input gives the same numbers. Cheap to call again after a change: rows, sums and meals of the days
 * that did not change are taken from before, and what a page may never ask for is calculated on first use.
 */
export function buildDeskData(input: DeskInput): DeskData {
  const { today, now, settings, goals, weights: weightEntries, days, model, savedMeals } = input;
  const credit = creditOf(settings);
  const losing = isLosing(settings);
  const phases = settings.waterPhases ?? [];
  const weights = weightEntries.map((w) => ({ date: w.date, kg: w.kg }));
  const options: PeriodOptions = {
    creditExercise: credit.exercise,
    creditSteps: credit.steps,
    losing,
    today,
    phases,
    weights,
  };

  // ---------- Days

  let firstDay = weights[0] && weights[0].date < today ? weights[0].date : today;
  for (const day of days.values())
    if (day.date < firstDay && (day.entries.length > 0 || day.exercises.length > 0)) firstDay = day.date;
  if (diffDays(firstDay, today) > MAX_DAYS) firstDay = addDays(today, -MAX_DAYS);
  const weightOn = new Map(weightEntries.map((w) => [w.date, w]));
  const rows = dateRange(firstDay, today).map((date) =>
    rowOf(date, days.get(date), goals, weightOn.get(date)),
  );
  const rowByDate = new Map(rows.map((r) => [r.date, r]));
  const rowsIn = perKey((from: ISODate, to: ISODate): readonly DailyRow[] => {
    if (to < firstDay || from > to) return [];
    const at = Math.max(0, diffDays(firstDay, from));
    return rows.slice(at, Math.max(at, diffDays(firstDay, to) + 1));
  });
  const budgetOf = (r: DailyRow) => dayBudget(r, credit.exercise, credit.steps);
  const isComplete = (r: DailyRow) => isCountedDay(r, options);
  const nutrientOf = (r: DailyRow, code: string) => get(r.nutrients, code);
  const entriesOf = (date: ISODate) => (days.get(date) ?? NO_DAY).entries;
  const exercisesOf = (date: ISODate) => (days.get(date) ?? NO_DAY).exercises;

  // ---------- Meals

  const names = settings.legacyMealNames ?? settings.mealNames;
  const dayStartHour = settings.dayStartHour ?? null;
  const mealsKey = JSON.stringify([names, dayStartHour]);
  const mealsOf = (date: ISODate): readonly DayMeal[] => {
    const day = days.get(date);
    if (!day || day.entries.length === 0) return NO_MEALS;
    let known = mealMemo.get(day);
    if (known?.key !== mealsKey) {
      const meals = buildDayMeals({ date, entries: day.stored, records: day.meals, names, dayStartHour });
      mealMemo.set(day, (known = { key: mealsKey, meals }));
    }
    return known.meals;
  };
  const dayOfMeal = once(() => {
    const at = new Map<string, ISODate>();
    for (const day of days.values()) {
      for (const e of day.entries)
        if (e.diaryMealId && !at.has(e.diaryMealId)) at.set(e.diaryMealId, day.date);
      for (const m of day.meals) if (m.date === day.date) at.set(m.id, day.date);
    }
    return at;
  });
  const entriesOfMeal = (id: string): readonly FoodEntry[] => {
    const date = parseUnrecordedMealId(id)?.date ?? dayOfMeal().get(id);
    return (date && mealsOf(date).find((m) => m.id === id)?.entries) || [];
  };

  // ---------- Verdicts

  const dayMarks = once(() => {
    const marks = new Map<ISODate, StripMark>();
    for (const day of days.values()) {
      const sums = sumsOf(day);
      if (sums) marks.set(day.date, stripMarkOf(day.date, sums, goals, settings, today));
    }
    return marks;
  });
  const verdictOf = (eatenKcal: number, budgetKcal: number) =>
    kcalVerdict({ eatenKcal, budgetKcal, complete: true, hasGoal: goals.length > 0, losing });

  // ---------- Weight, expenditure, forecast

  const trend = exponentialTrend(weights);
  const trendLine = once(() => new Map(dailyTrend(trend, firstDay, today).map((p) => [p.date, p.kg])));
  const trendOn = (date: ISODate): number | null =>
    trendLine().get(date) ?? (date >= firstDay && date <= today ? null : (trendAt(trend, date) ?? null));
  const formulaOn = perKey((date: ISODate) => {
    const profile = bodyProfile(settings, weightForDay(weights, date) ?? null, date);
    return profile && Math.round(tdee(profile, settings.activityLevel));
  });
  const kcalModel = model.models?.kcal ?? null;
  const expenditureStateOn = perKey((date: ISODate) =>
    measuredExpenditure({
      date,
      days: model.days,
      model: kcalModel,
      weights: model.weights,
      phases: model.phases,
    }),
  );
  const expenditureOn = (date: ISODate) => expenditureStateOn(date).estimate;
  const forecast = perKey((ahead: number): readonly ForecastDay[] => {
    const chart = forecastChartModel({
      models: model.models && { kcal: model.models.kcal, trend: null },
      days: model.days,
      from: today,
      today,
      aheadDays: ahead,
      phases,
      trend,
    });
    if (!chart) return [];
    // The curve has a day more than asked for: it runs out of the edge of the chart.
    return dayView(chart, chart.dates.length - 1)
      .curve.slice(0, ahead + 1)
      .map((p) => ({ date: p.date, kg: p.trend, lo: p.lo, hi: p.hi }));
  });
  const energyIn = perKey((from: ISODate, to: ISODate): EnergyBalance | null => {
    const list = rowsIn(from, to).filter(isComplete);
    const need = expenditureOn(to)?.kcal;
    if (!list.length || need === undefined) return null;
    const eaten = meanOf(list.map((r) => nutrientOf(r, N.kcal)))!;
    const movement = meanOf(list.map((r) => budgetOf(r) - r.targetKcal))!;
    const balance = eaten - movement - need;
    return {
      eaten,
      movement,
      need,
      needWithMovement: need + movement,
      balance,
      expectedKg: (balance * rowsIn(from, to).length) / KCAL_PER_KG_BODY_WEIGHT,
      trendKg: weightTrend(weights, from, to, phases),
    };
  });

  // ---------- Patterns and sources

  const usedIn = perKey((from: ISODate, to: ISODate): FoodUse[] => {
    const by = new Map<string, FoodEntry[]>();
    for (const { date } of rowsIn(from, to))
      for (const e of entriesOf(date)) {
        const key = e.foodId ?? e.name;
        const list = by.get(key);
        if (list) list.push(e);
        else by.set(key, [e]);
      }
    return [...by].map(([foodId, list]) => {
      const first = list[0]!;
      return {
        foodId,
        name: first.name,
        brand: first.brand,
        source: first.source,
        count: list.length,
        grams: list.reduce((s, e) => s + (e.grams ?? 0), 0),
        of: perKey((code: string) => list.reduce((s, e) => s + get(e.nutrients, code), 0)),
        last: list.at(-1)!.date,
      };
    });
  });

  return {
    today,
    now,
    firstDay,
    settings,
    goals,
    rows,
    rowByDate,
    rowsIn,
    credit,
    options,
    budgetOf,
    isComplete,
    nutrientOf,
    statsIn: perKey((from: ISODate, to: ISODate) => periodStats(rowsIn(from, to), options)),
    dayOf: perKey((date: ISODate) =>
      summarizeDay({ date, entries: entriesOf(date), exercises: exercisesOf(date), goals, settings }),
    ),
    targetsOn: perKey((date: ISODate) => targetsForDate(goals, date)),
    entriesOf,
    exercisesOf,
    mealsOf,
    entriesOfMeal,
    noteOf: (date) => days.get(date)?.note ?? undefined,
    verdictOf,
    dayVerdictOf: (date) => dayMarks().get(date)?.verdict ?? null,
    dayMarks,
    weightEntries,
    weights,
    trend,
    trendOn,
    formulaOn,
    expenditureOn,
    expenditureStateOn,
    get expenditureNow() {
      return expenditureOn(today);
    },
    forecast,
    energyIn,
    foodUse: perKey((from: ISODate, to: ISODate, code: string = N.kcal): readonly FoodUse[] =>
      [...usedIn(from, to)].sort((a, b) => b.of(code) - a.of(code)),
    ),
    weekdayMeans: (from, to, value) => {
      const list = rowsIn(from, to).filter(isComplete);
      return Array.from({ length: 7 }, (_, i) =>
        meanOf(list.filter((r) => weekdayIndex(r.date) === i).flatMap((r) => value(r) ?? [])),
      );
    },
    weeklyMeans: (from, to, value) =>
      blocksOf(from, to).map((b) => {
        const values = rowsIn(b.from, b.to).flatMap((r) => (isComplete(r) ? value(r) : null) ?? []);
        return { weekStart: b.from, mean: meanOf(values), days: values.length };
      }),
    blocksOf,
    model,
    savedMealName: (id) => savedMeals.get(id),
  };
}
