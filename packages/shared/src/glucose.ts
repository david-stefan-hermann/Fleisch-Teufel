/** Glucose readings of a CGM as the server passes them on (`GET /api/glucose/recent`, `/history`). */

/**
 * Trends of a reading, in the words of the Nightscout protocol. Everything else a program sends ("NONE",
 * "NOT COMPUTABLE") is `unknown`.
 */
export const GLUCOSE_TRENDS = [
  'DoubleDown',
  'SingleDown',
  'FortyFiveDown',
  'Flat',
  'FortyFiveUp',
  'SingleUp',
  'DoubleUp',
  'unknown',
] as const;
export type GlucoseTrend = (typeof GLUCOSE_TRENDS)[number];

/** Readings measured before this are the date of a clock that was never set: they are not kept. */
export const GLUCOSE_OLDEST_AT = Date.UTC(2015, 0, 1);

/** One request for the history covers at most this much time: a year with some days to spare. */
export const GLUCOSE_HISTORY_MAX_MS = 370 * 24 * 60 * 60_000;
/** A year at one reading every 5 minutes is 105,120. With more than this the server thins them out. */
export const GLUCOSE_HISTORY_MAX_READINGS = 120_000;

/** One decimal, with the factor the iPhone app uses, so both show the same number. */
export function mgdlToMmol(mgdl: number): number {
  return Math.round(mgdl * 0.555) / 10;
}

/** A limit in mmol/l as whole mg/dl, the way readings are kept, with the same factor: 3.9 is 70, 10.0 is 180. */
export function mmolToMgdl(mmol: number): number {
  return Math.round(mmol / 0.0555);
}

export interface GlucoseReading {
  /** When it was measured, epoch ms. */
  at: number;
  mgdl: number;
  /** mmol/l, one decimal. */
  mmol: number;
  trend: GlucoseTrend;
}

/** `GET /api/glucose/recent`: the readings of the last `GLUCOSE_RECENT_MS`, oldest first. */
export interface GlucoseRecent {
  readings: GlucoseReading[];
}

/**
 * `GET /api/glucose/history?from=&to=` (epoch ms, `to` excluded): two lists of the same length, oldest first. Every value
 * is a reading as it was measured, never a mean.
 */
export interface GlucoseHistory {
  /** The first reading the account has at all; null without any. */
  first: number | null;
  /** The time of the first reading (epoch ms), then the ms from each to the next. */
  at: number[];
  mgdl: number[];
}

/** `GET /api/glucose/status`: whether an access exists, when it was made and last used (epoch ms). */
export interface GlucoseStatus {
  configured: boolean;
  createdAt: number | null;
  /** Exact to the minute; any call of the program counts, also one without a reading. */
  lastUsedAt: number | null;
}
