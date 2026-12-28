/**
 * The glucose row the app suggests from the readings of the sensor (rules from version 8). The rules are those of
 * `docs/bolus-regeln.md`, section "Version 8"; every number of them comes from `BolusRules`. Pure and without memory:
 * the same readings at the same time always give the same row. The person confirms a row, never this function.
 */
import { BOLUS_RULES, type BolusGlucose, type BolusRules } from './bolus.js';
import { mgdlToMmol, type GlucoseTrend } from './glucose.js';

const MIN = 60_000;

/** A reading as much as the rules need. */
export interface GlucoseSample {
  /** When it was measured, epoch ms. */
  at: number;
  mgdl: number;
}

/** Why no row is suggested, by the key of the rule that says so. */
export type BolusNoRow = 'hoechstalter_min' | 'trend_unbekannt';

/** What the app says instead of a suggestion (`docs/bolus-regeln.md`, "Texte in der App"). */
export const BOLUS_NO_ROW_TEXT: Record<BolusNoRow, string> = {
  hoechstalter_min: 'kein aktueller Wert, Zeile selbst wählen',
  trend_unbekannt: 'kein Trend, Zeile selbst wählen',
};

export interface BolusPreselection<S extends GlucoseSample = GlucoseSample> {
  row: BolusGlucose | null;
  /** Set exactly when the rules suggest rows and there is none now. */
  reason: BolusNoRow | null;
  /** The last reading while it is not too old. */
  reading: S | null;
  /** Whether it falls by the rules; null without a trend. */
  falling: boolean | null;
}

/** Clocks differ by seconds: a reading further ahead than this has a wrong time and is left out. No rule value. */
const AHEAD_MS = MIN;

/** How far back readings matter: the trend window before a last reading that is just not too old. */
export const GLUCOSE_RECENT_MS =
  Math.max(
    ...BOLUS_RULES.map((r) => (r.vorwahl ? r.vorwahl.trend_fenster_min + r.vorwahl.hoechstalter_min : 0)),
  ) * MIN;

/** Slope of the regression line in mg/dl per minute. */
function slope(samples: readonly GlucoseSample[]): number {
  const t0 = samples[0]!.at;
  const xs = samples.map((s) => (s.at - t0) / MIN);
  const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const mx = mean(xs);
  const my = mean(samples.map((s) => s.mgdl));
  let num = 0;
  let den = 0;
  samples.forEach((s, i) => {
    num += (xs[i]! - mx) * (s.mgdl - my);
    den += (xs[i]! - mx) ** 2;
  });
  return num / den;
}

/** The row for `now` (epoch ms, the clock of the readings); readings in any order. */
export function bolusPreselect<S extends GlucoseSample>(
  readings: readonly S[],
  now: number,
  rules: BolusRules,
): BolusPreselection<S> {
  const v = rules.vorwahl;
  if (!v) return { row: null, reason: null, reading: null, falling: null };
  const byTime = new Map(readings.filter((r) => r.at <= now + AHEAD_MS).map((r) => [r.at, r]));
  const sorted = [...byTime.values()].sort((a, b) => a.at - b.at);
  const last = sorted.at(-1);
  if (!last || now - last.at > v.hoechstalter_min * MIN)
    return { row: null, reason: 'hoechstalter_min', reading: null, falling: null };

  const value = mgdlToMmol(last.mgdl);
  const isLow = value < rules.glucose.lowMmol;
  const samples = sorted.filter((r) => last.at - r.at <= v.trend_fenster_min * MIN);
  const known =
    samples.length >= v.trend_mindestwerte && last.at - samples[0]!.at >= v.trend_mindestspanne_min * MIN;
  if (!known)
    return isLow
      ? { row: 'low', reason: null, reading: last, falling: null }
      : { row: null, reason: 'trend_unbekannt', reading: last, falling: null };

  const rate = slope(samples);
  // Rounded like every value before it is compared: exactly 1.0 mg/dl per minute is 1.7 mmol/l in 30 minutes.
  const change = mgdlToMmol(rate * 30);
  const step = slope(samples.slice(-2));
  const falling = change <= -v.fallend_ab || step <= -v.knick_ab;
  // Falling at any pace counts for the look ahead; a rise never does.
  const ageMin = Math.max(0, now - last.at) / MIN;
  const ahead = mgdlToMmol(last.mgdl + Math.min(0, rate) * (v.vorausschau_min + ageMin));

  const { steadyFromMmol, highFromMmol = Infinity } = rules.glucose;
  const fits: Record<BolusGlucose, boolean> = {
    low: isLow || ahead < v.vorausschau_unter,
    falling: falling || value < steadyFromMmol,
    high: value > highFromMmol,
    steady: true,
  };
  return { row: v.vorrang.find((r) => fits[r])!, reason: null, reading: last, falling };
}

const DOWN: readonly GlucoseTrend[] = ['FortyFiveDown', 'SingleDown', 'DoubleDown'];

/**
 * The arrow to show beside the value: the phone's own, unless it contradicts `falling` (the trend the row was
 * chosen by). No computed trend, no arrow.
 */
export function shownTrend(phone: GlucoseTrend, falling: boolean | null): GlucoseTrend {
  if (falling === null) return 'unknown';
  if (falling) return DOWN.includes(phone) ? phone : 'FortyFiveDown';
  return DOWN.includes(phone) ? 'Flat' : phone;
}
