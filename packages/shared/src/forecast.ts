import { dateRange, diffDays, type ISODate } from './dates.js';
import { KCAL_PER_KG_BODY_WEIGHT } from './tdee.js';

export interface WeightPoint {
  date: ISODate;
  kg: number;
}

/**
 * "Complete day" forecast (feature #10), as MyFitnessPal does it: if every day for the next
 * five weeks looked like today, weight changes by (goal − net intake) × 35 / 7700 kg.
 * `netKcal` is food minus credited exercise; `goalKcal` is the maintenance-adjusted target;
 * `maintenanceKcal` is the TDEE (goal minus planned deficit), the energy balance reference.
 */
export function fiveWeekForecast(params: {
  currentWeightKg: number;
  netKcal: number;
  maintenanceKcal: number;
  days?: number;
}): { kg: number; deltaKg: number } {
  const days = params.days ?? 35;
  const deltaKg = ((params.netKcal - params.maintenanceKcal) * days) / KCAL_PER_KG_BODY_WEIGHT;
  return { kg: params.currentWeightKg + deltaKg, deltaKg };
}

/** Share of a day's deviation the trend takes over. */
const TREND_ALPHA = 0.1;

/**
 * Exponentially smoothed trend (Hacker's Diet: 10 % of each day's deviation). Gaps between
 * weigh-ins are bridged by applying the smoothing once per elapsed day.
 */
export function exponentialTrend(points: readonly WeightPoint[], alpha = TREND_ALPHA): WeightPoint[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const out: WeightPoint[] = [];
  let trend: number | undefined;
  let prev: ISODate | undefined;
  for (const p of sorted) {
    if (trend === undefined || prev === undefined) {
      trend = p.kg;
    } else {
      const gap = Math.max(1, diffDays(prev, p.date));
      const a = 1 - (1 - alpha) ** gap;
      trend = trend + a * (p.kg - trend);
    }
    prev = p.date;
    out.push({ date: p.date, kg: trend });
  }
  return out;
}

/**
 * The trend on any day, as every trend line shows it: its value at a weigh-in, between two weigh-ins on the way from
 * one to the next, after the last one that value. Undefined before the first weigh-in. A past day may know what came
 * after it: what was known on that day itself (where a forecast begins) is `weightOn`. `trend` is sorted by date.
 */
export function trendOn(trend: readonly WeightPoint[], date: ISODate): number | undefined {
  const k = trend.findLastIndex((p) => p.date <= date);
  return k < 0 ? undefined : onTheWay(trend[k]!, trend[k + 1], date);
}

/** The trend on a day from the weigh-in `a` on, before the next one `b`. */
function onTheWay(a: WeightPoint, b: WeightPoint | undefined, date: ISODate): number {
  if (!b || a.date === date) return a.kg;
  return a.kg + ((b.kg - a.kg) * diffDays(a.date, date)) / diffDays(a.date, b.date);
}

/** `trendOn` for every day in [from, to] (the days before the first weigh-in are left out): the line of a chart. */
export function dailyTrend(trend: readonly WeightPoint[], from: ISODate, to: ISODate): WeightPoint[] {
  const out: WeightPoint[] = [];
  let k = 0;
  for (const date of dateRange(from, to)) {
    while (k < trend.length && trend[k]!.date <= date) k++;
    if (k > 0) out.push({ date, kg: onTheWay(trend[k - 1]!, trend[k], date) });
  }
  return out;
}

/**
 * How the trend goes on after its point `last` when every coming day is weighed as `expected` says (its first entry
 * is the day of the forecast): the same smoothing on the expected weigh-ins, so the forecast begins on the trend
 * line, moves as fast as the weight and ends at what "Trend" will read then. Days without a weigh-in before the
 * forecast count with the first coming one, as in `exponentialTrend`. `sd` grows from 0: the level's uncertainty
 * runs through all days alike (the careful reading), the scatter of single weigh-ins evens out.
 */
export function continueTrend(
  last: WeightPoint,
  expected: readonly { date: ISODate; kg: number; levelSd: number; obsSd: number }[],
): { kg: number; sd: number }[] {
  let { kg, date } = last;
  let level = 0;
  let scatter = 0;
  return expected.map((p, k) => {
    if (k > 0) {
      const a = 1 - (1 - TREND_ALPHA) ** diffDays(date, p.date);
      kg += a * (p.kg - kg);
      level += a * (p.levelSd - level);
      scatter = (1 - a) ** 2 * scatter + a ** 2 * (p.obsSd ** 2 - p.levelSd ** 2);
      date = p.date;
    }
    return { kg, sd: Math.sqrt(level ** 2 + scatter) };
  });
}

/**
 * One line per segment with a common slope and a free level per segment (regression within the
 * segments): how far the weight jumped between them beyond the slope (water of a creatine phase).
 * Null with fewer than two points or no spread in time within any segment.
 */
export function segmentedTrend(segments: readonly (readonly WeightPoint[])[]): {
  slopePerDay: number;
  /** offsets[k]: jump between segment k - 1 and k in kg; null for k = 0 or when one of the two is empty. */
  offsets: (number | null)[];
} | null {
  const all = segments.flat();
  if (all.length < 2) return null;
  let origin = all[0]!.date;
  for (const p of all) if (p.date < origin) origin = p.date;
  const pts = segments.map((seg) => seg.map((p) => ({ x: diffDays(origin, p.date), y: p.kg })));
  const mean = pts.map((g) =>
    g.length === 0
      ? null
      : { x: g.reduce((s, p) => s + p.x, 0) / g.length, y: g.reduce((s, p) => s + p.y, 0) / g.length },
  );
  let num = 0;
  let den = 0;
  pts.forEach((g, i) => {
    for (const p of g) {
      num += (p.x - mean[i]!.x) * (p.y - mean[i]!.y);
      den += (p.x - mean[i]!.x) ** 2;
    }
  });
  if (den === 0) return null;
  const slopePerDay = num / den;
  const offsets = mean.map((b, k) => {
    const a = k > 0 ? mean[k - 1] : null;
    return a && b ? b.y - a.y - slopePerDay * (b.x - a.x) : null;
  });
  return { slopePerDay, offsets };
}

/** Latest weight on or before `date`. */
export function weightOn(points: readonly WeightPoint[], date: ISODate): number | undefined {
  let best: WeightPoint | undefined;
  for (const p of points) {
    if (p.date <= date && (!best || p.date > best.date)) best = p;
  }
  return best?.kg;
}

/**
 * The weight to compute with on a date: the last one logged up to it, before the first weigh-in
 * the earliest one, undefined without any.
 */
export function weightForDay(points: readonly WeightPoint[], date: ISODate): number | undefined {
  const on = weightOn(points, date);
  if (on !== undefined) return on;
  let first: WeightPoint | undefined;
  for (const p of points) if (!first || p.date < first.date) first = p;
  return first?.kg;
}
