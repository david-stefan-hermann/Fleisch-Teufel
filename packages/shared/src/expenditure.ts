/**
 * Energy expenditure from the person's own data instead of a population formula: the maintenance the weight
 * model learns (`buildWeightModel`, mode `kcal`) from the net kcal of the complete days and the weigh-ins.
 * It is the one measured value of the app: the card "Bedarf am Tag", the suggested target, the onboarding,
 * "Neue Bedarfsrechnung", "Tag abschließen" and the forecast all take it from here.
 *
 * It is the expenditure without the credited training, so it compares with `tdee(profile)` (whose activity
 * level is meant without workouts). Training that is not credited on the budget stays in it, like the steps.
 * Nothing here changes a goal by itself: the app shows the number and may suggest a target; the person decides.
 */
import { addDays, diffDays, type ISODate } from './dates.js';
import type { WeightPoint } from './forecast.js';
import { periodStats, type DailyRow, type PeriodOptions } from './reports.js';
import type { WaterPhase } from './schemas.js';
import { kcalTarget, type Sex } from './tdee.js';
import { phaseSettle, phaseSpan, sortPhases, type PhaseSettle } from './waterPhases.js';
import { FIRST_FORECAST_DAYS, modelStart, type ModelDay, type WeightModel } from './weightModel.js';

/** Days after the start of the model from which its maintenance applies; until then the formula does. */
export const EXPENDITURE_FROM_DAYS = FIRST_FORECAST_DAYS;
/** Days after the start of the model from which it may suggest a target. */
export const SUGGEST_FROM_DAYS = 28;
/** Complete days and weigh-ins since the start it needs, and the days the weigh-ins must span. */
export const EXPENDITURE_MIN_DAYS = 14;
export const EXPENDITURE_MIN_WEIGH_INS = 4;
const MIN_WEIGH_SPAN_DAYS = 14;
/** Without a weigh-in or a complete day for longer than this the learned value says nothing about today. */
export const EXPENDITURE_MAX_AGE_DAYS = 28;
/** Days after its span a creatine phase holds suggestions at most. */
const HOLD_DAYS = 28;
/** Outside this range the inputs are not believable (dinners never logged, a wrong weight). */
const PLAUSIBLE = { min: 900, max: 6000 };
/** A level that moves faster than this over four weeks is water or a wrong weigh-in, not energy balance. */
const MAX_WEEKLY_TREND_KG = 2;

export interface ExpenditureEstimate {
  /**
   * Daily expenditure without the credited training, kcal (rounded to 10). Training and steps that
   * are not credited on the budget belong to the everyday expenditure and stay in it.
   */
  kcal: number;
  /** One standard deviation of `kcal` (rounded to 10). */
  uncertaintyKcal: number;
  /** Where the model started: the formula on the weight of the first day, without a profile the first eating. */
  startKcal: number;
  /** Average intake and credited training per complete day that went in. */
  intakeAvg: number;
  exerciseAvg: number;
}

/**
 * Why there is no estimate: `tooFew` while days or weigh-ins are missing, `stale` when the last weigh-in or
 * complete day is too long ago, `implausible` when there is enough data but it cannot be energy balance.
 */
export type ExpenditureMissing = 'tooFew' | 'stale' | 'implausible';

/** A creatine phase that has not settled: no new suggestion. The value itself goes on (the model knows the water). */
export interface ExpenditureHold {
  phase: WaterPhase;
  /** Its weigh-ins on the new level as of the day asked for. */
  settle: PhaseSettle;
}

export interface Expenditure {
  estimate: ExpenditureEstimate | null;
  /** Null with an estimate. */
  reason: ExpenditureMissing | null;
  /** First day of the model (`modelStart`), null without a weigh-in; `elapsedDays` since then. */
  from: ISODate | null;
  elapsedDays: number;
  /** Complete days and weigh-in days since `from`. */
  completeDays: number;
  weighIns: number;
  lastComplete: ISODate | null;
  lastWeighIn: ISODate | null;
  hold: ExpenditureHold | null;
  /** First day a suggestion may come (`SUGGEST_FROM_DAYS`), null without a model. */
  suggestFrom: ISODate | null;
  /**
   * Whether a new target may be named today: the model is old enough and no phase holds. Says nothing about
   * whether there is an estimate.
   */
  maySuggest: boolean;
  /** Creatine phases since `from` whose water the model lets jump. */
  phases: WaterPhase[];
}

/** `Expenditure.suggestFrom` from the weigh-ins alone, for a page that does not run the model. */
export function suggestFromDay(weights: readonly WeightPoint[], today: ISODate): ISODate | null {
  const start = modelStart(weights, today);
  return start && addDays(start.date, SUGGEST_FROM_DAYS);
}

/**
 * The creatine phase that holds suggestions on `date`: the latest one begun, until its weigh-ins have settled
 * (`phaseSettle`) or `HOLD_DAYS` after its span.
 */
export function phaseHold(params: {
  date: ISODate;
  phases: readonly WaterPhase[];
  weights: readonly WeightPoint[];
}): ExpenditureHold | null {
  const { date, phases, weights } = params;
  const phase = sortPhases(phases)
    .filter((p) => p.start <= date)
    .at(-1);
  if (!phase || diffDays(phaseSpan(phase).to, date) >= HOLD_DAYS) return null;
  const settle = phaseSettle(phase, phases, weights, date);
  return settle.settled ? null : { phase, settle };
}

/**
 * The measured expenditure on `date`: the maintenance the model has learned by then, or why there is none.
 * `days` and `model` are the input and result of `buildWeightModel` (mode `kcal`; null without a model).
 */
export function measuredExpenditure(params: {
  date: ISODate;
  days: readonly ModelDay[];
  model: WeightModel | null;
  weights: readonly WeightPoint[];
  phases?: readonly WaterPhase[];
}): Expenditure {
  const { date, model } = params;
  const days = params.days.filter((d) => d.date <= date);
  const from = days[0]?.date ?? null;
  const complete = days.filter((d) => d.kcal !== null);
  const weighed = days.filter((d) => d.kg !== null);
  const elapsedDays = from ? diffDays(from, date) : 0;
  const hold = phaseHold({ date, phases: params.phases ?? [], weights: params.weights });
  const suggestFrom = from && addDays(from, SUGGEST_FROM_DAYS);
  const state = {
    from,
    elapsedDays,
    completeDays: complete.length,
    weighIns: weighed.length,
    lastComplete: complete.at(-1)?.date ?? null,
    lastWeighIn: weighed.at(-1)?.date ?? null,
    hold,
    suggestFrom,
    maySuggest: !hold && suggestFrom !== null && date >= suggestFrom,
    phases: sortPhases(params.phases ?? []).filter(
      (p) => from !== null && p.start <= date && phaseSpan(p).lastDay >= from,
    ),
  };
  const none = (reason: ExpenditureMissing): Expenditure => ({
    ...state,
    estimate: null,
    reason,
  });
  const i = model ? Math.min(diffDays(model.dates[0]!, date), model.dates.length - 1) : -1;
  if (
    !model ||
    i < EXPENDITURE_FROM_DAYS ||
    complete.length < EXPENDITURE_MIN_DAYS ||
    weighed.length < EXPENDITURE_MIN_WEIGH_INS ||
    diffDays(weighed[0]!.date, state.lastWeighIn!) < MIN_WEIGH_SPAN_DAYS
  )
    return none('tooFew');
  const old = (d: ISODate | null) => diffDays(d!, date) > EXPENDITURE_MAX_AGE_DAYS;
  if (old(state.lastWeighIn) || old(state.lastComplete)) return none('stale');
  const kcal = model.b[i]!;
  const back = Math.max(0, i - 28);
  const perWeek = ((model.level[i]! - model.level[back]!) / (i - back)) * 7;
  if (!(kcal >= PLAUSIBLE.min && kcal <= PLAUSIBLE.max) || Math.abs(perWeek) > MAX_WEEKLY_TREND_KG)
    return none('implausible');
  const mean = (of: (d: ModelDay) => number) => complete.reduce((s, d) => s + of(d), 0) / complete.length;
  const exerciseAvg = mean((d) => d.trainingKcal ?? 0);
  return {
    ...state,
    estimate: {
      kcal: Math.round(kcal / 10) * 10,
      uncertaintyKcal: Math.round(model.bSd[i]! / 10) * 10,
      startKcal: Math.round(model.start / 10) * 10,
      intakeAvg: Math.round(mean((d) => d.kcal!) + exerciseAvg),
      exerciseAvg: Math.round(exerciseAvg),
    },
    reason: null,
  };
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
  /** "Veränderung": change of the weight trend over the week (`weightTrend`), null with too few weigh-ins. */
  weightDeltaKg: number | null;
  weighIns: number;
}

/**
 * The numbers of the Monday week card: seven daily rows (Monday to Sunday) and all weigh-ins. The averages are the
 * ones of the reports (`periodStats`).
 */
export function weekSummary(
  rows: readonly DailyRow[],
  weights: readonly WeightPoint[],
  opts: Omit<PeriodOptions, 'weights'> = {},
): WeekSummary {
  const from = rows[0]?.date ?? '';
  const to = rows.at(-1)?.date ?? from;
  const stats = periodStats(rows, { ...opts, weights });
  const orNull = (v: number) => (stats.loggedDays > 0 ? Math.round(v) : null);
  return {
    from,
    to,
    completeDays: stats.completeDays,
    loggedDays: stats.loggedDays,
    avgKcal: orNull(stats.avg.kcal),
    avgBudgetKcal: orNull(stats.avgBudgetKcal),
    avgProteinG: orNull(stats.avg.protein),
    avgProteinTargetG: orNull(stats.avgTargets.proteinG),
    weightDeltaKg: stats.weightTrendKg,
    weighIns: weights.filter((w) => w.date >= from && w.date <= to).length,
  };
}
