/**
 * Energy expenditure from the person's own data instead of a population formula: what was eaten
 * (complete days only) against how the weight trend moved. The idea is MacroFactor's; the math is
 * the plain energy balance:
 *
 *   intake − (base expenditure + training) = weight change × 7 700 kcal/kg
 *
 * `base` is the expenditure without the credited training, so it compares with `tdee(profile)`
 * (whose activity level is meant without workouts) and feeds the same forecast. Training that is
 * not credited on the budget stays in `base`, like the steps. Nothing here changes a
 * goal by itself: the app shows the number and may suggest a target; the person decides.
 */
import { addDays, diffDays, type ISODate } from './dates.js';
import { linearTrend, segmentedTrend, type WeightPoint } from './forecast.js';
import { creditedTrainingKcal } from './diary.js';
import { N } from './nutrients.js';
import { get, round } from './nutrition.js';
import { budgetAverage, isCompleteDay, weightTrend, type DailyRow } from './reports.js';
import type { WaterPhase } from './schemas.js';
import { KCAL_PER_KG_BODY_WEIGHT, kcalTarget, type Sex } from './tdee.js';
import {
  fixedJumps,
  isBlocked,
  phaseSettle,
  phaseSpan,
  sortPhases,
  splitAtPhases,
  type PhaseSettle,
} from './waterPhases.js';

/**
 * Days of diary considered (four weeks): below about 28 days the uncertainty is larger than 300 kcal
 * (research report, section on the expenditure from own data).
 */
export const EXPENDITURE_WINDOW_DAYS = 28;
/** Complete days needed before an estimate is shown at all. */
export const EXPENDITURE_MIN_DAYS = 14;
/** Weigh-ins needed inside the window, and the days the first and last must span. */
export const EXPENDITURE_MIN_WEIGH_INS = 6;
export const EXPENDITURE_MIN_WEIGH_SPAN_DAYS = 14;
/** Outside this range the inputs are not believable (a missed week of logging, a wrong weight). */
const PLAUSIBLE = { min: 800, max: 6000 };
/** A trend steeper than this is water or a wrong weigh-in, not energy balance. */
const MAX_WEEKLY_TREND_KG = 2;

export interface ExpenditureEstimate {
  /**
   * Daily expenditure without the credited training, kcal (rounded to 10). Training and steps that
   * are not credited on the budget belong to the everyday expenditure and stay in it.
   */
  kcal: number;
  /** Complete days that went in. */
  days: number;
  weighIns: number;
  /** Average intake and credited training per complete day. */
  intakeAvg: number;
  exerciseAvg: number;
  /** Weight change per week from the linear trend of the window's weigh-ins (kg, negative = losing). */
  weeklyTrendKg: number;
  from: ISODate;
  to: ISODate;
  /**
   * Standard error of `kcal` (rounded to 10): the slope error of the weight trend × 7 700 and the
   * standard error of the daily intake, combined.
   */
  uncertaintyKcal: number;
  /**
   * The jump taken out per creatine phase (key: its `start`), kg: set by hand or estimated by
   * `segmentedTrend`. Only phases with weigh-ins on both sides inside the window.
   */
  jumps: Record<ISODate, number>;
}

/**
 * Why there is no estimate: `tooFew` while complete days or weigh-ins are missing, `implausible`
 * when there is enough data but the trend or the result cannot be energy balance.
 */
export type ExpenditureMissing = 'tooFew' | 'implausible';

export type ExpenditureResult =
  { value: ExpenditureEstimate; reason: null } | { value: null; reason: ExpenditureMissing };

const missing = (reason: ExpenditureMissing): ExpenditureResult => ({ value: null, reason });

export interface ExpenditureHold {
  /** The phase that holds the estimate back. */
  phase: WaterPhase;
  /** Its weigh-ins on the new level as of the day asked for. */
  settle: PhaseSettle;
}

/**
 * The days the estimate for `date` rests on. A creatine phase that has not settled yet (its days,
 * buffer and the weigh-ins after it, `phaseSettle`) holds the estimate on the day before its start
 * (`hold`); once settled, or `windowDays` after its span, the window reaches across it. `from` is
 * where `windowDays` counted days (outside every phase span) are together.
 */
export function expenditureWindow(params: {
  date: ISODate;
  phases: readonly WaterPhase[];
  weights: readonly WeightPoint[];
  windowDays?: number;
}): { from: ISODate; to: ISODate; hold: ExpenditureHold | null } {
  const windowDays = params.windowDays ?? EXPENDITURE_WINDOW_DAYS;
  const phases = sortPhases(params.phases);
  let to = params.date;
  let hold: ExpenditureHold | null = null;
  for (;;) {
    const p = phases.filter((q) => q.start <= to).at(-1);
    if (!p) break;
    if (diffDays(phaseSpan(p).to, to) >= windowDays) break;
    const settle = phaseSettle(p, phases, params.weights, to);
    if (settle.settled) break;
    hold ??= { phase: p, settle };
    to = addDays(p.start, -1);
  }
  let from = to;
  let counted = isBlocked(phases, to) ? 0 : 1;
  while (counted < windowDays) {
    from = addDays(from, -1);
    if (!isBlocked(phases, from)) counted++;
  }
  return { from, to, hold };
}

/**
 * Days between the first and last point of each group of segments (segments joined by a jump set by
 * hand share one level and count as one), summed.
 */
function groupSpanDays(
  segments: readonly (readonly WeightPoint[])[],
  fixed: readonly (number | null)[],
): number {
  let total = 0;
  let first: ISODate | null = null;
  let last: ISODate | null = null;
  segments.forEach((seg, k) => {
    if (k > 0 && (fixed[k] ?? null) === null) {
      if (first && last) total += diffDays(first, last);
      first = last = null;
    }
    for (const p of seg) {
      if (!first || p.date < first) first = p.date;
      if (!last || p.date > last) last = p.date;
    }
  });
  if (first && last) total += diffDays(first, last);
  return total;
}

/**
 * The estimate, or the reason why the data does not carry one: fewer complete days than
 * `EXPENDITURE_MIN_DAYS` in the last `EXPENDITURE_WINDOW_DAYS` rows or too few weigh-ins
 * (`tooFew`), or an implausible trend or result (`implausible`). `rows` are daily rows ending at
 * the day of interest (`dailyRows` with notes).
 */
export function estimateExpenditure(params: {
  rows: readonly DailyRow[];
  weights: readonly WeightPoint[];
  windowDays?: number;
  minDays?: number;
  /** Setting "Training aufs Ziel anrechnen" (default on). */
  creditExercise?: boolean;
  /** Setting "Schritte aufs Ziel anrechnen" (default on). */
  creditSteps?: boolean;
  /** The running day: it counts only once closed (`isCompleteDay`). */
  today?: ISODate;
  /**
   * Creatine phases: their days and buffers are left out (food and weigh-ins), the weight trend runs
   * per segment with one common slope (`segmentedTrend`), the jump estimated or set by hand.
   */
  phases?: readonly WaterPhase[];
}): ExpenditureResult {
  const windowDays = params.windowDays ?? EXPENDITURE_WINDOW_DAYS;
  const minDays = params.minDays ?? EXPENDITURE_MIN_DAYS;
  const phases = params.phases ?? [];
  const window = params.rows.filter((r) => !isBlocked(phases, r.date)).slice(-windowDays);
  if (window.length === 0) return missing('tooFew');
  const from = window[0]!.date;
  const to = window.at(-1)!.date;
  const complete = window.filter((r) => isCompleteDay(r, { today: params.today }));
  if (complete.length < minDays) return missing('tooFew');
  const weights = params.weights.filter((w) => w.date >= from && w.date <= to && !isBlocked(phases, w.date));
  if (weights.length < EXPENDITURE_MIN_WEIGH_INS) return missing('tooFew');
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const segments = splitAtPhases(sorted, sortPhases(phases));
  const trend =
    segments.filter((seg) => seg.length > 0).length > 1 ? jumpTrend(segments, phases) : plainTrend(sorted);
  if (trend === 'tooFew') return missing('tooFew');
  if (!trend || Math.abs(trend.slopePerDay * 7) > MAX_WEEKLY_TREND_KG) return missing('implausible');
  const { intakeAvg, exerciseAvg } = netIntake(complete, params);
  const base = intakeAvg - exerciseAvg - trend.slopePerDay * KCAL_PER_KG_BODY_WEIGHT;
  if (!Number.isFinite(base) || base < PLAUSIBLE.min || base > PLAUSIBLE.max) return missing('implausible');
  const intakeVar =
    complete.length > 1
      ? complete.reduce((s, r) => s + (get(r.nutrients, N.kcal) - intakeAvg) ** 2, 0) / (complete.length - 1)
      : 0;
  const uncertainty = Math.sqrt(
    (trend.slopeSePerDay * KCAL_PER_KG_BODY_WEIGHT) ** 2 + intakeVar / complete.length,
  );
  return {
    reason: null,
    value: {
      kcal: Math.round(base / 10) * 10,
      days: complete.length,
      weighIns: weights.length,
      intakeAvg: Math.round(intakeAvg),
      exerciseAvg: Math.round(exerciseAvg),
      weeklyTrendKg: round(trend.slopePerDay * 7, 2),
      from,
      to,
      uncertaintyKcal: Math.round(uncertainty / 10) * 10,
      jumps: trend.jumps,
    },
  };
}

type Trend = { slopePerDay: number; slopeSePerDay: number; jumps: Record<ISODate, number> } | null;

/** One line through the weigh-ins (no phase in between): as before phases existed. */
function plainTrend(sorted: readonly WeightPoint[]): Trend | 'tooFew' {
  if (diffDays(sorted[0]!.date, sorted.at(-1)!.date) < EXPENDITURE_MIN_WEIGH_SPAN_DAYS) return 'tooFew';
  const trend = linearTrend(sorted);
  return trend && { ...trend, jumps: {} };
}

/** Across creatine phases: one slope over the segments, the spans of the groups must add up. */
function jumpTrend(
  segments: readonly (readonly WeightPoint[])[],
  phases: readonly WaterPhase[],
): Trend | 'tooFew' {
  const fixed = fixedJumps(phases);
  if (groupSpanDays(segments, fixed) < EXPENDITURE_MIN_WEIGH_SPAN_DAYS) return 'tooFew';
  const trend = segmentedTrend(segments, fixed);
  if (!trend) return null;
  const jumps: Record<ISODate, number> = {};
  sortPhases(phases).forEach((p, i) => {
    const kg = trend.offsets[i + 1];
    const before = segments.slice(0, i + 1).some((seg) => seg.length > 0);
    const after = segments.slice(i + 1).some((seg) => seg.length > 0);
    if (kg !== null && kg !== undefined && before && after) jumps[p.start] = kg;
  });
  return { slopePerDay: trend.slopePerDay, slopeSePerDay: trend.slopeSePerDay, jumps };
}

/**
 * Average intake and credited training over the complete days of `rows` (unrounded). Only what is
 * credited on the budget comes off: training and steps that are not credited belong to the everyday
 * movement the expenditure contains anyway (else a target from it would be too low).
 */
export function netIntake(
  rows: readonly DailyRow[],
  opts: { creditExercise?: boolean; creditSteps?: boolean; today?: ISODate } = {},
): { intakeAvg: number; exerciseAvg: number; days: number } {
  const complete = rows.filter((r) => isCompleteDay(r, { today: opts.today }));
  if (complete.length === 0) return { intakeAvg: 0, exerciseAvg: 0, days: 0 };
  const credit = { exercise: opts.creditExercise !== false, steps: opts.creditSteps !== false };
  const intakeAvg = complete.reduce((s, r) => s + get(r.nutrients, N.kcal), 0) / complete.length;
  const exerciseAvg =
    complete.reduce((s, r) => s + creditedTrainingKcal(r.exerciseKcal, r.stepsKcal, credit), 0) /
    complete.length;
  return { intakeAvg, exerciseAvg, days: complete.length };
}

/** A daily kcal target from an expenditure and the weekly rate, with the limits of `kcalTarget`. */
export function targetFromExpenditure(
  expenditureKcal: number,
  weeklyRateKg: number,
  opts: { sex: Sex | null; bmi?: number | null },
): number {
  return kcalTarget(expenditureKcal, weeklyRateKg, opts).kcal;
}

export interface WeekSummary {
  from: ISODate;
  to: ISODate;
  /** Complete days of the week (see `isCompleteDay`). */
  completeDays: number;
  loggedDays: number;
  /** Over complete days (or logged days when none is complete); null without any. */
  avgKcal: number | null;
  avgBudgetKcal: number | null;
  avgProteinG: number | null;
  avgProteinTargetG: number | null;
  /** "Trend": change of the linear weight trend over the week (`weightTrend`), null with fewer than two weigh-ins. */
  weightDeltaKg: number | null;
  weighIns: number;
}

/** The numbers of the Monday week card: seven daily rows (Monday to Sunday) and the weigh-ins of that week. */
export function weekSummary(
  rows: readonly DailyRow[],
  weights: readonly WeightPoint[],
  opts: {
    creditExercise?: boolean;
    creditSteps?: boolean;
    today?: ISODate;
    phases?: readonly WaterPhase[];
  } = {},
): WeekSummary {
  const from = rows[0]?.date ?? '';
  const to = rows.at(-1)?.date ?? from;
  const logged = rows.filter((r) => r.logged);
  const complete = logged.filter((r) => isCompleteDay(r, opts));
  const basis = complete.length > 0 ? complete : logged;
  const n = basis.length;
  const avg = (fn: (r: DailyRow) => number) =>
    n ? Math.round(basis.reduce((s, r) => s + fn(r), 0) / n) : null;
  const weighIns = weights.filter((w) => w.date >= from && w.date <= to);
  return {
    from,
    to,
    completeDays: complete.length,
    loggedDays: logged.length,
    avgKcal: avg((r) => get(r.nutrients, N.kcal)),
    avgBudgetKcal: budgetAverage(basis, opts),
    avgProteinG: avg((r) => get(r.nutrients, N.protein)),
    avgProteinTargetG: avg((r) => r.targetProteinG),
    weightDeltaKg: weightTrend(weights, from, to, opts.phases),
    weighIns: weighIns.length,
  };
}
