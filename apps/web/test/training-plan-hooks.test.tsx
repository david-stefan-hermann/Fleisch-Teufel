/** Reading the sessions of a training plan (`hooks/trainingPlan.ts`): what a tick reads again. The plan is invented. */
import {
  addDays,
  sessionEntryId,
  timerState,
  trainingRowId,
  type PlanExercise,
  type SessionRow,
} from '@ft/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import {
  createPlan,
  deletePlan,
  deleteSession,
  finishSession,
  reopenSession,
  tapClock,
  tickSet,
  typeSet,
} from '@/db/trainingPlan';
import { deleteRecord, saveRecord } from '@/db/write';
import type { Group } from '@/features/desktop/trainingPlan/sheetModel';
import { useSetWrites } from '@/features/desktop/trainingPlan/useSetWrites';
import {
  useChangedPlaces,
  usePlanSessions,
  useRunningSession,
  useTrainingPlans,
  useTrashedTraining,
} from '@/hooks/trainingPlan';

const db = new UserDb('training-plan-hooks');
vi.mock('@/app/session', () => ({ useDb: () => db }));

const TODAY = '2026-12-30';
const exercise = (name: string): Omit<PlanExercise, 'id'> => ({
  ...{ name, warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' },
  ...{ superset: false, alt: null, note: '', clip: null },
});
let planId: string;
let unitId: string;
let ex: string[];
const day = (today = TODAY) => ({ planId, unitId, today });
const finish = (today = TODAY) =>
  finishSession(db, day(today), { takeAll: false, today, at: Date.now() + 5 * 60_000 });
const id = (date = TODAY) => `ts:${unitId}:${date}:0`;

beforeEach(async () => {
  for (const t of [
    db.trainingPlans,
    db.trainingSessions,
    db.trainingRows,
    db.trainingChanges,
    db.exerciseEntries,
  ])
    await t.clear();
  const made = await createPlan(db, {
    name: 'Muster',
    units: [{ code: 'A', name: '', exercises: [exercise('Rudern'), exercise('Klimmzug')] }],
  });
  planId = made.planId;
  const unit = (await db.trainingPlans.get(planId))!.units[0]!;
  unitId = unit.id;
  ex = unit.exercises.map((e) => e.id);
  for (let i = 1; i <= 5; i++) {
    const date = addDays(TODAY, -i);
    await tickSet(db, day(date), ex[0]!, '1', true, { l: '40', r: '10' });
    await tapClock(db, day(date));
    await finish(date);
  }
});

/** The rows read from now on, by session. */
const reads: string[] = [];
const reading = (row: { sessionId: string } | undefined) => {
  if (row) reads.push(row.sessionId);
  return row;
};
afterEach(() => {
  db.trainingRows.hook('reading').unsubscribe(reading);
  reads.length = 0;
});

describe('usePlanSessions', () => {
  it('a tick, a typed value and the clock read nothing of the past again', async () => {
    const { result } = renderHook(() => usePlanSessions(planId));
    await waitFor(() => expect(result.current?.past).toHaveLength(5));
    expect(result.current!.open).toEqual([]);
    const { past } = result.current!;
    db.trainingRows.hook('reading', reading);

    await act(async () => void (await tickSet(db, day(), ex[0]!, '1', true, { l: '42', r: '9' })));
    await waitFor(() => expect(result.current!.open[0]?.rows).toHaveLength(1));
    await act(async () => void (await typeSet(db, day(), ex[1]!, '1', { l: '5' })));
    await waitFor(() => expect(result.current!.open[0]?.rows).toHaveLength(2));
    await act(async () => void (await tickSet(db, day(), ex[1]!, '1', true)));
    await act(async () => void (await tapClock(db, day())));
    await waitFor(() => expect(result.current!.open[0]?.session.log).toHaveLength(1));

    expect(reads.length).toBeGreaterThan(0);
    expect(new Set(reads)).toEqual(new Set([id()]));
    // The very same: nothing that is drawn from it has to be drawn again.
    expect(result.current!.past).toBe(past);
  });
  it('a session is never in both halves or in none while it is finished and goes on', async () => {
    await tickSet(db, day(), ex[0]!, '1', true, { l: '42', r: '9' });
    await tapClock(db, day());
    const seen = new Set<string>();
    const { result } = renderHook(() => {
      const s = usePlanSessions(planId);
      if (s)
        seen.add(
          `${s.past.filter((p) => p.session.id === id()).length}${s.open.filter((o) => o.session.id === id()).length}`,
        );
      return s;
    });
    await waitFor(() => expect(result.current?.open).toHaveLength(1));
    await act(async () => void (await finish()));
    await waitFor(() => expect(result.current!.past).toHaveLength(6));
    await act(async () => void (await reopenSession(db, id(), { today: TODAY })));
    await waitFor(() => expect(result.current!.open).toHaveLength(1));
    expect([...seen].sort()).toEqual(['01', '10']);
  });
  it('follows a change made in the diary, and passes over a deleted session', async () => {
    const { result } = renderHook(() => usePlanSessions(planId));
    await waitFor(() => expect(result.current?.past).toHaveLength(5));
    const last = id(addDays(TODAY, -1));
    await act(async () => void (await db.exerciseEntries.update(sessionEntryId(last), { minutes: 77 })));
    await waitFor(() => expect(result.current!.past.at(-1)!.session.minutes).toBe(77));
    await act(async () => void (await deleteRecord(db, 'exerciseEntries', sessionEntryId(last))));
    // The duration entered there stays with the session.
    await waitFor(() => expect(result.current!.past.at(-1)!.session.logged).toBe(false));
    expect(result.current!.past.at(-1)!.session.minutes).toBe(77);
    await act(async () => void (await deleteSession(db, last)));
    await waitFor(() => expect(result.current!.past).toHaveLength(4));
  });
  it('Enter on a set that is ticked already leaves a paused clock alone, a new tick starts it', async () => {
    const { result } = renderHook(() => useSetWrites(day(), (fn) => fn()));
    const group = (exerciseId: string, row?: SessionRow) =>
      ({
        ...{ exerciseId, name: 'Rudern', kind: 'planned', skipped: false, keys: ['1', '2'], row },
        ...{ fill: { '1': { l: '40', r: '10' } } },
      }) as unknown as Group;
    const state = async () => timerState((await db.trainingSessions.get(id()))?.log);
    await act(async () => result.current.tick(group(ex[0]!), '1', true));
    await waitFor(async () => expect(await state()).toBe('running'));
    await tapClock(db, day());
    const row = await db.trainingRows.get(trainingRowId(id(), ex[0]!));
    await act(async () => result.current.enter(group(ex[0]!, row), '1', {}));
    await new Promise((r) => setTimeout(r, 50));
    expect(await state()).toBe('paused');
    await act(async () => result.current.tick(group(ex[1]!), '1', true));
    await waitFor(async () => expect(await state()).toBe('running'));
  });
  it('passes over rows without a living session', async () => {
    const gone = `ts:${unitId}:2026-01-01:0`;
    await saveRecord(db, 'trainingRows', {
      ...{
        id: trainingRowId(gone, ex[0]!),
        sessionId: gone,
        exerciseId: ex[0]!,
        name: 'Rudern',
        position: 0,
      },
      ...{ extra: false, target: null, added: null, skipped: false, by: null, sets: {} },
      ...{ seen: null, marks: null },
    });
    const { result } = renderHook(() => usePlanSessions(planId));
    await waitFor(() => expect(result.current?.past).toHaveLength(5));
    expect(result.current!.past.flatMap((p) => p.rows).some((r) => r.sessionId === gone)).toBe(false);
  });
  it('is empty for a plan without sessions', async () => {
    const { planId: other } = await createPlan(db, { name: 'Leer' });
    const { result, rerender } = renderHook(({ plan }) => usePlanSessions(plan), {
      initialProps: { plan: planId },
    });
    await waitFor(() => expect(result.current?.past).toHaveLength(5));
    rerender({ plan: other });
    await waitFor(() => expect(result.current).toEqual({ planId: other, past: [], open: [] }));
  });
});

describe('the other hooks', () => {
  it('lists the plans by name, without the deleted ones', async () => {
    await createPlan(db, { name: 'Anfang' });
    const { result } = renderHook(() => useTrainingPlans());
    await waitFor(() => expect(result.current?.map((p) => p.name)).toEqual(['Anfang', 'Muster']));
    await act(async () => void (await deletePlan(db, planId)));
    await waitFor(() => expect(result.current!.map((p) => p.name)).toEqual(['Anfang']));
  });
  it('knows the clock that runs', async () => {
    const { result } = renderHook(() => useRunningSession());
    await waitFor(() => expect(result.current).toBe(null));
    await act(async () => void (await tapClock(db, day())));
    await waitFor(() => expect(result.current?.session.id).toBe(id()));
    await act(async () => void (await tapClock(db, day())));
    await waitFor(() => expect(result.current).toBe(null));
  });
  it('names the changed places and lists them in the trash', async () => {
    const { result } = renderHook(() => ({ places: useChangedPlaces(), trash: useTrashedTraining() }));
    const last = id(addDays(TODAY, -1));
    await act(async () => void (await typeSet(db, last, ex[0]!, '1', { l: '50' })));
    await waitFor(() =>
      expect([...(result.current.places?.get(last)?.keys() ?? [])]).toEqual([`row:${ex[0]}/1`]),
    );
    await waitFor(() => expect(result.current.trash?.map((i) => i.kind)).toEqual(['change']));
  });
});
