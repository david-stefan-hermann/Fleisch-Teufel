import { addDays, dateRange, type ISODate } from './dates.js';
import { dayMealCounter } from './dayMeals.js';
import { isCompleteDay, isWholeDay, kcalVerdict, type KcalVerdict, type VerdictInput } from './dayVerdict.js';
import { creditedTrainingKcal } from './diary.js';
import { groupTrainingEntries, isStepsEntry, isStraySteps, stepsEntryOf } from './exercise.js';
import type { WeightPoint } from './forecast.js';
import { targetsForDate } from './goals.js';
import { N, type NutrientMap } from './nutrients.js';
import { get, multiplyNutrients, round, sumNutrients } from './nutrition.js';
import { trendChange } from './weightTrend.js';
import type {
  DayNote,
  DayTarget,
  DiaryMeal,
  ExerciseEntry,
  FoodEntry,
  Goal,
  WaterPhase,
  WeightEntry,
} from './schemas.js';

/** Shared with the callers of the reports: the rule itself lives in `dayVerdict.ts`. */
export { isCompleteDay, MIN_MEALS_COMPLETE } from './dayVerdict.js';

export interface DailyRow {
  date: ISODate;
  logged: boolean;
  /** Meals with entries as the diary shows them (two meals sharing an index count as two). */
  mealsLogged: number;
  /** The day was closed with "Tag abschließen". */
  completed: boolean;
  nutrients: NutrientMap;
  /** The day's targets come from a goal of the person, not from the stand-in (`FALLBACK_TARGET`). */
  hasGoal: boolean;
  targetKcal: number;
  targetProteinG: number;
  targetFatG: number;
  targetCarbsG: number;
  /** All trainings of the day, steps included. */
  exerciseKcal: number;
  /** The steps' part of `exerciseKcal`. */
  stepsKcal: number;
  /** Minutes of the trainings without the steps (walking all day is no "Trainingszeit"). */
  exerciseMinutes: number;
  /**
   * Trainings of the day as its training card lists them, without the steps: a package (activities logged
   * together) is one, a free entry is one.
   */
  trainings: number;
  /** Steps and walking distance (m) from Apple Health, null on days without. */
  steps: number | null;
  distanceM: number | null;
  weightKg: number | null;
}

/** One row per calendar day in [from, to] (days without entries included, `logged: false`). */
export function dailyRows(params: {
  from: ISODate;
  to: ISODate;
  entries: readonly FoodEntry[];
  /** The meal records (any days, tombstones too): `mealsLogged` counts the meals the diary shows. */
  diaryMeals: readonly DiaryMeal[];
  exercises: readonly ExerciseEntry[];
  weights: readonly WeightEntry[];
  goals: readonly Goal[];
  /** Day notes carry "Tag abschließen" (`completedAt`); optional for callers without them. */
  notes?: readonly DayNote[];
}): DailyRow[] {
  const completed = new Set<ISODate>();
  for (const n of params.notes ?? []) if (!n.deleted && n.completedAt) completed.add(n.date);
  const byDate = new Map<ISODate, FoodEntry[]>();
  for (const e of params.entries) {
    if (e.deleted || e.date < params.from || e.date > params.to) continue;
    (byDate.get(e.date) ?? byDate.set(e.date, []).get(e.date)!).push(e);
  }
  const exByDate = new Map<ISODate, ExerciseEntry[]>();
  for (const e of params.exercises) {
    if (e.deleted || e.date < params.from || e.date > params.to || isStraySteps(e)) continue;
    (exByDate.get(e.date) ?? exByDate.set(e.date, []).get(e.date)!).push(e);
  }
  const mealsLogged = dayMealCounter(params.diaryMeals);
  const wByDate = new Map<ISODate, number>();
  for (const w of params.weights) if (!w.deleted) wByDate.set(w.date, w.kg);

  return dateRange(params.from, params.to).map((date) => {
    const es = byDate.get(date) ?? [];
    const xs = exByDate.get(date) ?? [];
    const t = targetsForDate(params.goals, date);
    const walk = stepsEntryOf(xs, date);
    return {
      date,
      logged: es.length > 0,
      mealsLogged: mealsLogged(date, es),
      completed: completed.has(date),
      nutrients: sumNutrients(es.map((e) => e.nutrients)),
      hasGoal: t.goalId !== null,
      targetKcal: t.kcal,
      targetProteinG: t.proteinG,
      targetFatG: t.fatG,
      targetCarbsG: t.carbsG,
      exerciseKcal: round(
        xs.reduce((s, x) => s + x.kcal, 0),
        0,
      ),
      stepsKcal: walk ? round(walk.kcal, 0) : 0,
      exerciseMinutes: xs.reduce((s, x) => s + (isStepsEntry(x) ? 0 : x.minutes), 0),
      trainings: groupTrainingEntries(xs.filter((x) => !isStepsEntry(x))).length,
      steps: walk?.steps ?? null,
      distanceM: walk?.distanceM ?? null,
      weightKg: wByDate.get(date) ?? null,
    };
  });
}

export interface PeriodStats {
  days: number;
  /** Days with at least one entry. */
  loggedDays: number;
  /** Days taken as fully logged (`isCountedDay`): the averages and target counts use these. */
  completeDays: number;
  /** `complete`: averages over complete days; `logged`: no complete day in the period, so over all logged days. */
  basis: 'complete' | 'logged';
  /** The days of `basis`. */
  basisDates: ISODate[];
  /** Averages over the days of `basis` (unlogged days would distort them towards 0). */
  avg: {
    kcal: number;
    protein: number;
    fat: number;
    carbs: number;
    fiber: number;
    sugar: number;
    satFat: number;
    salt: number;
  };
  /** Average day budget ("Budget Ø": target plus credited training, `budgetAverage`) over the days of `basis`. */
  avgBudgetKcal: number;
  /** The average against that budget (`kcalVerdict`); within or under only with complete days. */
  avgVerdict: KcalVerdict | null;
  /** Average per day of `basis` of every nutrient code (input of the nutrient overview, "Ø pro Tag"). */
  avgNutrients: NutrientMap;
  /** Average daily targets over the days of `basis` (kcal without training, and macro grams). */
  avgTargets: DayTarget;
  /** Days "im Ziel" (`dayRowVerdict`), as the week strip and the calendar show them. */
  daysOnTarget: number;
  /** Trainings of the period (`DailyRow.trainings`), their minutes and kcal: the same records, without steps. */
  trainings: number;
  trainingMinutes: number;
  trainingKcal: number;
  /** The kcal of the steps, which no training figure contains. */
  stepsKcal: number;
  weightStart: number | null;
  weightEnd: number | null;
  /** "Veränderung": change of the weight trend over the period (`weightTrend`). */
  weightTrendKg: number | null;
}

export interface PeriodOptions {
  /** Whether training kcal raise the day's budget (setting "Training aufs Ziel anrechnen"). */
  creditExercise?: boolean;
  /** The same for the steps (setting "Schritte aufs Ziel anrechnen"). */
  creditSteps?: boolean;
  /** The person's goal is losing weight (`isLosing`): "im Ziel" begins at `LOSING_FROM_PERCENT`, days below do not count. */
  losing?: boolean;
  /** The running day: complete only once closed (`isCompleteDay`). */
  today?: ISODate;
  /** Creatine phases: left out of the weight trend (`weightTrend`). */
  phases?: readonly WaterPhase[];
  /** All weigh-ins, for the weight trend: without them it knows only those of the period. */
  weights?: readonly WeightPoint[];
}

/** The kcal a day may have: its target, plus the trainings and steps that are credited. */
export function dayBudget(
  r: Pick<DailyRow, 'targetKcal' | 'exerciseKcal'> & { stepsKcal?: number },
  creditExercise = true,
  creditSteps = true,
): number {
  return (
    r.targetKcal +
    creditedTrainingKcal(r.exerciseKcal, r.stepsKcal ?? 0, { exercise: creditExercise, steps: creditSteps })
  );
}

/**
 * "Budget Ø": the average day budget (kcal target plus the credited training and steps, `dayBudget`)
 * over `days`, rounded; null without days. The week card and the reports show this one number.
 */
export function budgetAverage(days: readonly DailyRow[], opts: PeriodOptions = {}): number | null {
  if (days.length === 0) return null;
  const credit = opts.creditExercise ?? true;
  const creditSteps = opts.creditSteps ?? true;
  return Math.round(days.reduce((s, r) => s + dayBudget(r, credit, creditSteps), 0) / days.length);
}

/**
 * "Veränderung": how much the trend moved in the days `from` to `to`, both counted (kg, two decimals, negative =
 * losing; `trendChange`): from its value on the day before, so seven days are seven steps and the weeks add up. Null
 * with too few weigh-ins. `weights` are all weigh-ins, also those before `from`.
 */
export function weightTrend(
  weights: readonly WeightPoint[],
  from: ISODate,
  to: ISODate,
  /** Creatine phases: their days are left out and the jump across them does not count. */
  phases: readonly WaterPhase[] = [],
): number | null {
  return trendChange({ weights, from: addDays(from, -1), to, phases })?.kg ?? null;
}

function verdictInput(r: DailyRow, opts: PeriodOptions): VerdictInput {
  return {
    eatenKcal: get(r.nutrients, N.kcal),
    budgetKcal: dayBudget(r, opts.creditExercise ?? true, opts.creditSteps ?? true),
    complete: isCompleteDay(r, opts),
    hasGoal: r.hasGoal,
    losing: opts.losing ?? false,
  };
}

/** The verdict of one day (`kcalVerdict` against `dayBudget`). */
export function dayRowVerdict(r: DailyRow, opts: PeriodOptions = {}): KcalVerdict | null {
  return kcalVerdict(verdictInput(r, opts));
}

/** Whether a day counts (`isWholeDay`): complete and, losing weight, not below `LOSING_FROM_PERCENT` of its budget. */
export function isCountedDay(r: DailyRow, opts: PeriodOptions = {}): boolean {
  return isWholeDay(verdictInput(r, opts));
}

/** Average kcal of `days` against their average budget. `complete`: they are complete days. */
function averageVerdict(
  days: readonly DailyRow[],
  avgKcal: number,
  avgBudget: number,
  complete: boolean,
  losing = false,
): KcalVerdict | null {
  const hasGoal = days.length > 0 && days.every((r) => r.hasGoal);
  return kcalVerdict({ eatenKcal: avgKcal, budgetKcal: avgBudget, complete, hasGoal, losing });
}

export function periodStats(rows: readonly DailyRow[], opts: PeriodOptions = {}): PeriodStats {
  const anyLogged = rows.filter((r) => r.logged);
  const complete = anyLogged.filter((r) => isCountedDay(r, opts));
  const basis = complete.length > 0 ? 'complete' : 'logged';
  const logged = basis === 'complete' ? complete : anyLogged;
  const n = logged.length || 1;
  const avgOf = (key: string) => round(logged.reduce((s, r) => s + get(r.nutrients, key), 0) / n, 1);
  const weights = rows.filter((r) => r.weightKg !== null);
  const weightStart = weights[0]?.weightKg ?? null;
  const weightEnd = weights.at(-1)?.weightKg ?? null;
  const avgKcal = round(logged.reduce((s, r) => s + get(r.nutrients, N.kcal), 0) / n, 0);
  const avgBudgetKcal = budgetAverage(logged, opts) ?? 0;
  const total = (fn: (r: DailyRow) => number) => rows.reduce((s, r) => s + fn(r), 0);
  return {
    days: rows.length,
    loggedDays: anyLogged.length,
    completeDays: complete.length,
    basis,
    basisDates: logged.map((r) => r.date),
    avg: {
      kcal: avgKcal,
      protein: avgOf(N.protein),
      fat: avgOf(N.fat),
      carbs: avgOf(N.carbs),
      fiber: avgOf(N.fiber),
      sugar: avgOf(N.sugar),
      satFat: avgOf(N.satFat),
      salt: avgOf(N.salt),
    },
    avgBudgetKcal,
    avgVerdict: averageVerdict(logged, avgKcal, avgBudgetKcal, basis === 'complete', opts.losing),
    avgNutrients: logged.length ? multiplyNutrients(sumNutrients(logged.map((r) => r.nutrients)), 1 / n) : {},
    avgTargets: {
      kcal: round(logged.reduce((s, r) => s + r.targetKcal, 0) / n, 0),
      proteinG: round(logged.reduce((s, r) => s + r.targetProteinG, 0) / n, 1),
      fatG: round(logged.reduce((s, r) => s + r.targetFatG, 0) / n, 1),
      carbsG: round(logged.reduce((s, r) => s + r.targetCarbsG, 0) / n, 1),
    },
    daysOnTarget: anyLogged.filter((r) => dayRowVerdict(r, opts) === 'ok').length,
    trainings: total((r) => r.trainings),
    trainingMinutes: total((r) => r.exerciseMinutes),
    trainingKcal: round(
      total((r) => r.exerciseKcal - r.stepsKcal),
      0,
    ),
    stepsKcal: round(
      total((r) => r.stepsKcal),
      0,
    ),
    weightStart,
    weightEnd,
    weightTrendKg:
      rows.length > 0
        ? weightTrend(
            opts.weights ?? weights.map((r) => ({ date: r.date, kg: r.weightKg! })),
            rows[0]!.date,
            rows.at(-1)!.date,
            opts.phases,
          )
        : null,
  };
}

export interface WeekKcal {
  /** First and last of the seven days. */
  from: ISODate;
  to: ISODate;
  /** Ø kcal a day over the complete days of the block (fallback: the logged days); null without any. */
  avgKcal: number | null;
  /** Ø budget (`budgetAverage`) of the same days; without any, of all seven. */
  budget: number;
  /** Complete days of the block. */
  complete: number;
  /** The average against the budget (`kcalVerdict`); within or under only with complete days. */
  verdict: KcalVerdict | null;
}

/** The budget (`dayBudget`) of every day of `rows`, also of days without entries: the budget line of a chart. */
export function dailyBudgets(
  rows: readonly DailyRow[],
  opts: PeriodOptions = {},
): { date: ISODate; budget: number }[] {
  return rows.map((r) => ({
    date: r.date,
    budget: dayBudget(r, opts.creditExercise ?? true, opts.creditSteps ?? true),
  }));
}

export interface DayKcal {
  date: ISODate;
  kcal: number;
  /** The day's budget (`dayBudget`). */
  budget: number;
  /** Whether the day counts (`isCountedDay`). */
  complete: boolean;
  verdict: KcalVerdict | null;
}

/** Kcal of every logged day for the history chart, with its budget and whether it is complete. */
export function dailyKcal(rows: readonly DailyRow[], opts: PeriodOptions = {}): DayKcal[] {
  const credit = opts.creditExercise ?? true;
  const creditSteps = opts.creditSteps ?? true;
  return rows
    .filter((r) => r.logged)
    .map((r) => ({
      date: r.date,
      kcal: Math.round(get(r.nutrients, N.kcal)),
      budget: dayBudget(r, credit, creditSteps),
      complete: isCountedDay(r, opts),
      verdict: dayRowVerdict(r, opts),
    }));
}

/**
 * Kcal per week for the history chart: blocks of seven days counted back from the last of `rows` (every day of the
 * period, ascending), so the newest one is never a few days short. Days left over before the first whole block are
 * in none. Each the average over the complete days (`isCountedDay`), else over the logged ones like
 * `periodStats`, with the budget of the same days.
 */
export function weeklyKcal(rows: readonly DailyRow[], opts: PeriodOptions = {}): WeekKcal[] {
  const weeks: WeekKcal[] = [];
  for (let end = rows.length; end >= 7; end -= 7) {
    const days = rows.slice(end - 7, end);
    const logged = days.filter((r) => r.logged);
    const complete = logged.filter((r) => isCountedDay(r, opts));
    const basis = complete.length > 0 ? complete : logged;
    const avgKcal = basis.length
      ? Math.round(basis.reduce((s, r) => s + get(r.nutrients, N.kcal), 0) / basis.length)
      : null;
    const budget = budgetAverage(basis.length ? basis : days, opts)!;
    weeks.unshift({
      from: days[0]!.date,
      to: days[6]!.date,
      avgKcal,
      budget,
      complete: complete.length,
      verdict:
        avgKcal === null ? null : averageVerdict(basis, avgKcal, budget, complete.length > 0, opts.losing),
    });
  }
  return weeks;
}
