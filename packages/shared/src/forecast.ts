import { diffDays, type ISODate } from './dates.js';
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

/**
 * Exponentially smoothed trend (Hacker's Diet: 10 % of each day's deviation). Gaps between
 * weigh-ins are bridged by applying the smoothing once per elapsed day.
 */
export function exponentialTrend(points: readonly WeightPoint[], alpha = 0.1): WeightPoint[] {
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

/** Trailing moving average over `windowDays` calendar days (not points). */
export function movingAverage(points: readonly WeightPoint[], windowDays = 7): WeightPoint[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((p, i) => {
    let sum = 0;
    let n = 0;
    for (let j = i; j >= 0; j--) {
      const q = sorted[j]!;
      if (diffDays(q.date, p.date) >= windowDays) break;
      sum += q.kg;
      n++;
    }
    return { date: p.date, kg: sum / n };
  });
}

/** Least-squares line through the points; slope in kg per day. */
export function linearTrend(
  points: readonly WeightPoint[],
): { slopePerDay: number; intercept: number; origin: ISODate; slopeSePerDay: number } | null {
  if (points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const origin = sorted[0]!.date;
  const xs = sorted.map((p) => diffDays(origin, p.date));
  const ys = sorted.map((p) => p.kg);
  const n = xs.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  if (den === 0) return null;
  const slopePerDay = num / den;
  const intercept = my - slopePerDay * mx;
  // Standard error of the slope (0 with two points: the line goes through both).
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (ys[i]! - (intercept + slopePerDay * xs[i]!)) ** 2;
  const slopeSePerDay = n > 2 ? Math.sqrt(sse / (n - 2) / den) : 0;
  return { slopePerDay, intercept, origin, slopeSePerDay };
}

/**
 * One line per segment with a common slope and a free level per segment (regression within the
 * segments): the trend across a jump in the weight that is not energy (water of a creatine phase).
 * `fixed[k]` is the jump between segment k − 1 and k when it is set by hand: segments joined by a
 * fixed jump share one level after shifting the later ones by it. With one segment the result equals
 * `linearTrend` (summed in another order, so the last digit may differ). Null with fewer than two
 * points or no spread in time within any group.
 */
export function segmentedTrend(
  segments: readonly (readonly WeightPoint[])[],
  fixed?: readonly (number | null)[],
): {
  slopePerDay: number;
  slopeSePerDay: number;
  /** offsets[k]: jump between segment k − 1 and k in kg; null for k = 0 or when one of the two groups is empty. */
  offsets: (number | null)[];
} | null {
  const all = segments.flat();
  if (all.length < 2) return null;
  let origin = all[0]!.date;
  for (const p of all) if (p.date < origin) origin = p.date;
  const groupOf: number[] = [];
  const shiftOf: number[] = [];
  segments.forEach((_, k) => {
    const f = k > 0 ? (fixed?.[k] ?? null) : null;
    if (k === 0) {
      groupOf.push(0);
      shiftOf.push(0);
    } else if (f !== null) {
      groupOf.push(groupOf[k - 1]!);
      shiftOf.push(shiftOf[k - 1]! + f);
    } else {
      groupOf.push(groupOf[k - 1]! + 1);
      shiftOf.push(0);
    }
  });
  const groups = (groupOf.at(-1) ?? 0) + 1;
  const pts: { x: number; y: number }[][] = Array.from({ length: groups }, () => []);
  segments.forEach((seg, k) => {
    for (const p of seg) pts[groupOf[k]!]!.push({ x: diffDays(origin, p.date), y: p.kg - shiftOf[k]! });
  });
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
  let sse = 0;
  pts.forEach((g, i) => {
    for (const p of g) sse += (p.y - mean[i]!.y - slopePerDay * (p.x - mean[i]!.x)) ** 2;
  });
  const df = all.length - mean.filter((m) => m !== null).length - 1;
  const slopeSePerDay = df > 0 ? Math.sqrt(sse / df / den) : 0;
  const offsets = segments.map((_, k) => {
    if (k === 0) return null;
    const f = fixed?.[k] ?? null;
    if (f !== null) return f;
    const a = mean[groupOf[k - 1]!];
    const b = mean[groupOf[k]!];
    if (!a || !b) return null;
    return b.y - a.y - slopePerDay * (b.x - a.x) - shiftOf[k - 1]!;
  });
  return { slopePerDay, slopeSePerDay, offsets };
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
