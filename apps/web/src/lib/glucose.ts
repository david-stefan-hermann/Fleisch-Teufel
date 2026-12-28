/**
 * Glucose readings of a CGM (`/api/glucose/*`, only for accounts with `features.bolus`): the access for the
 * iPhone app Zukka, which uploads them, and the latest reading for the bolus panel. This device remembers the
 * last status it saw in `kv` (`glucose.status`), like the steps. A reading is only held in memory while a panel
 * shows it, never stored.
 */
import {
  GLUCOSE_STALE_MS,
  type GlucoseLatest,
  type GlucoseReading,
  type GlucoseStatus,
  type GlucoseTrend,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import type { UserDb } from '@/db/dexie';
import { api } from '@/lib/api';

const STATUS_KEY = 'glucose.status';
/** How far ahead of the server's clock a reading may be measured (the phones' clocks differ by seconds). */
const AHEAD_MS = 60_000;

export const glucoseApi = {
  status: () => api<GlucoseStatus>('/api/glucose/status'),
  createToken: () => api<{ token: string }>('/api/glucose/token', { method: 'POST' }),
  deleteToken: () => api<{ ok: true }>('/api/glucose/token', { method: 'DELETE' }),
  latest: (signal: AbortSignal) => api<GlucoseLatest>('/api/glucose/latest', { signal }),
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

/** A reading as it arrived: its age then, by the server's clock, and when that was. */
export interface HeldReading {
  reading: GlucoseReading;
  ageMs: number;
  since: Clocks;
}

/** `clockOffset`: server clock minus device clock (`UserDb.clockOffset`). */
export const holdReading = (reading: GlucoseReading, clockOffset: number, now: Clocks): HeldReading => ({
  reading,
  ageMs: now.wall + clockOffset - reading.at,
  since: now,
});

/** What the panel shows of a reading. */
export interface LiveGlucose {
  mmol: number;
  trend: GlucoseTrend;
  /** Whole minutes since it was measured. */
  minutes: number;
}

/**
 * The reading while it says something about now, else null: older than `GLUCOSE_STALE_MS`, or measured more than
 * `AHEAD_MS` in the future. The time since it arrived is the longer one of both clocks, so neither a clock set
 * back nor a device that slept makes it look younger.
 */
export function liveGlucose(held: HeldReading | null, now: Clocks): LiveGlucose | null {
  if (!held) return null;
  const passed = Math.max(now.wall - held.since.wall, now.steady - held.since.steady, 0);
  const age = held.ageMs + passed;
  if (!(age >= -AHEAD_MS && age <= GLUCOSE_STALE_MS)) return null;
  const { mmol, trend } = held.reading;
  return { mmol, trend, minutes: Math.max(0, Math.floor(age / 60_000)) };
}
