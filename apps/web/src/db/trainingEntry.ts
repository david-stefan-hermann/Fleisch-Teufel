/**
 * The first diary entry of sessions that got their duration only by merging two devices (the clock of one, the finishing of
 * the other): neither had written one. Only a device can, it knows the weight of the day.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { entryFor, sessionEntryId } from '@ft/shared';
import type { UserDb } from './dexie';
import { readTrainingWeight } from './entries';
import { queueRecord } from './write';

/**
 * Writes the missing entries; after a whole pull, never between its pages. Older than the session, so the entry another
 * device wrote counts when it arrives after all. Returns how many.
 */
export function addMissingEntries(db: UserDb): Promise<number> {
  const tables = [db.trainingSessions, db.exerciseEntries, db.weightEntries, db.outbox];
  return db.transaction('rw', tables, async () => {
    const sessions = await db.trainingSessions.where('state').equals('done').toArray();
    const known = await db.exerciseEntries.bulkGet(sessions.map((s) => sessionEntryId(s.id)));
    let added = 0;
    for (const [i, session] of sessions.entries()) {
      if (known[i] || !entryFor(session, [], { weightKg: 0, now: 0 })) continue;
      const { kg } = await readTrainingWeight(db, session.date);
      const entry = entryFor(session, [], { weightKg: kg, now: Math.max(0, session.updatedAt - 1) })!;
      const first = { ...entry, fromPlan: { ...entry.fromPlan!, at: 0 } };
      await db.exerciseEntries.put(first);
      await queueRecord(db, 'exerciseEntries', first);
      added++;
    }
    return added;
  });
}
