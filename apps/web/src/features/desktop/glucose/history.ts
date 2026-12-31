import { GLUCOSE_HISTORY_MAX_MS } from '@ft/shared';
import { useCallback, useEffect, useState } from 'react';
import { useDb } from '@/app/session';
import type { UserDb } from '@/db/dexie';
import { ApiError } from '@/lib/api';
import { glucoseApi } from '@/lib/glucose';

/**
 * The readings the page works with. They are only on the server: here they live in memory, as long as the tab does, and
 * never in Dexie. A new object after every change.
 */
export interface Held {
  /** Everything from here on is held (epoch ms), up to `to`. */
  from: number;
  to: number;
  /** The first reading the account has at all; null without any. */
  first: number | null;
  /** Times (epoch ms), oldest first, and the values that belong to them. */
  at: readonly number[];
  mgdl: readonly number[];
}

/** A reading a little ahead of the clock counts as of now (the server takes it up to 5 minutes ahead). */
const AHEAD_MS = 5 * 60_000;
const ASK_MS = 60_000;
/** Asking again begins this long before the last answer: late and corrected readings come along. */
const BACK_MS = 2 * 3_600_000;
/** A stretch asked for this lately is not asked for as a whole again. */
const FRESH_MS = 10 * 60_000;

/** When the server was last asked for what is held (epoch ms): the figures count the time up to here. */
export const askedAt = (held: Held): number => held.to - AHEAD_MS;

/** The index of the first time not before `at`. */
export function firstFrom(times: readonly number[], at: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! < at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * `part` answers all of its stretch; it takes the place of what `held` has there. The two touch or overlap. Its `first`
 * is the oldest reading the account has now (null: none at all): what is held from before it was deleted elsewhere.
 */
export function mergeHeld(held: Held | null, part: Held): Held {
  if (!held) return part;
  const oldest = part.first === null ? held.at.length : firstFrom(held.at, part.first);
  const before = firstFrom(held.at, part.from);
  const after = Math.max(oldest, firstFrom(held.at, part.to));
  return {
    from: Math.min(held.from, part.from),
    to: Math.max(held.to, part.to),
    first: part.first,
    at: [...held.at.slice(oldest, before), ...part.at, ...held.at.slice(after)],
    mgdl: [...held.mgdl.slice(oldest, before), ...part.mgdl, ...held.mgdl.slice(after)],
  };
}

/** Longer than one request may be: in parts, one after the other. */
async function fetchHeld(from: number, to: number, signal: AbortSignal): Promise<Held> {
  let held: Held | null = null;
  for (let a = from; a < to; a += GLUCOSE_HISTORY_MAX_MS) {
    const b = Math.min(to, a + GLUCOSE_HISTORY_MAX_MS);
    const { first, at, mgdl } = await glucoseApi.history(a, b, signal);
    let time = 0;
    held = mergeHeld(held, { from: a, to: b, first, at: at.map((step) => (time += step)), mgdl });
    // Nothing before the first reading: the whole stretch is answered.
    if (first === null) return { ...held, to };
  }
  return held!;
}

interface Kept {
  held: Held;
  /** From where on the server was asked as a whole, and when. */
  wholeFrom: number;
  wholeAt: number;
}
const kept = new WeakMap<UserDb, Kept>();

export interface GlucoseHistoryState {
  /** Null until the first answer. It may begin later than asked for while the older part is on its way. */
  held: Held | null;
  /** The last question failed (`OfflineError`, `ApiError`); what is held stays, unless the account was refused. */
  error: unknown;
  retry: () => void;
  /** Deletes all readings on the server and here. */
  deleteAll: () => Promise<void>;
}

/**
 * All readings from `from` (epoch ms) until now. Asks for what is missing, then once for all from `ahead` on, so a longer
 * period shows without waiting, and then for the newest: every minute while the page is visible, and when it comes back
 * to the foreground or online.
 */
export function useGlucoseHistory(from: number, ahead: number): GlucoseHistoryState {
  const db = useDb();
  const [held, setHeld] = useState<Held | null>(() => kept.get(db)?.held ?? null);
  const [error, setError] = useState<unknown>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let request: AbortController | null = null;
    const ask = async (from: number) => {
      request?.abort();
      const { signal } = (request = new AbortController());
      const now = Date.now();
      const old = kept.get(db);
      const fresh = old && old.wholeFrom <= from && now - old.wholeAt < FRESH_MS;
      try {
        let next: Kept;
        if (old && fresh) {
          const since = Math.max(old.held.from, Math.min(old.held.to, now) - BACK_MS);
          const part = await fetchHeld(since, now + AHEAD_MS, signal);
          next = { ...old, held: mergeHeld(old.held, part) };
        } else {
          // What is held must not end up with a stretch nobody asked for in it.
          const since = old ? Math.min(from, old.held.to) : from;
          const part = await fetchHeld(since, now + AHEAD_MS, signal);
          next = { held: mergeHeld(old?.held ?? null, part), wholeFrom: since, wholeAt: now };
        }
        if (signal.aborted) return;
        kept.set(db, next);
        setHeld(next.held);
        setError(null);
        if (next.wholeFrom > ahead && next.held.first !== null) void ask(ahead);
      } catch (e) {
        if (signal.aborted) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          kept.delete(db);
          setHeld(null);
        }
        setError(e);
      }
    };
    const askVisible = () => {
      if (document.visibilityState === 'visible') void ask(from);
    };
    void ask(from);
    const timer = setInterval(askVisible, ASK_MS);
    document.addEventListener('visibilitychange', askVisible);
    window.addEventListener('online', askVisible);
    return () => {
      request?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', askVisible);
      window.removeEventListener('online', askVisible);
    };
  }, [db, from, ahead, tries]);
  const retry = useCallback(() => setTries((n) => n + 1), []);
  const deleteAll = useCallback(async () => {
    await glucoseApi.deleteReadings();
    kept.delete(db);
    setHeld(null);
    retry();
  }, [db, retry]);
  return { held, error, retry, deleteAll };
}
