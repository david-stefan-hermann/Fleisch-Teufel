/** Glucose readings of a CGM as the server passes them on (`GET /api/glucose/recent`). */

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

/** The server keeps readings this long and never answers an older one. */
export const GLUCOSE_KEEP_MS = 24 * 60 * 60_000;

/** One decimal, with the factor the iPhone app uses, so both show the same number. */
export function mgdlToMmol(mgdl: number): number {
  return Math.round(mgdl * 0.555) / 10;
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

/** `GET /api/glucose/status`: whether an access exists, when it was made and last used (epoch ms). */
export interface GlucoseStatus {
  configured: boolean;
  createdAt: number | null;
  /** Exact to the minute; any call of the program counts, also one without a reading. */
  lastUsedAt: number | null;
}
