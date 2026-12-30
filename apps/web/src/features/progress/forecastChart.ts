import {
  addDays,
  continueTrend,
  dailyTrend,
  dateRange,
  diffDays,
  EAT_DAYS,
  phaseSpan,
  type Calibration,
  type DayKcal,
  type ForecastPoint,
  type ISODate,
  type ModelDay,
  type WaterPhase,
  type WeightModel,
  type WeightPoint,
} from '@ft/shared';
import { kcalRange, type KcalBarVerdict } from '@/lib/kcalChart';

/** Days today's forecast reaches ahead: a week for the 7-day view, else two weeks. */
export function aheadDaysFor(periodDays: number): number {
  return periodDays <= 7 ? 7 : 14;
}

/** A value on the day axis: `i` counts days from the first day of the chart. */
export interface DayValue {
  i: number;
  kg: number;
}

export interface ForecastChartModel {
  /** Every day from the first day of the period the model covers to today. */
  dates: ISODate[];
  aheadDays: number;
  weights: DayValue[];
  /** The trend line (`dailyTrend`) per day of `dates`, before them the day that leads the line in. */
  trend: DayValue[];
  /** The points of the trend, one per weigh-in (`exponentialTrend`). */
  trendPoints: readonly WeightPoint[];
  /** What was eaten on every logged day, with its verdict. */
  kcal: { i: number; kcal: number; verdict: KcalBarVerdict }[];
  budget: { i: number; kcal: number }[];
  /**
   * Learned maintenance per day plus the credited training of the `EAT_DAYS` before it on average: the bars and the
   * budget hold the training too. Like `trend` with the day before `dates`.
   */
  maintenance: { i: number; kcal: number }[];
  /** That average per day of `dates`. */
  training: number[];
  /** First index that can be chosen (the first day with a forecast). */
  firstChoice: number;
  /** Stable for the period (does not move while another day is chosen). */
  yRange: [number, number];
  kcalRange: [number, number];
  kcalStep: number;
  calibration: Calibration;
  trendCalibration: Calibration | null;
  models: { kcal: WeightModel; trend: WeightModel | null };
  /** Days creatine phases leave out, as index ranges (clipped to the chart, ahead days included). */
  regions: { from: number; to: number }[];
}

export interface CurvePoint extends ForecastPoint {
  i: number;
  /** Where the trend line goes on (`continueTrend`) and its 80 % band after the back-test. */
  trend: number;
  lo: number;
  hi: number;
}

export interface DayView {
  index: number;
  date: ISODate;
  /**
   * The trend as it was known on the day: up to its last weigh-in, held from there to the day, where the forecast
   * begins. `after`: how it went on from that weigh-in (empty when nothing was weighed since).
   */
  before: DayValue[];
  after: DayValue[];
  /** Forecast of the chosen day, from the trend line past the last day of the chart; empty when the day has none. */
  curve: CurvePoint[];
  /** The same without calories. */
  plain: CurvePoint[];
  weighed: number | null;
  trend: number | null;
  maintenance: number | null;
  /** What was eaten a day in the `EAT_DAYS` up to the day, training included. */
  eaten: number | null;
  /** On the last day: the trend and its 80 % band. */
  end: { date: ISODate; trend: number; band: [number, number] } | null;
  plainEnd: number | null;
}

/**
 * Everything the forecast chart draws that does not depend on the chosen day. Null while no day of the
 * period has a forecast (the page then says so).
 */
export function forecastChartModel(params: {
  models: { kcal: WeightModel; trend: WeightModel | null } | null;
  days: readonly ModelDay[];
  from: ISODate;
  today: ISODate;
  aheadDays: number;
  phases?: readonly WaterPhase[];
  /** The trend over all weigh-ins (`exponentialTrend`), the one the figures of the page show. */
  trend: readonly WeightPoint[];
  /** What the kcal strip draws; the days outside the chart are left out. */
  kcal?: { days: readonly DayKcal[]; budgets: readonly { date: ISODate; budget: number }[] };
}): ForecastChartModel | null {
  const { models, today, aheadDays } = params;
  if (!models) return null;
  const m = models.kcal;
  const from = m.dates[0]! > params.from ? m.dates[0]! : params.from;
  if (from > today) return null;
  const dates = dateRange(from, today);
  let firstChoice = -1;
  for (let i = 0; i < dates.length && firstChoice < 0; i++) if (m.forecast(dates[i]!, 0)) firstChoice = i;
  if (firstChoice < 0) return null;
  const index = (d: ISODate) => diffDays(from, d);
  const at = (d: ISODate) => diffDays(m.dates[0]!, d);
  const days = params.days.filter((d) => d.date >= from && d.date <= today);
  const weights = days.flatMap((d) => (d.kg === null ? [] : [{ i: index(d.date), kg: d.kg }]));
  const trend = dailyTrend(params.trend, addDays(from, -1), today).map((p) => ({
    i: index(p.date),
    kg: p.kg,
  }));
  const trainingOn = creditedTraining(params.days);
  // The day before the chart leads the line in from the edge.
  const maintenance = [addDays(from, -1), ...dates].flatMap((d) => {
    const b = m.b[at(d)];
    return b === undefined ? [] : [{ i: index(d), kcal: b + trainingOn(d) }];
  });
  const shown = <T extends { date: ISODate }>(list: readonly T[] | undefined) =>
    (list ?? []).filter((d) => d.date >= from && d.date <= today);
  const kcal = shown(params.kcal?.days).map((d) => ({
    i: index(d.date),
    kcal: d.kcal,
    verdict: d.verdict ?? ('none' as const),
  }));
  const budget = shown(params.kcal?.budgets).map((d) => ({ i: index(d.date), kcal: d.budget }));

  const values = [...weights.map((w) => w.kg), ...trend.map((l) => l.kg)];
  for (const p of trendCurve(
    m,
    today,
    aheadDays,
    params.trend.findLast((p) => p.date <= today),
  ))
    values.push(p.lo, p.hi);
  const scale = kcalRange([
    ...[...kcal, ...budget, ...maintenance].map((k) => k.kcal),
    (m.eatingAt(today)?.mean ?? 0) + trainingOn(today),
  ]);
  return {
    dates,
    aheadDays,
    weights,
    trend,
    trendPoints: params.trend,
    kcal,
    budget,
    maintenance,
    training: dates.map(trainingOn),
    firstChoice,
    yRange: niceRange(values),
    kcalRange: scale.range,
    kcalStep: scale.step,
    calibration: m.calibration,
    trendCalibration: models.trend?.calibration ?? null,
    models,
    regions: (params.phases ?? [])
      .map(phaseSpan)
      .map((span) => ({
        from: Math.max(0, index(span.from)),
        to: Math.min(dates.length - 1 + aheadDays, index(span.to)),
      }))
      .filter((r) => r.from <= r.to),
  };
}

/** The credited training a day on average over the complete days of the `EAT_DAYS` up to a day. */
function creditedTraining(days: readonly ModelDay[]): (date: ISODate) => number {
  const at = new Map(days.map((d, k) => [d.date, k]));
  return (date) => {
    const k = at.get(date);
    if (k === undefined) return 0;
    const known = days.slice(Math.max(0, k - EAT_DAYS + 1), k + 1).filter((d) => d.kcal !== null);
    return known.length ? known.reduce((s, d) => s + (d.trainingKcal ?? 0), 0) / known.length : 0;
  };
}

/** The forecast made on `date` as the trend line goes on after its last point `last`. */
function trendCurve(
  model: WeightModel | null,
  date: ISODate,
  days: number,
  last: WeightPoint | undefined,
): Omit<CurvePoint, 'i'>[] {
  const points = last && model?.forecast(date, days);
  if (!points) return [];
  const line = continueTrend(last, points);
  return points.map((p, k) => {
    const { kg, sd } = line[k]!;
    const half = model!.calibration.factor * sd;
    return { ...p, trend: kg, lo: kg - half, hi: kg + half };
  });
}

/** The chosen day: its forecast up to the right edge (today plus `aheadDays`) and the legend values. */
export function dayView(model: ForecastChartModel, index: number): DayView {
  const last = model.dates.length - 1;
  const i0 = Math.max(model.firstChoice, Math.min(last, index));
  const date = model.dates[i0]!;
  const days = last + model.aheadDays - i0;
  const start = model.trendPoints.findLast((p) => p.date <= date);
  // One day more than the chart has: the curve runs out of its right edge.
  const curveOf = (m: WeightModel | null) =>
    trendCurve(m, date, days + 1, start).map((p, k) => ({ ...p, i: i0 + k }));
  const curve = curveOf(model.models.kcal);
  const plain = curveOf(model.models.trend);
  const e = curve[days];
  const known = start ? i0 - diffDays(start.date, date) : -Infinity;
  const weighedSince = model.trendPoints.some((p) => p.date > date);
  const before = model.trend.filter((t) => t.i <= known);
  if (start && known < i0) {
    if (before.length === 0) before.push({ i: model.trend[0]!.i, kg: start.kg });
    before.push({ i: i0, kg: start.kg });
  }
  const eating = model.models.kcal.eatingAt(date);
  return {
    index: i0,
    date,
    before,
    after: weighedSince ? model.trend.filter((t) => t.i >= known) : [],
    curve,
    plain,
    weighed: model.weights.find((w) => w.i === i0)?.kg ?? null,
    trend: start?.kg ?? null,
    maintenance: curve.length ? model.maintenance.find((m) => m.i === i0)!.kcal : null,
    eaten: eating && eating.mean + model.training[i0]!,
    end: e
      ? {
          date: addDays(date, days),
          trend: e.trend,
          band: [e.lo, e.hi],
        }
      : null,
    plainEnd: plain[days]?.trend ?? null,
  };
}

/** Rounded outward with a little air, at least 1 kg high. */
export function niceRange(values: readonly number[]): [number, number] {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (!Number.isFinite(lo)) return [0, 1];
  const pad = Math.max((hi - lo) * 0.08, 0.2);
  lo -= pad;
  hi += pad;
  if (hi - lo < 1) {
    const mid = (lo + hi) / 2;
    lo = mid - 0.5;
    hi = mid + 0.5;
  }
  const step = tickStep(hi - lo);
  return [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
}

/** Grid step for a kg span: about four lines. */
export function tickStep(span: number): number {
  return span > 8 ? 2 : span > 3 ? 1 : 0.5;
}

/**
 * A smooth curve through the points (cubic Bézier segments), not connected dots. It never leaves the range between
 * two neighbours, so a line shows no value the figures do not have.
 */
export function curvePath(points: readonly (readonly [number, number])[]): string {
  const P = points;
  if (P.length === 0) return '';
  const f = (v: number) => v.toFixed(1);
  const slope = (k: number) => (P[k + 1]![1] - P[k]![1]) / (P[k + 1]![0] - P[k]![0]);
  // The slope at a point: that between its neighbours, flat at a turn, never over three times the flatter side.
  const at = P.map((p, k) => {
    if (k === 0 || k === P.length - 1) return P.length < 2 ? 0 : slope(k === 0 ? 0 : k - 1);
    const [a, b] = [slope(k - 1), slope(k)];
    if (a * b <= 0) return 0;
    const m = (P[k + 1]![1] - P[k - 1]![1]) / (P[k + 1]![0] - P[k - 1]![0]);
    return Math.sign(m) * Math.min(Math.abs(m), 3 * Math.abs(a), 3 * Math.abs(b));
  });
  let d = `M${f(P[0]![0])},${f(P[0]![1])}`;
  if (P.length === 2) return `${d}L${f(P[1]![0])},${f(P[1]![1])}`;
  for (let k = 0; k < P.length - 1; k++) {
    const [[x1, y1], [x2, y2]] = [P[k]!, P[k + 1]!];
    const third = (x2 - x1) / 3;
    d += `C${f(x1 + third)},${f(y1 + at[k]! * third)} ${f(x2 - third)},${f(y2 - at[k + 1]! * third)} ${f(x2)},${f(y2)}`;
  }
  return d;
}
