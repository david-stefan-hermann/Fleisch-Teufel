import { addDays, type ISODate } from '@ft/shared';
import type { UserDb } from './dexie';
import { readNextMeal } from './diaryMeals';

/**
 * What `logTargetFor` decides by when "Eintragen" is opened without a meal: what was logged last (today, yesterday for the
 * minutes after midnight, and the shown day), which photos still wait in a meal, and what a new meal of that day would be.
 */
export async function readLogBasis(db: UserDb, shownDay: ISODate, today: ISODate) {
  return {
    entries: await db.foodEntries
      .where('date')
      .anyOf([...new Set([addDays(today, -1), today, shownDay])])
      .filter((e) => !e.deleted)
      .toArray(),
    pending: await db.aiQueue.filter((i) => !i.result).toArray(),
    next: await readNextMeal(db, shownDay),
  };
}
