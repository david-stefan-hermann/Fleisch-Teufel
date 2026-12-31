import { addDays, type ISODate } from '@ft/shared';
import { liveQuery, type Subscription } from 'dexie';
import type { UserDb } from '@/db/dexie';
import { mealRecordsFor } from '@/db/diaryMeals';
import { addMonths, firstOfMonth, lastOfMonth, monthOf, type Month } from '@/lib/calendar';
import { daysOf, sameDay, type DayMap, type DayRecords } from './dayRecords';

/** Kept this long after the last desktop page has gone: going to the diary and back reads nothing again. */
const LINGER_MS = 10 * 60_000;
/** Changes arriving together (a sync, an import) are handed on as one. */
const GATHER_MS = 20;
/** Older days (a mistyped year) are read as one part, not month by month. */
const MAX_MONTHS = 240;
const FIRST = '0000-01-01';
const LAST = '9999-12-31';

/** A stretch of days with a live query of its own: a month, or everything before or after the months. */
type Part = Month | 'before' | 'after';
type Days = Map<ISODate, DayRecords>;

/**
 * The stored days from `from` to `to`. The ranges are read whole (`getAll` on the index): a filter in the query would
 * walk a cursor over every entry.
 */
async function readDays(db: UserDb, from: ISODate, to: ISODate): Promise<Days> {
  const [entries, exercises, notes] = await Promise.all([
    db.foodEntries.where('date').between(from, to, true, true).toArray(),
    db.exerciseEntries.where('date').between(from, to, true, true).toArray(),
    db.dayNotes.where('date').between(from, to, true, true).toArray(),
  ]);
  const meals = await mealRecordsFor(db, from, to, entries);
  const days = daysOf({ entries, exercises, meals, notes });
  // A record of another day came along because an entry names it: its own day is read by its own part.
  for (const date of days.keys()) if (date < from || date > to) days.delete(date);
  return days;
}

/** The first day with a food entry or a training, deleted ones too: where the months begin. */
async function firstStored(db: UserDb): Promise<ISODate | null> {
  const [food, sport] = await Promise.all([
    db.foodEntries.orderBy('date').first(),
    db.exerciseEntries.orderBy('date').first(),
  ]);
  const dates = [food, sport].flatMap((e) => (e ? [e.date] : []));
  return dates.length ? dates.reduce((a, b) => (b < a ? b : a)) : null;
}

/**
 * All days of a device database in memory, live: read once, month by month, and then only the month something changed
 * in. A day nothing changed on keeps its object (`DayRecords`).
 */
export class DeskDays {
  private readonly listeners = new Set<() => void>();
  private readonly subs = new Map<Part, Subscription>();
  private readonly parts = new Map<Part, Days>();
  private value: DayMap | undefined;
  private error: unknown = null;
  /** The reading that runs; another one after a stop. */
  private run: object | null = null;
  private firstMonth: Month = '';
  private gathering: ReturnType<typeof setTimeout> | undefined;
  private leaving: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly db: UserDb,
    private readonly today: ISODate,
    private readonly onIdle: () => void,
  ) {}

  subscribe = (listener: () => void) => {
    clearTimeout(this.leaving);
    this.listeners.add(listener);
    if (!this.run) void this.start((this.run = {}));
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size > 0) return;
      // After an error the next visit begins anew.
      this.leaving = setTimeout(this.stop, this.error ? 0 : LINGER_MS);
    };
  };

  /** Undefined while loading. */
  get = (): DayMap | undefined => {
    if (this.error) throw this.error;
    return this.value;
  };

  private async start(run: object) {
    try {
      const first = await firstStored(this.db);
      if (this.run !== run) return;
      const now = monthOf(this.today);
      this.firstMonth = addMonths(now, 1);
      this.watchFrom(first && first < this.today ? monthOf(first) : now);
      this.watch('after', addDays(lastOfMonth(now), 1), LAST);
    } catch (error) {
      if (this.run === run) this.fail(error);
    }
  }

  /** Watches the months from `month` up to those already watched, and everything before it as one. */
  private watchFrom(asked: Month) {
    const month = asked < this.oldest() ? this.oldest() : asked;
    this.subs.get('before')?.unsubscribe();
    this.subs.delete('before');
    this.parts.delete('before');
    for (let m = addMonths(this.firstMonth, -1); m >= month; m = addMonths(m, -1))
      this.watch(m, firstOfMonth(m), lastOfMonth(m));
    this.firstMonth = month;
    this.watch('before', FIRST, addDays(firstOfMonth(month), -1));
  }

  private oldest = () => addMonths(monthOf(this.today), -MAX_MONTHS);

  private watch(part: Part, from: ISODate, to: ISODate) {
    const sub = liveQuery(() => readDays(this.db, from, to)).subscribe({
      next: (days) => this.take(part, days),
      error: this.fail,
    });
    this.subs.set(part, sub);
  }

  private take(part: Part, days: Days) {
    // Older days than any before (a first sync, an import): they get months of their own.
    if (part === 'before' && days.size > 0 && this.firstMonth > this.oldest())
      return this.watchFrom(monthOf([...days.keys()].sort()[0]!));
    const known = this.parts.get(part);
    let changed = !known || known.size !== days.size;
    for (const [date, day] of days) {
      const old = known?.get(date);
      if (old && sameDay(old, day)) days.set(date, old);
      else changed = true;
    }
    if (!changed) return;
    this.parts.set(part, days);
    this.gathering ??= setTimeout(this.publish, this.value ? GATHER_MS : 0);
  }

  private publish = () => {
    this.gathering = undefined;
    // A part is still on its way: its answer comes back here.
    if (this.parts.size < this.subs.size) return;
    this.value = new Map([...this.parts.values()].flatMap((days) => [...days]));
    this.listeners.forEach((l) => l());
  };

  private fail = (error: unknown) => {
    this.error = error;
    this.listeners.forEach((l) => l());
  };

  private stop = () => {
    clearTimeout(this.gathering);
    this.subs.forEach((s) => s.unsubscribe());
    this.subs.clear();
    this.parts.clear();
    this.gathering = undefined;
    this.value = undefined;
    this.error = null;
    this.run = null;
    this.onIdle();
  };
}

const stores = new WeakMap<UserDb, DeskDays>();

/** The days of `db`, shared by every desktop page. `today` only says where the months end when it begins. */
export function deskDays(db: UserDb, today: ISODate): DeskDays {
  let store = stores.get(db);
  if (!store) {
    const made: DeskDays = new DeskDays(db, today, () => {
      if (stores.get(db) === made) stores.delete(db);
    });
    stores.set(db, (store = made));
  }
  return store;
}
