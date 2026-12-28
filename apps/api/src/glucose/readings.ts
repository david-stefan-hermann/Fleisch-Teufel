/** What a program sends by the Nightscout API, turned into readings and times (pure, tolerant). */
import { GLUCOSE_KEEP_MS, GLUCOSE_TRENDS, type GlucoseTrend } from '@ft/shared';
import { failureCause, log } from '../log.js';

/** The range the sending app itself limits its values to; outside it stands an error code, not a value. */
const MIN_MGDL = 39;
const MAX_MGDL = 600;
/** A phone's clock may run ahead this much (as in the sync). */
const CLOCK_TOLERANCE_MS = 5 * 60_000;

export interface NewReading {
  measuredAt: number;
  mgdl: number;
  trend: GlucoseTrend;
}

const trendOf = (direction: unknown): GlucoseTrend =>
  GLUCOSE_TRENDS.find((t) => t === direction) ?? 'unknown';

/**
 * The readings to store, one per time (the last one sent counts), oldest first. `invalid`: glucose entries
 * without a usable value or time. Other types and readings older than `GLUCOSE_KEEP_MS` are simply not kept.
 * Nothing here refuses a batch: the program would send the same one again forever.
 */
export function readingsOf(entries: unknown[], now: number): { readings: NewReading[]; invalid: number } {
  const byTime = new Map<number, NewReading>();
  let invalid = 0;
  for (const entry of entries) {
    if (typeof entry !== 'object' || entry === null) {
      invalid++;
      continue;
    }
    const { type, date, sgv, direction } = entry as Record<string, unknown>;
    if (type !== 'sgv') continue;
    const measuredAt = typeof date === 'number' ? Math.round(date) : NaN;
    const mgdl = typeof sgv === 'number' ? Math.round(sgv) : NaN;
    if (!(measuredAt <= now + CLOCK_TOLERANCE_MS) || !(mgdl >= MIN_MGDL && mgdl <= MAX_MGDL)) {
      invalid++;
      continue;
    }
    if (measuredAt <= now - GLUCOSE_KEEP_MS) continue;
    byTime.set(measuredAt, { measuredAt, mgdl, trend: trendOf(direction) });
  }
  // One order for every upload, so two at once cannot lock each other's rows.
  return { readings: [...byTime.values()].sort((a, b) => a.measuredAt - b.measuredAt), invalid };
}

/** Which readings a DELETE means: all from one time to another (both included), or exactly these times. */
export type DeleteQuery = { from: number; to: number } | { times: number[] } | { none: true };

const timeOf = (v: string | null) => (v !== null && /^\d{1,15}$/.test(v) ? Number(v) : null);

/**
 * Reads the two queries the app sends: `find[date][$gte]` with `find[date][$lte]`, or a list of
 * `find[date][$in][]`. Null for anything else: a condition that is not understood must not be ignored, that
 * would delete more than was meant.
 */
export function deleteQuery(params: URLSearchParams): DeleteQuery | null {
  const known = ['find[type]', 'find[date][$gte]', 'find[date][$lte]', 'find[date][$in][]', 'token'];
  if ([...params.keys()].some((k) => !known.includes(k))) return null;
  const from = params.get('find[date][$gte]');
  const to = params.get('find[date][$lte]');
  const list = params.getAll('find[date][$in][]');
  let query: DeleteQuery;
  if (list.length > 0) {
    if (from !== null || to !== null) return null;
    const times = list.map(timeOf).filter((t) => t !== null);
    if (times.length !== list.length) return null;
    query = { times };
  } else {
    const [a, b] = [timeOf(from), timeOf(to)];
    if (a === null || b === null) return null;
    query = { from: a, to: b };
  }
  const types = params.getAll('find[type]');
  // Only readings are kept, so any other type means none of them.
  return types.every((t) => t === 'sgv') ? query : { none: true };
}

/** Without values, times or tokens, which the message of a failed query holds. */
export function logGlucoseFailure(e: unknown, method: string) {
  log.error('glucose request failed', { method, error: failureCause(e) });
}
