/**
 * How the weight moved, always read off the trend (`exponentialTrend`), never off single weigh-ins: the kg per
 * week of the progress page, the history view and the photo comparison, and "Veränderung" of the week card and the
 * reports. The water of creatine phases is taken out. Too few weigh-ins give null, not a chance value.
 */
import { addDays, diffDays, type ISODate } from './dates.js';
import { exponentialTrend, trendOn, type WeightPoint } from './forecast.js';
import { round } from './nutrition.js';
import type { WaterPhase } from './schemas.js';
import { isBlocked, phaseJump, phaseSettle, phaseSpan, sortPhases } from './waterPhases.js';

/** Weigh-ins, and days from the first to the last of them, before the trend says how the weight moved. */
export const TREND_MIN_WEIGH_INS = 4;
export const TREND_MIN_DAYS = 7;
/** Days the trend needs after its first weigh-in until it moves as fast as the weight. */
const TREND_SETTLE_DAYS = 14;
/** After a longer pause the trend begins anew (the next weigh-in carries 90 % of it). */
const TREND_GAP_DAYS = 21;
/** A phase without enough weigh-ins after it is given up this long after its span. */
const PHASE_WAIT_DAYS = 28;
/** The days "Pro Woche" looks back. */
export const WEEKLY_TREND_DAYS = 30;

/**
 * The weigh-ins with creatine phases taken out: their days dropped, everything after a phase lower by its jump
 * (`phaseJump`). While the jump of a phase is not known yet they end before it; when it stays unknown they begin
 * after it. Sorted by date.
 */
export function weightsWithoutWater(
  weights: readonly WeightPoint[],
  phases: readonly WaterPhase[],
): WeightPoint[] {
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted.at(-1)?.date;
  const begun = last === undefined ? [] : sortPhases(phases).filter((p) => p.start <= last);
  if (last === undefined || begun.length === 0) return sorted;
  const counted = sorted.filter((w) => !isBlocked(phases, w.date));
  let out = counted.filter((w) => w.date < begun[0]!.start);
  let water = 0;
  for (const [i, p] of begun.entries()) {
    const next = begun[i + 1]?.start;
    const after = counted.filter((w) => w.date > p.start && (next === undefined || w.date < next));
    const kg = phaseJump(p, phases, weights, last).kg;
    if (out.length > 0 && kg === null) {
      const known = phaseSettle(p, phases, weights, last).settled;
      if (!known && diffDays(phaseSpan(p).to, last) < PHASE_WAIT_DAYS) return out;
      out = [];
    }
    if (out.length === 0) water = 0;
    else water += kg!;
    out.push(...after.map((w) => ({ date: w.date, kg: w.kg - water })));
  }
  return out;
}

export interface TrendChange {
  /** Change of the trend (kg, two decimals, negative = losing). */
  kg: number;
  /** The same per week; null under `TREND_MIN_DAYS` days. */
  weeklyKg: number | null;
}

/** The points of the trend up to `to` since its last long pause. */
function currentTrend(
  weights: readonly WeightPoint[],
  to: ISODate,
  phases: readonly WaterPhase[],
): WeightPoint[] {
  const trend = exponentialTrend(weightsWithoutWater(weights, phases)).filter((p) => p.date <= to);
  const pause = trend.findLastIndex((p, i) => i > 0 && diffDays(trend[i - 1]!.date, p.date) > TREND_GAP_DAYS);
  return trend.slice(Math.max(0, pause));
}

function changeOf(trend: readonly WeightPoint[], from: ISODate): TrendChange | null {
  const end = trend.at(-1);
  // A period without a weigh-in of its own says nothing.
  if (!end || end.date < from) return null;
  if (trend.length < TREND_MIN_WEIGH_INS || diffDays(trend[0]!.date, end.date) < TREND_MIN_DAYS) return null;
  // From the value the trend line has on the first day, as every chart and "Veränderung" of the history view.
  const start = trend[0]!.date > from ? trend[0]!.date : from;
  const days = diffDays(start, end.date);
  if (days === 0) return null;
  const kg = end.kg - trendOn(trend, start)!;
  // `|| 0`: never -0.
  return {
    kg: round(kg, 2) || 0,
    weeklyKg: days < TREND_MIN_DAYS ? null : round((kg / days) * 7, 2) || 0,
  };
}

/**
 * How the trend moved from `from` (its value there, else its first one after it) to `to`; null with too few
 * weigh-ins. `weights` are all weigh-ins: the ones before `from` carry the trend.
 */
export function trendChange(params: {
  weights: readonly WeightPoint[];
  from: ISODate;
  to: ISODate;
  phases?: readonly WaterPhase[];
}): TrendChange | null {
  return changeOf(currentTrend(params.weights, params.to, params.phases ?? []), params.from);
}

/**
 * "Pro Woche": kg per week over the last `WEEKLY_TREND_DAYS`. The first two weeks of a trend do not count, it
 * still runs behind the weight there; null until there is a week after them.
 */
export function weeklyTrend(
  weights: readonly WeightPoint[],
  today: ISODate,
  phases: readonly WaterPhase[] = [],
): number | null {
  const trend = currentTrend(weights, today, phases);
  if (trend.length === 0) return null;
  const settled = addDays(trend[0]!.date, TREND_SETTLE_DAYS);
  const from = addDays(today, 1 - WEEKLY_TREND_DAYS);
  return changeOf(trend, settled > from ? settled : from)?.weeklyKg ?? null;
}
