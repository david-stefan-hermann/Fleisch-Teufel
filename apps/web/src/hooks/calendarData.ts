import {
  stripMarkOf,
  type DaySums,
  type Goal,
  type ISODate,
  type Settings,
  type StripMark,
} from '@ft/shared';
import { liveQuery } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { useDb } from '@/app/session';
import { firstMarkedDay, readDaySums } from '@/db/calendar';
import type { UserDb } from '@/db/dexie';
import { firstOfMonth, lastOfMonth, type Month } from '@/lib/calendar';

type MonthSums = ReadonlyMap<ISODate, DaySums>;
export type Marks = ReadonlyMap<ISODate, StripMark>;

/**
 * The months read so far, as sums per day, while the app runs: a month that comes back near the view shows
 * its marks in the same frame, and its live query then reads it again. A few numbers a day; the entries
 * themselves are let go.
 */
const memory = new WeakMap<UserDb, Map<Month, MonthSums>>();

function monthsOf(db: UserDb): Map<Month, MonthSums> {
  let months = memory.get(db);
  if (!months) memory.set(db, (months = new Map()));
  return months;
}

/** The marks of every day with something on it, from its sums (`stripMarkOf`). */
export function marksOf(
  sums: MonthSums,
  goals: readonly Goal[],
  settings: Settings | undefined,
  today: ISODate,
): Map<ISODate, StripMark> {
  return new Map([...sums].map(([date, day]) => [date, stripMarkOf(date, day, goals, settings, today)]));
}

const NONE: ReadonlyMap<Month, Marks> = new Map();

/**
 * The marks of `months`, each month with one live query of its own (what `readDaySums` reads, together),
 * so they fill in one after the other and a new entry reads only its month again. A month missing in the
 * answer is not read yet. `enabled: false` (far from the view) reads nothing and shows what is in memory.
 */
export function useMonthMarks(
  months: readonly Month[],
  enabled: boolean,
  goals: readonly Goal[] | undefined,
  settings: Settings | undefined,
  /** The running day: judged as complete only once closed. */
  today: ISODate,
): ReadonlyMap<Month, Marks> {
  const db = useDb();
  const key = months.join();
  const [read, setRead] = useState<ReadonlyMap<Month, MonthSums>>(() => new Map(monthsOf(db)));
  useEffect(() => {
    if (!enabled) return;
    const subs = key.split(',').map((month) =>
      liveQuery(() => readDaySums(db, firstOfMonth(month), lastOfMonth(month))).subscribe({
        next: (sums) => {
          monthsOf(db).set(month, sums);
          setRead((prev) => new Map(prev).set(month, sums));
        },
        // The database closed (signed out): the days stay without marks.
        error: () => {},
      }),
    );
    return () => subs.forEach((s) => s.unsubscribe());
  }, [db, key, enabled]);
  return useMemo(() => {
    if (!goals || !settings) return NONE;
    const out = new Map<Month, Marks>();
    for (const month of key.split(',')) {
      const sums = read.get(month);
      if (sums) out.set(month, marksOf(sums, goals, settings, today));
    }
    return out;
  }, [key, read, goals, settings, today]);
}

/** The first day with a mark; null without any, undefined while reading. */
export function useFirstMarkedDay(): ISODate | null | undefined {
  const db = useDb();
  return useLiveQuery(() => firstMarkedDay(db), [db]);
}
