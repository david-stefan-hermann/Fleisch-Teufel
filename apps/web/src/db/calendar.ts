import { daySums, isStepsEntry, type DaySums, type ISODate } from '@ft/shared';
import type { UserDb } from './dexie';

/**
 * What the days from `from` to `to` add up to, for the week strip and the calendar. The ranges are read
 * whole (`getAll` on the index) and deleted records dropped here: a filter in the query would walk a cursor
 * over every entry, each with its whole nutrient map.
 */
export async function readDaySums(db: UserDb, from: ISODate, to: ISODate): Promise<Map<ISODate, DaySums>> {
  const [entries, exercises] = await Promise.all([
    db.foodEntries.where('date').between(from, to, true, true).toArray(),
    db.exerciseEntries.where('date').between(from, to, true, true).toArray(),
  ]);
  return daySums(entries, exercises);
}

/** The first day the calendar draws something on: a live food entry or a training that is not steps. */
export async function firstMarkedDay(db: UserDb): Promise<ISODate | null> {
  const [food, training] = await Promise.all([
    db.foodEntries
      .orderBy('date')
      .filter((e) => !e.deleted)
      .first(),
    db.exerciseEntries
      .orderBy('date')
      .filter((e) => !e.deleted && !isStepsEntry(e))
      .first(),
  ]);
  const dates = [food, training].flatMap((e) => (e ? [e.date] : []));
  return dates.length ? dates.reduce((a, b) => (b < a ? b : a)) : null;
}
