/**
 * The weight as a time series (plan `docs/plans/2026-11-gewichtsprognosen.md`, mockup v9): a Kalman filter
 * whose state is the level (body weight without water), the maintenance (kcal a day) and the weekday effect.
 * Logged calories move the level by (net kcal − maintenance) / 7 700; every weigh-in corrects level,
 * maintenance and weekday pattern. A forecast from day d runs the model on without weigh-ins, eating like the
 * 28 days before d, so it uses nothing after d. Shown is the trend as it goes on with the expected weigh-ins
 * (`continueTrend`); its band is checked against the person's own trend (back-test) and widened or narrowed until
 * the trend came true inside it 8 times of 10. How often it really did (`hits`) is counted with the band each forecast
 * had on its day, not with the one fitted afterwards.
 *
 * Mode `trend` is the same filter without calories (level plus a slope that drifts): the comparison under
 * "Genauigkeit".
 */
import { addDays, diffDays, type ISODate } from './dates.js';
import { creditedTrainingKcal, type Credit } from './diary.js';
import { continueTrend, exponentialTrend, type WeightPoint } from './forecast.js';
import { N } from './nutrients.js';
import { get } from './nutrition.js';
import { isCountedDay, type DailyRow } from './reports.js';
import type { WaterPhase } from './schemas.js';
import { KCAL_PER_KG_BODY_WEIGHT } from './tdee.js';
import { FIXED_JUMP_SD_KG, phaseSpan, WATER_PHASE_DEFAULTS } from './waterPhases.js';

/** One calendar day of input: its weigh-in (mean of the day) and its net kcal when the day is complete. */
export interface ModelDay {
  date: ISODate;
  kg: number | null;
  kcal: number | null;
  /** The credited training and steps already taken off `kcal`. */
  trainingKcal?: number;
}

export type ModelMode = 'kcal' | 'trend';

export interface ModelParams {
  /** Spread of a weigh-in around level plus weekday (kg). */
  obs: number;
  /** Daily drift of the level beyond the calories (kg). */
  ql: number;
  /** Daily drift of the maintenance (kcal) or, in mode `trend`, of the slope (kg a day). */
  qb: number;
  /** Daily drift of the weekday effect (kg). */
  qg: number;
}

export interface ForecastPoint {
  date: ISODate;
  /** Expected weigh-in: level plus the weekday effect. */
  kg: number;
  level: number;
  /** Uncertainty of the level (kg, one standard deviation). */
  levelSd: number;
  /** Uncertainty of a single weigh-in around the level (kg, one standard deviation). */
  obsSd: number;
  /** Maintenance (kcal) in mode `kcal`, slope (kg a day) in mode `trend`. */
  b: number;
}

export interface Calibration {
  /** Multiplier of the trend's `sd` (`continueTrend`) for its 80 % band (1.28 for a well calibrated model). */
  factor: number;
  /** Pairs of a forecast and a later day with a weigh-in checked. */
  checks: number;
  /**
   * Share of the checked trend values inside the band the forecast had on its day: its factor from the checks known by
   * then, so no forecast is judged by a band that was fitted to its own outcome. Null without checks.
   */
  hits: number | null;
  /** The same per distance; index 1 to `CHECK_DAYS`, null without checks. */
  hitsByDays: (number | null)[];
}

export interface WeightModel {
  mode: ModelMode;
  params: ModelParams;
  /** Every day from the first weigh-in of the input to its last day. */
  dates: ISODate[];
  /** Filtered level per day of `dates`. */
  level: number[];
  /** Filtered maintenance (mode `kcal`) or slope (mode `trend`) per day of `dates`. */
  b: number[];
  /** Uncertainty of `b` (one standard deviation) per day of `dates`. */
  bSd: number[];
  /** Where `b` starts: the formula, without one the first eating (mode `kcal`); 0 in mode `trend`. */
  start: number;
  /** First day with a forecast (`FIRST_FORECAST_DAYS` after the first weigh-in). */
  firstForecast: ISODate;
  /** The forecast made on `date` for it and the `days` after it; null where the model makes none. */
  forecast: (date: ISODate, days: number) => ForecastPoint[] | null;
  /** What a forecast made on `date` assumes for the days after it: the last `EAT_DAYS` logged days. */
  eatingAt: (date: ISODate) => { mean: number; sd: number } | null;
  calibration: Calibration;
}

/** Days of logged calories averaged for forgotten days and for the eating after a forecast's day. */
export const EAT_DAYS = 28;
/** A run of days without complete entries this long or longer is a gap (holiday), not forgetting. */
export const GAP_DAYS = 3;
/** How far a day inside a gap may be off the maintenance (kcal). */
export const MISSING_SD = 600;
/** Days after the first weigh-in before the first forecast (each weekday seen a few times). */
export const FIRST_FORECAST_DAYS = 21;
/** A day whose last weigh-in is older than this has no forecast. */
export const MAX_WEIGH_AGE_DAYS = 14;
/** Days the parameters are fitted on and the back-test looks at. */
export const FIT_DAYS = 180;
/** Distances (days) the back-test checks. */
export const CHECK_DAYS = 14;
/** More days than this between two weigh-ins and the model starts anew at the later one (`modelStart`). */
export const MODEL_GAP_DAYS = 60;
/**
 * The model looks back a year at most: what was before moves today's maintenance by less than its uncertainty (3 kcal on
 * average, at most 12, in simulations), but would have to be read from the device every time.
 */
export const MODEL_MAX_DAYS = 365;
/** z of the 80 % band of a normal distribution. */
export const BAND_Z = 1.28;
const MIN_CHECKS = 20;
/** Starting uncertainty of the maintenance (kcal). */
const START_SD = 250;

const GRID: Record<ModelMode, Record<keyof ModelParams, number[]>> = {
  kcal: { obs: [0.2, 0.3, 0.4, 0.5], ql: [0.01, 0.02, 0.03], qb: [2, 5, 10, 20], qg: [0.005, 0.02, 0.05] },
  trend: {
    obs: [0.2, 0.3, 0.4, 0.5],
    ql: [0.01, 0.02, 0.03, 0.05],
    qb: [0.0005, 0.001, 0.003, 0.01],
    qg: [0.005, 0.02, 0.05],
  },
};

/**
 * The weigh-in the model starts at: the first one after the last gap of more than `MODEL_GAP_DAYS` without a
 * weigh-in, so a body and a diary of years ago say nothing about today; without such a gap the first one of
 * all, at most `MODEL_MAX_DAYS` ago. Any order; weigh-ins after `today` do not count. Null without one.
 */
export function modelStart(weights: readonly WeightPoint[], today: ISODate): WeightPoint | null {
  const earliest = addDays(today, -MODEL_MAX_DAYS);
  const sorted = weights
    .filter((w) => w.date >= earliest && w.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const gap = sorted.findLastIndex((w, i) => i > 0 && diffDays(sorted[i - 1]!.date, w.date) > MODEL_GAP_DAYS);
  const start = sorted[Math.max(0, gap)];
  return start ? { date: start.date, kg: start.kg } : null;
}

/** The input of the model: weigh-ins (mean per day) and net kcal of the days that count (`isCountedDay`), from `from` to `to`. */
export function modelDays(params: {
  rows: readonly DailyRow[];
  weights: readonly WeightPoint[];
  from: ISODate;
  to: ISODate;
  credit: Credit;
  /** The person's goal is losing weight (`isLosing`): the rows then need the targets of their days. */
  losing: boolean;
}): ModelDay[] {
  const opts = {
    creditExercise: params.credit.exercise,
    creditSteps: params.credit.steps,
    losing: params.losing,
    today: params.to,
  };
  const sums = new Map<ISODate, { kg: number; n: number }>();
  for (const w of params.weights) {
    if (w.date < params.from || w.date > params.to) continue;
    const s = sums.get(w.date) ?? { kg: 0, n: 0 };
    s.kg += w.kg;
    s.n++;
    sums.set(w.date, s);
  }
  const rows = new Map(params.rows.map((r) => [r.date, r]));
  const out: ModelDay[] = [];
  for (let d = params.from; d <= params.to; d = addDays(d, 1)) {
    const r = rows.get(d);
    const s = sums.get(d);
    const complete = r && isCountedDay(r, opts) ? r : null;
    const trainingKcal = complete
      ? creditedTrainingKcal(complete.exerciseKcal, complete.stepsKcal, params.credit)
      : 0;
    out.push({
      date: d,
      kg: s ? s.kg / s.n : null,
      kcal: complete ? get(complete.nutrients, N.kcal) - trainingKcal : null,
      trainingKcal,
    });
  }
  return out;
}

// ---------- 8 × 8 Kalman algebra on flat arrays: state [level, b, g1..g6] ----------
const K = 8;
type Vec = Float64Array;
type Mat = Float64Array;

/** How the level moves with `b` in a day: by the slope, by the maintenance not eaten, or not at all. */
const PER_DAY = { trend: 1, kcal: -1 / KCAL_PER_KG_BODY_WEIGHT, free: 0 } as const;

const tmp = new Float64Array(K * K);
/**
 * One day on: the level moves by `f` · b + c0, b stays, the weekday effects rotate (the new first one is
 * minus the sum of the six); P ← F P Fᵀ + diag(q0, qb², qg², 0, …). F is nearly empty, so its products are
 * written out: the fit runs this some 40 000 times.
 */
function predict(x: Vec, P: Mat, f: number, c0: number, q0: number, qb2: number, qg2: number): void {
  let g = 0;
  for (let k = 2; k < K; k++) g -= x[k]!;
  x[0] = x[0]! + f * x[1]! + c0;
  for (let k = K - 1; k > 2; k--) x[k] = x[k - 1]!;
  x[2] = g;
  // tmp = F P
  for (let j = 0; j < K; j++) {
    tmp[j] = P[j]! + f * P[K + j]!;
    tmp[K + j] = P[K + j]!;
    let s = 0;
    for (let k = 2; k < K; k++) s -= P[k * K + j]!;
    tmp[2 * K + j] = s;
    for (let i = 3; i < K; i++) tmp[i * K + j] = P[(i - 1) * K + j]!;
  }
  // P = tmp Fᵀ
  for (let r = 0; r < K * K; r += K) {
    P[r] = tmp[r]! + f * tmp[r + 1]!;
    P[r + 1] = tmp[r + 1]!;
    let s = 0;
    for (let k = 2; k < K; k++) s -= tmp[r + k]!;
    P[r + 2] = s;
    for (let j = 3; j < K; j++) P[r + j] = tmp[r + j - 1]!;
  }
  P[0]! += q0;
  P[K + 1]! += qb2;
  P[2 * K + 2]! += qg2;
}

const PZ = new Float64Array(K);
/** Weigh-in y = level + g1. Returns the log-likelihood term. */
function update(x: Vec, P: Mat, y: number, obs2: number): number {
  const S = P[0]! + 2 * P[2]! + P[2 * K + 2]! + obs2;
  const v = y - (x[0]! + x[2]!);
  for (let i = 0; i < K; i++) PZ[i] = P[i * K]! + P[i * K + 2]!;
  for (let i = 0; i < K; i++) x[i]! += (PZ[i]! / S) * v;
  for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) P[i * K + j]! -= (PZ[i]! * PZ[j]!) / S;
  return -0.5 * (Math.log(S) + (v * v) / S);
}

/** Mean square of the seven weekday effects in the state. */
function weekdayVar(x: Vec): number {
  let sum = 0;
  let sq = 0;
  for (let j = 2; j < K; j++) {
    sum += x[j]!;
    sq += x[j]! ** 2;
  }
  return (sq + sum * sum) / 7;
}
/** The weekday block holds the effects of the coming days in turn: g1 is always the current day's. */
function initialState(level: number, b: number, bSd: number): { x: Vec; P: Mat } {
  const x = new Float64Array(K);
  x[0] = level;
  x[1] = b;
  const P = new Float64Array(K * K);
  P[0] = 1;
  P[K + 1] = bSd * bSd;
  for (let j = 2; j < K; j++) P[j * K + j] = 0.4 ** 2;
  return { x, P };
}

/**
 * The filter, its fitted parameters, forecasts and back-test. Null without at least two weigh-ins. `days` must be
 * contiguous and ascending (one per calendar day); `startMaintenance` is the formula value (mode `kcal`).
 */
export function buildWeightModel(params: {
  days: readonly ModelDay[];
  mode: ModelMode;
  startMaintenance?: number;
  /** Fixed parameters instead of the fit (tests). */
  params?: ModelParams;
  /**
   * Creatine phases: on their days the level may jump (the water, `WATER_PHASE_DEFAULTS` or the
   * phase's `offsetKg`) and the back-test skips pairs across their spans.
   */
  phases?: readonly WaterPhase[];
}): WeightModel | null {
  const { mode } = params;
  const phases = params.phases ?? [];
  /** The jump of the level from `date` to the next day: mean and extra variance, or null. */
  const jumpOn = (date: ISODate): { kg: number; var: number } | null => {
    for (const ph of phases) {
      if (date < ph.start || date > phaseSpan(ph).lastDay) continue;
      const d = WATER_PHASE_DEFAULTS[ph.kind];
      return ph.offsetKg === null
        ? { kg: d.jumpKg / ph.days, var: d.jumpSdKg ** 2 / ph.days }
        : { kg: ph.offsetKg / ph.days, var: FIXED_JUMP_SD_KG ** 2 / ph.days };
    }
    return null;
  };
  const applyJump = (x: Vec, P: Mat, j: { kg: number; var: number } | null) => {
    if (!j) return;
    x[0]! += j.kg;
    P[0]! += j.var;
  };
  /** Whether a forecast from day `a` checked on day `b` crosses the span of a phase. */
  const crossesPhase = (a: ISODate, b: ISODate) =>
    phases.some((ph) => {
      const span = phaseSpan(ph);
      return a <= span.to && b >= span.from;
    });
  const firstIdx = params.days.findIndex((d) => d.kg !== null);
  if (firstIdx < 0 || params.days.filter((d) => d.kg !== null).length < 2) return null;
  const days = params.days.slice(firstIdx);
  const n = days.length;
  const dates = days.map((d) => d.date);
  const kcal = days.map((d) => d.kcal);
  const kg = days.map((d) => d.kg);
  const jumps = dates.map(jumpOn);

  // Eating up to day i: mean and spread of the last EAT_DAYS logged days.
  const eating: ({ mean: number; sd: number } | null)[] = new Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    let s2 = 0;
    let m = 0;
    for (let k = i; k > i - EAT_DAYS && k >= 0; k--) {
      const v = kcal[k];
      if (v == null) continue;
      s += v;
      s2 += v * v;
      m++;
    }
    eating[i] = m ? { mean: s / m, sd: Math.sqrt(Math.max(0, s2 / m - (s / m) ** 2)) } : null;
  }
  // A forgotten day (inside a run shorter than GAP_DAYS) counts with the eating so far.
  const fill: ({ mean: number; sd: number } | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n;) {
    if (kcal[i] != null) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < n && kcal[j + 1] == null) j++;
    if (j - i + 1 < GAP_DAYS) for (let k = i; k <= j; k++) fill[k] = eating[k] ?? null;
    i = j + 1;
  }

  const start = (): number => {
    if (mode === 'trend') return 0;
    if (params.startMaintenance !== undefined) return params.startMaintenance;
    const first = eating.find((e) => e !== null);
    return first?.mean ?? 2000;
  };

  /** Transition from day i to i + 1 with what was eaten on day i, plus the water of a phase. */
  function step(x: Vec, P: Mat, i: number, p: ModelParams): void {
    predictDay(x, P, i, p);
    applyJump(x, P, jumps[i]!);
  }

  function predictDay(x: Vec, P: Mat, i: number, p: ModelParams): void {
    if (mode === 'trend') return predict(x, P, PER_DAY.trend, 0, p.ql ** 2, p.qb ** 2, p.qg ** 2);
    const logged = kcal[i];
    const f = logged == null ? fill[i] : null;
    if (logged != null)
      return predict(x, P, PER_DAY.kcal, logged / KCAL_PER_KG_BODY_WEIGHT, p.ql ** 2, p.qb ** 2, p.qg ** 2);
    if (f)
      return predict(
        x,
        P,
        PER_DAY.kcal,
        f.mean / KCAL_PER_KG_BODY_WEIGHT,
        p.ql ** 2 + (f.sd / KCAL_PER_KG_BODY_WEIGHT) ** 2,
        p.qb ** 2,
        p.qg ** 2,
      );
    predict(
      x,
      P,
      PER_DAY.free,
      0,
      p.ql ** 2 + (MISSING_SD / KCAL_PER_KG_BODY_WEIGHT) ** 2,
      p.qb ** 2,
      p.qg ** 2,
    );
  }

  /** Runs the filter from day `from`; keeps the states when `keep`. */
  function run(p: ModelParams, from: number, keep: boolean) {
    const found = kg.findIndex((v, i) => i >= from && v !== null);
    const first = found < 0 ? 0 : found;
    const { x, P } = initialState(kg[first]!, start(), mode === 'kcal' ? START_SD : 0.05);
    const states: { x: Vec; P: Mat }[] = [];
    let ll = 0;
    for (let i = first; i < n; i++) {
      if (i > first) step(x, P, i - 1, p);
      const y = kg[i];
      if (y != null) {
        const term = update(x, P, y, p.obs ** 2);
        if (i > first + 14) ll += term;
      }
      if (keep) states[i] = { x: x.slice(), P: P.slice() };
    }
    return { ll, states };
  }

  function fit(): ModelParams {
    const fitFrom = Math.max(0, n - FIT_DAYS - 30);
    const G = GRID[mode];
    let best: { ll: number; p: ModelParams } | null = null;
    for (const obs of G.obs)
      for (const ql of G.ql)
        for (const qb of G.qb)
          for (const qg of G.qg) {
            const p = { obs, ql, qb, qg };
            const { ll } = run(p, fitFrom, false);
            if (!best || ll > best.ll) best = { ll, p };
          }
    return best!.p;
  }

  // Maximum likelihood on the grid, over the last FIT_DAYS (plus a month to settle).
  const P0 = params.params ?? fit();
  const { states } = run(P0, 0, true);

  const lastWeigh: number[] = new Array(n);
  for (let i = 0, last = -1; i < n; i++) {
    if (kg[i] != null) last = i;
    lastWeigh[i] = last;
  }
  const firstForecast = Math.min(n - 1, FIRST_FORECAST_DAYS);
  const index = (date: ISODate) => diffDays(dates[0]!, date);

  /** Runs the state of day `i` on for `h` days without weigh-ins; `visit` sees each day, 0 the day itself. */
  function project(i: number, h: number, visit: (k: number, x: Vec, P: Mat, gVar: number) => void): boolean {
    if (i < firstForecast || i >= n || i - lastWeigh[i]! > MAX_WEIGH_AGE_DAYS) return false;
    const s = states[i]!;
    const x = s.x.slice();
    const P = s.P.slice();
    const gVar = weekdayVar(x);
    const eat = mode === 'kcal' ? eating[i] : null;
    const qb2 = P0.qb ** 2;
    const qg2 = P0.qg ** 2;
    visit(0, x, P, gVar);
    for (let k = 1; k <= h; k++) {
      if (mode === 'trend') predict(x, P, PER_DAY.trend, 0, P0.ql ** 2, qb2, qg2);
      else if (eat)
        predict(
          x,
          P,
          PER_DAY.kcal,
          eat.mean / KCAL_PER_KG_BODY_WEIGHT,
          P0.ql ** 2 + (eat.sd / KCAL_PER_KG_BODY_WEIGHT) ** 2,
          qb2,
          qg2,
        );
      else predict(x, P, PER_DAY.free, 0, P0.ql ** 2 + (MISSING_SD / KCAL_PER_KG_BODY_WEIGHT) ** 2, qb2, qg2);
      const j = i + k - 1;
      applyJump(x, P, j < n ? jumps[j]! : jumpOn(addDays(dates[i]!, k - 1)));
      visit(k, x, P, gVar);
    }
    return true;
  }
  const obsSdOf = (P: Mat, gVar: number) => Math.sqrt(P[0]! + P0.obs ** 2 + gVar);

  function forecastAt(i: number, h: number): ForecastPoint[] | null {
    const pts: ForecastPoint[] = [];
    const made = project(i, h, (k, x, P, gVar) =>
      pts.push({
        date: addDays(dates[i]!, k),
        kg: x[0]! + x[2]!,
        level: x[0]!,
        levelSd: Math.sqrt(P[0]!),
        obsSd: obsSdOf(P, gVar),
        b: x[1]!,
      }),
    );
    if (!made) return null;
    return pts;
  }

  /**
   * Back-test of what the chart draws: on every day with a weigh-in 1 to `CHECK_DAYS` after each day of the last
   * `FIT_DAYS`, the trend as it came against the trend that day's forecast went on with (`continueTrend`).
   */
  function backTest(): Calibration {
    /** Each check: the day of the forecast, the days to the day it is about, the miss in units of `sd`. */
    const checked: { i: number; h: number; z: number }[] = [];
    // The last point of the trend up to each day.
    const trend: WeightPoint[] = new Array(n);
    const points = exponentialTrend(
      dates.flatMap((date, i) => (kg[i] == null ? [] : [{ date, kg: kg[i]! }])),
    );
    for (let i = 0, k = 0; i < n; i++) {
      if (points[k + 1]?.date === dates[i]) k++;
      trend[i] = points[k]!;
    }
    for (let i = Math.max(firstForecast, n - 1 - FIT_DAYS); i < n - 1; i++) {
      const made = forecastAt(i, Math.min(CHECK_DAYS, n - 1 - i));
      if (!made) continue;
      continueTrend(trend[i]!, made).forEach((p, h) => {
        if (h === 0 || kg[i + h] == null || crossesPhase(dates[i]!, dates[i + h]!)) return;
        checked.push({ i, h, z: Math.abs(trend[i + h]!.kg - p.kg) / p.sd });
      });
    }
    // Day by day: the checks decided by then set the band of that day's forecasts.
    const decided = [...checked].sort((a, b) => a.i + a.h - (b.i + b.h));
    const known: number[] = [];
    const factorNow = () =>
      known.length >= MIN_CHECKS ? known[Math.floor(0.8 * (known.length - 1))]! : BAND_Z;
    const learn = (until: number) => {
      while (decided[0] && decided[0].i + decided[0].h <= until) {
        const { z } = decided.shift()!;
        const at = known.findIndex((v) => v > z);
        known.splice(at < 0 ? known.length : at, 0, z);
      }
    };
    const tally = Array.from({ length: CHECK_DAYS + 1 }, () => ({ n: 0, inside: 0 }));
    for (const { i, h, z } of checked) {
      learn(i);
      const inside = z <= factorNow() ? 1 : 0;
      for (const t of [tally[0]!, tally[h]!]) {
        t.n++;
        t.inside += inside;
      }
    }
    learn(n);
    const share = (t: { n: number; inside: number }) => (t.n ? t.inside / t.n : null);
    return {
      factor: factorNow(),
      checks: checked.length,
      hits: share(tally[0]!),
      hitsByDays: tally.map((t, h) => (h === 0 ? null : share(t))),
    };
  }
  let calibration: Calibration | undefined;

  return {
    mode,
    params: P0,
    dates,
    start: start(),
    level: states.map((s) => s.x[0]!),
    b: states.map((s) => s.x[1]!),
    bSd: states.map((s) => Math.sqrt(s.P[K + 1]!)),
    firstForecast: dates[firstForecast]!,
    forecast: (date, h) => forecastAt(index(date), h),
    eatingAt: (date) => {
      const i = index(date);
      return i >= 0 && i < n ? eating[i]! : null;
    },
    /** Run on first use: only the forecast chart needs it. */
    get calibration() {
      return (calibration ??= backTest());
    },
  };
}
