/** The training plans for pages (`db/trainingPlan.ts`). Undefined while it is read. */
import {
  timerState,
  type PastSession,
  type SessionRow,
  type TrainingChange,
  type TrainingPlan,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useDb } from '@/app/session';
import {
  readOpen,
  readPast,
  removedUnits,
  sessionTables,
  trashedTraining,
  type OpenSession,
} from '@/db/trainingPlan';

/** The plans that are not deleted, by name. */
export function useTrainingPlans(): TrainingPlan[] | undefined {
  const db = useDb();
  return useLiveQuery(
    async () =>
      (await db.trainingPlans.toArray())
        .filter((p) => !p.deleted)
        .sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : 1)),
    [db],
  );
}

export interface PlanSessions {
  planId: string;
  /** Finished, the oldest first, with the day and duration that count. */
  past: (PastSession & { rows: SessionRow[] })[];
  /** Open; the first one of a unit is the one to show (`openSessionOf`). */
  open: OpenSession[];
}

/**
 * The sessions of a plan. Finished and open ones are read apart: a tick or the clock reads the open ones again, not
 * thousands of rows. Both halves come together: a session that is finished or goes on is never in both or in none.
 * While another plan is read the one before stays: compare `planId`.
 */
export function usePlanSessions(planId: string): PlanSessions | undefined {
  const db = useDb();
  // The keys of all finished sessions tell whether two halves are of the same moment.
  const doneKeys = async () => (await db.trainingSessions.where('state').equals('done').primaryKeys()).join();
  const past = useLiveQuery(
    () =>
      db.transaction('r', sessionTables(db), async () => ({
        planId,
        key: await doneKeys(),
        list: await readPast(db, planId),
      })),
    [db, planId],
  );
  const open = useLiveQuery(
    () =>
      db.transaction('r', sessionTables(db), async () => ({
        planId,
        key: await doneKeys(),
        list: await readOpen(db, planId),
      })),
    [db, planId],
  );
  const [shown, setShown] = useState<{ past: typeof past; open: typeof open; both: PlanSessions }>();
  const fits = past && open && past.planId === open.planId && past.key === open.key;
  if (fits && (shown?.past !== past || shown.open !== open)) {
    const next = { past, open, both: { planId: past.planId, past: past.list, open: open.list } };
    setShown(next);
    return next.both;
  }
  return shown?.both;
}

/** The session whose clock runs, of whatever plan; null: none. For the clock beside the navigation. */
export function useRunningSession(): OpenSession | null | undefined {
  const db = useDb();
  return useLiveQuery(
    () =>
      db.transaction(
        'r',
        sessionTables(db),
        async () => (await readOpen(db, null)).find((o) => timerState(o.session.log) === 'running') ?? null,
      ),
    [db],
  );
}

export type ChangedPlaces = ReadonlyMap<string, ReadonlyMap<string, TrainingChange>>;

/**
 * The places that were changed by hand since their session was finished, by session (`rowPlace`, `date`, `time`), each
 * with its first change: what stood there before.
 */
export function useChangedPlaces(): ChangedPlaces | undefined {
  const db = useDb();
  return useLiveQuery(async () => {
    const places = new Map<string, Map<string, TrainingChange>>();
    const changes = await db.trainingChanges.filter((c) => !c.deleted && !c.lost).toArray();
    for (const c of changes.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))) {
      const of = places.get(c.sessionId) ?? new Map<string, TrainingChange>();
      if (!of.has(c.place)) of.set(c.place, c);
      places.set(c.sessionId, of);
    }
    return places;
  }, [db]);
}

/** The section "Trainingsplan" of the trash, the newest first. */
export function useTrashedTraining() {
  const db = useDb();
  return useLiveQuery(() => trashedTraining(db), [db]);
}

/** The units taken out of a plan that still have something done (`restoreUnit`). */
export function useRemovedUnits(planId: string) {
  const db = useDb();
  return useLiveQuery(() => removedUnits(db, planId), [db, planId]);
}
