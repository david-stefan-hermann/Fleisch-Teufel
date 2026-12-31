/**
 * Glucose readings of a CGM (`/api/glucose/*`, only for accounts with `features.bolus`): the access for the iPhone app
 * Zukka, which uploads them, the last readings for the bolus panel and their history for the desktop page. This device
 * remembers the last status it saw in `kv` (`glucose.status`), like the steps. Readings are only held in memory, never
 * stored.
 */
import {
  bolusPreselect,
  shownTrend,
  type BolusGlucose,
  type BolusNoRow,
  type BolusRules,
  type GlucoseHistory,
  type GlucoseReading,
  type GlucoseRecent,
  type GlucoseStatus,
  type GlucoseTrend,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import type { UserDb } from '@/db/dexie';
import { api } from '@/lib/api';

const STATUS_KEY = 'glucose.status';

export const glucoseApi = {
  status: () => api<GlucoseStatus>('/api/glucose/status'),
  createToken: () => api<{ token: string }>('/api/glucose/token', { method: 'POST' }),
  deleteToken: () => api<{ ok: true }>('/api/glucose/token', { method: 'DELETE' }),
  /** Epoch ms, `to` excluded, at most `GLUCOSE_HISTORY_MAX_MS` long. */
  history: (from: number, to: number, signal: AbortSignal) =>
    api<GlucoseHistory>(`/api/glucose/history?from=${from}&to=${to}`, { signal, timeoutMs: 30_000 }),
  deleteReadings: () => api<{ n: number }>('/api/glucose/readings', { method: 'DELETE' }),
  recent: (signal: AbortSignal) => api<GlucoseRecent>('/api/glucose/recent', { signal }),
};

/** What goes into Zukka's field "URL": the server alone, the program adds the paths. */
export const glucoseUrl = () => window.location.origin;

/** The status last seen on this device: undefined while loading, null (unknown) when the server never answered. */
export function useGlucoseStatus(): GlucoseStatus | null | undefined {
  const db = useDb();
  return useLiveQuery(
    async () => ((await db.kv.get(STATUS_KEY))?.value as GlucoseStatus | undefined) ?? null,
    [db],
  );
}

/** Asks the server and remembers the answer; throws when there is none. */
export async function fetchGlucoseStatus(db: UserDb): Promise<GlucoseStatus> {
  const s = await glucoseApi.status();
  await db.kv.put({ key: STATUS_KEY, value: s });
  return s;
}

/** Asks the server and remembers the answer; offline it keeps what it had (null: no answer). */
export async function refreshGlucoseStatus(db: UserDb): Promise<GlucoseStatus | null> {
  try {
    return await fetchGlucoseStatus(db);
  } catch {
    return null;
  }
}

/** The two clocks of this device: the wall clock can be set, the other one can stand still while it sleeps. */
export interface Clocks {
  wall: number;
  steady: number;
}
export const clocksNow = (): Clocks => ({ wall: Date.now(), steady: performance.now() });

/** The readings as they arrived, with the server's time then and when that was here. */
export interface HeldReadings {
  readings: readonly GlucoseReading[];
  serverAt: number;
  since: Clocks;
}

/** `clockOffset`: server clock minus device clock (`UserDb.clockOffset`). */
export const holdReadings = (
  readings: readonly GlucoseReading[],
  clockOffset: number,
  now: Clocks,
): HeldReadings => ({ readings, serverAt: now.wall + clockOffset, since: now });

/** What the panel shows of the readings. */
export interface LiveGlucose {
  value: {
    mmol: number;
    /** The arrow to show (`shownTrend`): never one that contradicts `row`. */
    trend: GlucoseTrend;
    /** Whole minutes since it was measured. */
    minutes: number;
  } | null;
  /** The row the rules suggest now. */
  row: BolusGlucose | null;
  /** Why there is none. */
  reason: BolusNoRow | null;
}

/**
 * Value and row for now (`bolusPreselect`). The time since the readings arrived is the longer one of both clocks,
 * so neither a clock set back nor a device that slept makes them look younger.
 */
export function liveGlucose(held: HeldReadings | null, now: Clocks, rules: BolusRules): LiveGlucose {
  const passed = held ? Math.max(now.wall - held.since.wall, now.steady - held.since.steady, 0) : 0;
  const at = (held?.serverAt ?? 0) + passed;
  const { row, reason, reading, falling } = bolusPreselect(held?.readings ?? [], at, rules);
  return {
    value: reading && {
      mmol: reading.mmol,
      trend: shownTrend(reading.trend, falling),
      minutes: Math.max(0, Math.floor((at - reading.at) / 60_000)),
    },
    row,
    reason,
  };
}
