/**
 * Training plans on one device (`db/trainingPlan.ts`); two devices are in `apps/api/test/device-sync.test.ts`. The plan is
 * invented.
 */
import {
  addDays,
  addPause,
  CYCLE_REST,
  lastValues,
  madeValue,
  rowPlace,
  runTime,
  sessionEntryId,
  timerState,
  trainingRowId,
  uuidv7,
  type ClockEvent,
  type PlanExercise,
  type SetCell,
  type TrainingChange,
  type TrainingPlan,
} from '@ft/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createBackup, parseBackup, restoreBackup } from '@/db/backup';
import { undoChange } from '@/db/change';
import { UserDb, type Change } from '@/db/dexie';
import * as tp from '@/db/trainingPlan';
import { purgeRecords, purgeTrash, trashCount } from '@/db/trash';
import { deleteRecord, patchRecord, restoreRecord, saveRecord } from '@/db/write';

const TODAY = '2026-12-30';
const [YESTERDAY, TOMORROW] = [addDays(TODAY, -1), addDays(TODAY, 1)];
const MINUTE = 60_000;
/** The clock of the tests: a training began at `T0`. */
const T0 = Date.now() - 300 * MINUTE;

const exercise = (name: string, over: Partial<PlanExercise> = {}): Omit<PlanExercise, 'id'> => ({
  ...{ name, warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' },
  ...{ superset: false, alt: null, note: '', clip: null },
  ...over,
});
const PLAN: tp.NewPlan = {
  name: 'Zwei Tage',
  units: [
    { code: 'A', name: 'Rücken', exercises: [exercise('Rudern', { warmup: 1 }), exercise('Klimmzug')] },
    { code: 'B', name: 'Beine', exercises: [exercise('Kniebeuge'), exercise('Wadenheben')] },
  ],
};
const swap = (name: string): tp.Replacement => ({ name, clip: null, from: 8, to: 12, seconds: false });

let db: UserDb;
let planId: string;
let plan: TrainingPlan;
/** Ids of the exercises in the order of the plan. */
let ex: string[];
beforeEach(async () => {
  db = new UserDb(`training-plan-${uuidv7()}`);
  planId = (await tp.createPlan(db, PLAN)).planId;
  plan = (await db.trainingPlans.get(planId))!;
  ex = plan.units.flatMap((u) => u.exercises.map((e) => e.id));
});

const day = (today: string, unit = 0): tp.TodayOf => ({ planId, unitId: plan.units[unit]!.id, today });
const sessionId = (date = TODAY, unit = 0, n = 0) => `ts:${plan.units[unit]!.id}:${date}:${n}`;
const session = async (id = sessionId()) => (await db.trainingSessions.get(id))!;
const entry = (id = sessionId()) => db.exerciseEntries.get(sessionEntryId(id));
const row = async (exerciseId = ex[0]!, id = sessionId()) =>
  (await db.trainingRows.get(trainingRowId(id, exerciseId)))!;
const cells = async (exerciseId?: string, id?: string) => {
  const r = await row(exerciseId, id);
  return Object.fromEntries(
    Object.entries((r.by ?? r).sets).map(([k, c]) => [k, `${c.l}x${c.r}${c.done ? '!' : ''}`]),
  );
};
const changes = async (id = sessionId()) =>
  (await db.trainingChanges.where('sessionId').equals(id).toArray())
    .filter((c) => !c.deleted)
    .sort((a, b) => a.at - b.at);
const liveEntries = async () => (await db.exerciseEntries.toArray()).filter((e) => !e.deleted);
const back = (change: Change) => undoChange(db, change);

/** A finished training of `minutes` minutes with 40 x 10 and 42 x 9 in the first exercise, the rest not done. */
async function trained(date = TODAY, { minutes = 50, unit = 0, takeAll = false } = {}) {
  const ref = day(date, unit);
  const first = plan.units[unit]!.exercises[0]!.id;
  if (minutes) await tp.tapClock(db, ref, T0);
  await tp.tickSet(db, ref, first, '1', true, { l: '40', r: '10' });
  await tp.typeSet(db, ref, first, '2', { l: '42', r: '9' });
  await tp.tickSet(db, ref, first, '2', true);
  await tp.finishSession(db, ref, { takeAll, today: date, at: T0 + minutes * MINUTE });
  return sessionId(date, unit);
}
/** All that is stored of a session, without what every write leaves. */
async function stored(id = sessionId()) {
  const plain = <T extends { id: string }>(list: T[]) =>
    list.map((r) => ({ ...r, updatedAt: 0, seen: null, marks: null })).sort((a, b) => (a.id < b.id ? -1 : 1));
  return {
    session: plain([await session(id)]),
    rows: plain((await db.trainingRows.where('sessionId').equals(id).toArray()).filter((r) => !r.deleted)),
    changes: plain(await changes(id)),
    entry: plain([(await entry(id))!].filter((e) => e && !e.deleted)).map((e) => ({
      ...e,
      fromPlan: { ...e.fromPlan, version: 0 },
    })),
  };
}

describe('the column of today', () => {
  it('has no record until the first value, which begins the session', async () => {
    expect(await db.trainingSessions.count()).toBe(0);
    await tp.typeSet(db, day(TODAY), ex[0]!, '1', { l: '40' });
    expect(await session()).toMatchObject({ planId, state: 'open', date: TODAY, logged: null, log: null });
    expect(await row()).toMatchObject({ name: 'Rudern', position: 0, extra: false });
    expect(await cells()).toEqual({ '1': '40xnull' });
    // The next one goes into the same session, also on the day after.
    await tp.typeSet(db, day(TOMORROW), ex[1]!, '1', { r: '5' });
    expect(await db.trainingSessions.count()).toBe(1);
  });
  it('writes the shown values down with the tick and keeps them when it is taken away', async () => {
    await tp.tickSet(db, day(TODAY), ex[0]!, 'W1', true, { l: '20', r: '12' });
    expect(await cells()).toEqual({ W1: '20x12!' });
    expect((await row()).sets.W1!.at).toBeGreaterThan(0);
    await tp.tickSet(db, day(TODAY), ex[0]!, 'W1', false);
    expect(await cells()).toEqual({ W1: '20x12' });
  });
  it('writes over what is stored, not over what the page saw', async () => {
    await tp.tickSet(db, day(TODAY), ex[0]!, '1', true, { l: '40', r: '10' });
    await Promise.all([
      tp.tickSet(db, day(TODAY), ex[0]!, '2', true, { l: '42', r: '9' }),
      tp.typeSet(db, day(TODAY), ex[0]!, 'W1', { l: '20' }),
    ]);
    expect(await cells()).toEqual({ W1: '20xnull', '1': '40x10!', '2': '42x9!' });
  });
  it('writes nothing without a difference', async () => {
    await tp.typeSet(db, day(TODAY), ex[0]!, '1', { l: '40', r: '10' });
    const { updatedAt } = await row();
    expect(await tp.typeSet(db, day(TODAY), ex[0]!, '1', { l: '40' })).toEqual([]);
    expect(await tp.tickSet(db, day(TODAY), ex[0]!, '1', false)).toEqual([]);
    expect(await tp.skipExercise(db, day(TODAY), ex[0]!, false)).toEqual([]);
    expect((await row()).updatedAt).toBe(updatedAt);
  });
  it('a set taken away goes with its values, and comes back with the undo', async () => {
    await tp.changeSets(db, day(TODAY), ex[0]!, 1);
    await tp.tickSet(db, day(TODAY), ex[0]!, '3', true, { l: '44', r: '8' });
    const change = await tp.changeSets(db, day(TODAY), ex[0]!, -1);
    expect((await row()).added).toBe(null);
    expect(await cells()).toEqual({});
    expect(await back(change)).toBe(true);
    expect(await row()).toMatchObject({ added: 1 });
    expect(await cells()).toEqual({ '3': '44x8!' });
    // One set is the least.
    await tp.changeSets(db, day(TODAY), ex[1]!, -1);
    expect(await tp.changeSets(db, day(TODAY), ex[1]!, -1)).toEqual([]);
  });
  it('the note says "je Seite" while the exercise is done per side, and keeps its own text', async () => {
    const note = async () =>
      (await db.trainingPlans.get(planId))!.units.flatMap((u) => u.exercises).find((e) => e.id === ex[0])!
        .note;
    await tp.setNote(db, planId, ex[0]!, 'Ellbogen eng');
    await tp.setPerSide(db, planId, ex[0]!, true);
    expect(await note()).toBe('je Seite, Ellbogen eng');
    const cleared = await tp.setNote(db, planId, ex[0]!, '');
    expect(await note()).toBe('je Seite');
    expect(await back(cleared)).toBe(true);
    expect(await note()).toBe('je Seite, Ellbogen eng');
    await tp.setPerSide(db, planId, ex[0]!, false);
    expect(await note()).toBe('Ellbogen eng');
    await tp.setNote(db, planId, ex[0]!, '');
    expect(await note()).toBe('');
  });
  it('leaving an exercise out or doing another one keeps its sets', async () => {
    const ref = day(TODAY);
    await tp.tickSet(db, ref, ex[0]!, '1', true, { l: '40', r: '10' });
    await tp.skipExercise(db, ref, ex[0]!, true);
    await tp.skipExercise(db, ref, ex[0]!, false);
    expect(await cells()).toEqual({ '1': '40x10!' });
    await tp.swapExercise(db, ref, ex[0]!, swap('Kabelrudern'));
    await tp.tickSet(db, ref, ex[0]!, '1', true, { l: '30', r: '12' });
    // Another name for it: what was done stays.
    await tp.swapExercise(db, ref, ex[0]!, swap('Kabelrudern eng'));
    expect(await cells()).toEqual({ '1': '30x12!' });
    await tp.swapExercise(db, ref, ex[0]!, null);
    expect(await cells()).toEqual({ '1': '40x10!' });
  });
  it('an exercise that counts as left out by its x gets empty sets when taken in again, while open too', async () => {
    const ref = day(TODAY);
    await tp.typeSet(db, ref, ex[0]!, '1', { l: 'x', r: 'x' });
    await tp.typeSet(db, ref, ex[0]!, '2', { l: 'x', r: 'x' });
    await tp.skipExercise(db, ref, ex[0]!, false);
    expect(await cells()).toEqual({});
  });
  it('an exercise only for today comes after the others and can be taken away', async () => {
    const { change, exerciseId } = await tp.addExercise(db, day(TODAY), {
      ...{ name: 'Plank', sets: 2, from: 30, to: 60, seconds: true },
    });
    expect(await row(exerciseId)).toMatchObject({ name: 'Plank', extra: true, added: 2, position: 2 });
    await tp.removeAddedExercise(db, day(TODAY), exerciseId);
    expect((await row(exerciseId)).deleted).toBe(true);
    expect(change.length).toBe(2);
    // One of the plan is only left out.
    expect(await tp.removeAddedExercise(db, day(TODAY), ex[0]!)).toEqual([]);
  });
  it('of two open sessions the one with ticks or time shows, the other one stays', async () => {
    await tp.typeSet(db, day(YESTERDAY), ex[0]!, '1', { l: '40' });
    const copy = { ...(await session(sessionId(YESTERDAY))), id: sessionId(TODAY), date: TODAY };
    await saveRecord(db, 'trainingSessions', copy);
    const first = async () => tp.openSessionOf(await tp.readOpen(db, planId), plan.units[0]!.id)!.session.id;
    expect(await first()).toBe(sessionId(TODAY));
    await tp.tapClock(db, sessionId(YESTERDAY), T0);
    expect(await first()).toBe(sessionId(YESTERDAY));
    expect(await tp.readOpen(db, planId)).toHaveLength(2);
  });
  it('a session that is deleted takes nothing any more', async () => {
    await tp.typeSet(db, day(TODAY), ex[0]!, '1', { l: '40' });
    await tp.deleteSession(db, sessionId());
    expect(await tp.typeSet(db, sessionId(), ex[0]!, '1', { l: '50' })).toEqual([]);
    expect(await cells()).toEqual({ '1': '40xnull' });
  });
});

describe('the clock', () => {
  const kinds = (log: readonly ClockEvent[] | null) => log?.map((e) => e.kind).join();
  it('starts, pauses, resumes; only one runs', async () => {
    await tp.tapClock(db, day(TODAY), T0);
    await tp.tapClock(db, day(TODAY), T0 + MINUTE);
    await tp.tapClock(db, day(TODAY), T0 + 2 * MINUTE);
    expect(kinds((await session()).log)).toBe('start,pause,resume');
    await tp.tapClock(db, day(TODAY, 1), T0 + 3 * MINUTE);
    expect(kinds((await session()).log)).toBe('start,pause,resume,pause');
    expect(timerState((await session(sessionId(TODAY, 1))).log)).toBe('running');
  });
  it('never gets a log too long to store, and keeps the time', async () => {
    for (let i = 0; i < 230; i++) await tp.tapClock(db, day(TODAY), T0 + i * 1000);
    for (let i = 0; i < 20; i++) {
      await tp.finishSession(db, day(TODAY), { takeAll: false, today: TODAY, at: T0 + 230_000 });
      await tp.reopenSession(db, sessionId(), { today: TODAY, at: T0 + 230_000 });
    }
    await tp.finishSession(db, day(TODAY), { takeAll: false, today: TODAY, at: T0 + 230_000 });
    expect((await session()).minutes).toBe(2);
  }, 20_000);
  it('takes a changed log only when it fits', async () => {
    await tp.tapClock(db, day(TODAY), T0);
    await tp.editLog(db, sessionId(), (log) => [
      ...log,
      { t: T0 + MINUTE, kind: 'pause' },
      { t: T0 + 2 * MINUTE, kind: 'resume' },
    ]);
    expect(kinds((await session()).log)).toBe('start,pause,resume');
    expect(await tp.editLog(db, sessionId(), (log) => [...log, { t: T0, kind: 'pause' }])).toEqual([]);
    expect(await tp.editLog(db, sessionId(), () => null)).toEqual([]);
    expect(await changes()).toEqual([]);
  });
  it('with pauses entered by hand, finished and going on many times, it can still be finished', async () => {
    await tp.tapClock(db, day(TODAY), T0);
    for (let i = 1; i < 120; i++) {
      const pause = (log: readonly ClockEvent[]) =>
        addPause(log, T0 + i * MINUTE, T0 + i * MINUTE + 9000, Date.now());
      expect(await tp.editLog(db, sessionId(), pause)).not.toEqual([]);
    }
    for (let i = 0; i < 20; i++) {
      await tp.finishSession(db, day(TODAY), { takeAll: false, today: TODAY, at: T0 + (150 + i) * MINUTE });
      expect(await session()).toMatchObject({ state: 'done' });
      await tp.reopenSession(db, sessionId(), { today: TODAY, at: T0 + (150 + i) * MINUTE + 1 });
    }
    // 119 pauses of 9 s; every one counts, also those the log does not hold any more.
    expect(runTime(await session(), T0 + 169 * MINUTE)).toBe(169 * MINUTE - 119 * 9000 - 19);
  });
});

describe('finishing', () => {
  it('writes a row for every exercise and one entry', async () => {
    const id = await trained();
    expect(await session()).toMatchObject({ state: 'done', minutes: 50, unitName: 'A Rücken', logged: true });
    expect(await cells()).toEqual({ W1: 'xxx', '1': '40x10!', '2': '42x9!' });
    expect(await cells(ex[1])).toEqual({ '1': 'xxx', '2': 'xxx' });
    expect(await liveEntries()).toEqual([
      expect.objectContaining({ id: sessionEntryId(id), groupName: 'A Rücken', minutes: 50, date: TODAY }),
    ]);
  });
  it('takes over what is shown when asked, and says before how much is open', async () => {
    await trained(YESTERDAY);
    await tp.tickSet(db, day(TODAY), ex[0]!, '1', true, { l: '41', r: '10' });
    const opts = { takeAll: true, today: TODAY };
    expect(await tp.previewFinish(db, day(TODAY), opts)).toEqual({ open: 1, done: 2 });
    await tp.finishSession(db, day(TODAY), opts);
    expect(await cells()).toEqual({ W1: 'xxx', '1': '41x10!', '2': '42x9!' });
  });
  it('has no entry below one minute, the session is there all the same', async () => {
    await trained(TODAY, { minutes: 0 });
    expect(await session()).toMatchObject({ state: 'done', minutes: null });
    expect(await liveEntries()).toEqual([]);
  });
  it('can be taken back whole', async () => {
    await tp.tapClock(db, day(TODAY), T0);
    await tp.typeSet(db, day(TODAY), ex[0]!, '1', { l: '40' });
    const before = await stored();
    const change = await tp.finishSession(db, day(TODAY), {
      ...{ takeAll: false, today: TODAY, at: T0 + 9 * MINUTE },
    });
    expect(await liveEntries()).toHaveLength(1);
    expect(await back(change)).toBe(true);
    expect(await stored()).toEqual(before);
    expect(await trashCount(db)).toBe(0);
  });
});

describe('going on', () => {
  it('takes the entry away and brings it back when it is finished again, never two', async () => {
    const id = await trained();
    await patchRecord(db, 'exerciseEntries', sessionEntryId(id), { note: 'gut', kcal: 123 });
    await tp.reopenSession(db, id, { today: TODAY, at: T0 + 55 * MINUTE });
    expect(await liveEntries()).toEqual([]);
    expect(await cells()).toEqual({ '1': '40x10!', '2': '42x9!' });
    await tp.finishSession(db, day(TODAY), { takeAll: false, today: TODAY, at: T0 + 60 * MINUTE });
    expect(await liveEntries()).toEqual([expect.objectContaining({ minutes: 55, note: 'gut', kcal: 123 })]);
  });
  it('finishing, going on and finishing gives the same rows', async () => {
    const id = await trained();
    const before = (await stored()).rows;
    await tp.reopenSession(db, id, { today: TODAY, at: T0 + 55 * MINUTE });
    await tp.finishSession(db, id, { takeAll: false, today: TODAY, at: T0 + 55 * MINUTE });
    expect((await stored()).rows).toEqual(before);
  });
  it('pauses a clock that runs elsewhere', async () => {
    const id = await trained();
    await tp.tapClock(db, day(TODAY, 1), T0 + 51 * MINUTE);
    await tp.reopenSession(db, id, { today: TODAY, at: T0 + 55 * MINUTE });
    expect(timerState((await session()).log)).toBe('running');
    expect(timerState((await session(sessionId(TODAY, 1))).log)).toBe('paused');
  });
});

describe('the diary entry', () => {
  it('follows duration and day, and its own values count', async () => {
    const id = await trained();
    await tp.editMinutes(db, id, 40);
    await tp.editDate(db, id, YESTERDAY);
    expect(await entry()).toMatchObject({ minutes: 40, date: YESTERDAY });
    // Changed on the phone.
    await patchRecord(db, 'exerciseEntries', sessionEntryId(id), { minutes: 38 });
    expect((await tp.readPast(db, planId))[0]!.session).toMatchObject({ minutes: 38, date: YESTERDAY });
    await tp.editDate(db, id, TODAY);
    expect(await session()).toMatchObject({ minutes: 38, date: TODAY });
    expect(await entry()).toMatchObject({ minutes: 38, date: TODAY });
  });
  it('goes with the duration and comes back with it', async () => {
    const id = await trained();
    await tp.editMinutes(db, id, 0);
    expect(await liveEntries()).toEqual([]);
    await tp.editMinutes(db, id, 30);
    expect(await liveEntries()).toHaveLength(1);
  });
  it('deleted in the diary: the session keeps everything, no change revives it, only finishing again', async () => {
    const id = await trained();
    const before = await stored();
    await deleteRecord(db, 'exerciseEntries', sessionEntryId(id));
    const unlogged = before.session.map((s) => ({ ...s, logged: false }));
    expect(await stored()).toEqual({ ...before, session: unlogged, entry: [] });
    await tp.typeSet(db, id, ex[0]!, '1', { l: '45' });
    await tp.editMinutes(db, id, 44);
    await tp.editDate(db, id, YESTERDAY);
    await tp.deleteSession(db, id);
    await tp.restoreSession(db, id);
    expect(await liveEntries()).toEqual([]);
    expect(await session()).toMatchObject({ logged: false, minutes: 44, date: YESTERDAY, deleted: false });
    await tp.reopenSession(db, id, { today: TODAY });
    await tp.finishSession(db, id, { takeAll: false, today: TODAY });
    expect(await liveEntries()).toHaveLength(1);
  });
  it('a session taken over from elsewhere never gets one by a change', async () => {
    const id = await trained();
    await deleteRecord(db, 'exerciseEntries', sessionEntryId(id));
    await patchRecord(db, 'trainingSessions', id, { logged: null });
    await db.exerciseEntries.clear();
    await tp.editMinutes(db, id, 20);
    await tp.editDate(db, id, YESTERDAY);
    expect(await liveEntries()).toEqual([]);
    expect((await session()).logged).toBe(null);
  });
});

describe('changing a finished session', () => {
  const only = async () => {
    const list = await changes();
    expect(list).toHaveLength(1);
    return list[0]!;
  };
  it('keeps what was there, and the undo puts it back', async () => {
    const id = await trained();
    const before = await stored();
    const change = await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    expect(await cells()).toMatchObject({ '1': '44x10!' });
    expect(await only()).toMatchObject({
      ...{ kind: 'value', place: rowPlace(ex[0]!, '1'), label: 'Rudern, Satz 1', lost: null },
      ...{ before: { l: '40', r: '10' }, after: { l: '44', r: '10' } },
    });
    expect(await tp.typeSet(db, id, ex[0]!, '1', { l: '44' })).toEqual([]);
    expect(await back(change)).toBe(true);
    expect(await stored()).toEqual(before);
  });
  it('a set nobody did is done once it has repetitions', async () => {
    const id = await trained();
    await tp.typeSet(db, id, ex[1]!, '1', { l: '5' });
    expect(await cells(ex[1])).toEqual({ '1': '5x', '2': 'xxx' });
    await tp.typeSet(db, id, ex[1]!, '1', { r: '6' });
    expect(await cells(ex[1])).toEqual({ '1': '5x6!', '2': 'xxx' });
    await tp.typeSet(db, id, ex[1]!, '1', { l: '', r: '' });
    expect(await cells(ex[1])).toEqual({ '2': 'xxx' });
  });
  it.each<[string, (id: string) => Promise<unknown>]>([
    ['a value', (id) => tp.typeSet(db, id, ex[0]!, '2', { r: '3' })],
    ['an empty set', (id) => tp.typeSet(db, id, ex[0]!, '2', { l: '', r: '' })],
    ['one more set', (id) => tp.changeSets(db, id, ex[0]!, 1)],
    ['one set less', (id) => tp.changeSets(db, id, ex[0]!, -1)],
    ['left out', (id) => tp.skipExercise(db, id, ex[0]!, true)],
    ['not left out', (id) => tp.skipExercise(db, id, ex[1]!, false)],
    ['replaced', (id) => tp.swapExercise(db, id, ex[0]!, swap('Kabelrudern'))],
    ['added', (id) => tp.addExercise(db, id, { name: 'Plank', sets: 1, from: 1, to: 9, seconds: true })],
    ['the duration', (id) => tp.editMinutes(db, id, 12)],
    ['no duration', (id) => tp.editMinutes(db, id, null)],
    ['the clock', (id) => tp.editLog(db, id, (log) => [log[0]!, { t: T0 + 20 * MINUTE, kind: 'end' }])],
    ['the day', (id) => tp.editDate(db, id, YESTERDAY)],
  ])('%s: weeks later the trash puts it back', async (_, edit) => {
    const id = await trained();
    const before = await stored();
    await edit(id);
    const list = await changes();
    expect(list).toHaveLength(1);
    expect(await stored()).not.toEqual(before);
    expect(await tp.undoStoredChange(db, list[0]!.id)).toBeTruthy();
    expect(await stored()).toEqual(before);
    expect(await trashCount(db)).toBe(0);
  });
  it('takes the newer changes of the same place along, others stay', async () => {
    const id = await trained();
    await tp.typeSet(db, id, ex[0]!, '2', { l: '50' });
    await tp.typeSet(db, id, ex[0]!, '1', { l: '41' });
    const first = (await changes())[1]!;
    await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    await tp.undoStoredChange(db, first.id);
    expect(await cells()).toMatchObject({ '1': '40x10!', '2': '50x9!' });
    expect(await changes()).toHaveLength(1);
  });
  it('a whole row takes the changes of its sets along', async () => {
    const id = await trained();
    await tp.swapExercise(db, id, ex[0]!, swap('Kabelrudern'));
    const row0 = (await changes())[0]!;
    await tp.typeSet(db, id, ex[0]!, '1', { l: '30' });
    expect(await cells()).toMatchObject({ '1': '30x10!' });
    await tp.undoStoredChange(db, row0.id);
    expect(await cells()).toMatchObject({ '1': '40x10!' });
    expect((await row()).by).toBe(null);
    expect(await changes()).toEqual([]);
  });
  it('writes nothing over a value that changed since', async () => {
    const id = await trained();
    await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    await tp.editMinutes(db, id, 12);
    await tp.editDate(db, id, YESTERDAY);
    const list = await changes();
    const now = await row();
    // As if pulled from another device.
    await patchRecord(db, 'trainingRows', now.id, {
      sets: { ...now.sets, '1': { ...now.sets['1']!, l: '46' } },
    });
    await patchRecord(db, 'exerciseEntries', sessionEntryId(id), { minutes: 13, date: TOMORROW });
    for (const c of list) expect(await tp.undoStoredChange(db, c.id)).toBe(null);
    expect(await cells()).toMatchObject({ '1': '46x10!' });
    expect(await entry()).toMatchObject({ minutes: 13, date: TOMORROW });
    expect(await changes()).toHaveLength(3);
  });
  it('writes no whole row back over a set that changed since', async () => {
    const id = await trained();
    await tp.skipExercise(db, id, ex[0]!, true);
    const [change] = await changes();
    const now = await row();
    await patchRecord(db, 'trainingRows', now.id, { skipped: false });
    expect(await tp.undoStoredChange(db, change!.id)).toBe(null);
    await patchRecord(db, 'trainingRows', now.id, {
      ...{ skipped: true, sets: { ...now.sets, '1': { ...now.sets['1']!, l: '46' } } },
    });
    expect(await tp.undoStoredChange(db, change!.id)).toBe(null);
    expect(await cells()).toMatchObject({ '1': '46x10!' });
  });
  it('the undo of a taken back change brings both back', async () => {
    const id = await trained();
    await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    const before = await stored();
    const undone = await tp.undoStoredChange(db, (await only()).id);
    expect(await back(undone!)).toBe(true);
    expect(await stored()).toEqual(before);
  });
});

describe('what another device had (lost)', () => {
  /** As the sync stores it (`mergeTraining`). */
  async function lost(c: Pick<TrainingChange, 'kind' | 'place' | 'label' | 'before'>) {
    const id = `tl:${uuidv7()}`;
    await saveRecord(db, 'trainingChanges', {
      ...{ id, sessionId: sessionId(), after: null, at: T0, lost: true },
      ...c,
    });
    return id;
  }
  const cell = (l: string, r: string, done = true): SetCell => ({
    ...{ l, r, done, at: done ? T0 : null, open: null, auto: false },
  });
  const items = async () => (await tp.trashedTraining(db)).map((i) => i.kind);

  it('shows also in an open session and comes back over anything; what was there becomes a change', async () => {
    await tp.tickSet(db, day(TODAY), ex[0]!, '1', true, { l: '40', r: '10' });
    const id = await lost({
      ...{ kind: 'value', place: rowPlace(ex[0]!, '1'), label: 'Rudern, Satz 1', before: cell('39', '12') },
    });
    expect(await items()).toEqual(['change']);
    expect(await tp.undoStoredChange(db, id)).toBeTruthy();
    expect(await cells()).toEqual({ '1': '39x12!' });
    expect(await changes()).toEqual([
      expect.objectContaining({ lost: null, before: expect.objectContaining({ l: '40' }) }),
    ]);
    // An ordinary change shows once the session is finished.
    expect(await items()).toEqual([]);
    await tp.finishSession(db, day(TODAY), { takeAll: false, today: TODAY });
    expect(await items()).toEqual(['change']);
  });
  it('a typed value is done in a finished session', async () => {
    await trained();
    await lost({
      ...{ kind: 'value', place: rowPlace(ex[1]!, '1'), label: 'Klimmzug, Satz 1' },
      before: cell('5', '6', false),
    }).then((id) => tp.undoStoredChange(db, id));
    expect(await cells(ex[1])).toMatchObject({ '1': '5x6!' });
  });
  it('a set of an exercise that is not done instead any more brings that exercise back', async () => {
    await trained();
    const id = await lost({
      ...{ kind: 'value', place: rowPlace(ex[0]!, '2', true), label: 'Kabelrudern, Satz 2' },
      before: cell('30', '12'),
    });
    await tp.undoStoredChange(db, id);
    expect((await row()).by).toMatchObject({ name: 'Kabelrudern' });
    expect(await cells()).toEqual({ '2': '30x12!' });
    // And back again.
    await tp.undoStoredChange(db, (await changes())[0]!.id);
    expect(await cells()).toMatchObject({ '1': '40x10!', '2': '42x9!' });
  });
  it('a whole row, the day and the clock come back', async () => {
    const id = await trained();
    const { name, position, extra, target, added, skipped, sets } = await row();
    const by = { ...swap('Kabelrudern'), sets: { '1': cell('30', '12') } };
    await lost({
      ...{ kind: 'row', place: rowPlace(ex[0]!), label: 'Kabelrudern' },
      before: { name, position, extra, target, added, skipped, by, sets },
    }).then((l) => tp.undoStoredChange(db, l));
    expect(await cells()).toEqual({ '1': '30x12!' });
    await lost({ kind: 'date', place: 'date', label: 'Datum', before: { date: YESTERDAY } }).then((l) =>
      tp.undoStoredChange(db, l),
    );
    // That device had not finished: no duration yet.
    const log: ClockEvent[] = [
      { t: T0, kind: 'start' },
      { t: T0 + 20 * MINUTE, kind: 'pause' },
    ];
    await lost({
      ...{ kind: 'time', place: 'time', label: 'Dauer', before: { log, baseMs: null, minutes: null } },
    }).then((l) => tp.undoStoredChange(db, l));
    expect(await session()).toMatchObject({ state: 'done', minutes: 20, date: YESTERDAY });
    expect(await entry()).toMatchObject({ deleted: false, minutes: 20, date: YESTERDAY });
    expect((await changes(id)).map((c) => c.kind)).toEqual(['row', 'date', 'time']);
  });
});

describe('a deleted session', () => {
  it('lies in the trash and comes back with rows, changes, clock and entry', async () => {
    const id = await trained();
    await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    const before = await stored();
    await tp.deleteSession(db, id);
    expect(await liveEntries()).toEqual([]);
    expect(await tp.readPast(db, planId)).toEqual([]);
    expect(await tp.trashedTraining(db)).toEqual([
      expect.objectContaining({ kind: 'session', planName: 'Zwei Tage' }),
    ]);
    expect(await trashCount(db)).toBe(1);
    await tp.restoreSession(db, id);
    expect(await stored()).toEqual(before);
  });
  it('the toast brings it back the same way', async () => {
    const id = await trained();
    const before = await stored();
    expect(await back(await tp.deleteSession(db, id))).toBe(true);
    expect(await stored()).toEqual(before);
  });
  it('a duration changed on the phone counts when it comes back', async () => {
    const id = await trained();
    await tp.deleteSession(db, id);
    await patchRecord(db, 'exerciseEntries', sessionEntryId(id), { deleted: false, minutes: 33 });
    await tp.restoreSession(db, id);
    expect(await entry()).toMatchObject({ deleted: false, minutes: 33 });
    expect((await session()).minutes).toBe(33);
  });
  it('deleted for good nothing of it can be reached; the next one of the day is a new one', async () => {
    const id = await trained();
    await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    await tp.deleteSession(db, id);
    expect(await purgeRecords(db, [{ table: 'trainingSessions', id }])).toBe(1);
    expect(await trashCount(db)).toBe(0);
    expect(await tp.trashedTraining(db)).toEqual([]);
    expect(await tp.readPast(db, planId)).toEqual([]);
    // Another device may bring it back: what it holds is not emptied.
    expect((await row()).deleted).toBe(false);
    await tp.typeSet(db, day(TODAY), ex[0]!, '1', { l: '1' });
    expect(await session(sessionId(TODAY, 0, 1))).toMatchObject({ state: 'open' });
  });
  it('finished twice (a double click) there is one session', async () => {
    await tp.tickSet(db, day(TODAY), ex[0]!, '1', true, { l: '40', r: '10' });
    const opts = { takeAll: false, today: TODAY };
    expect(await tp.finishSession(db, day(TODAY), opts)).not.toEqual([]);
    expect(await tp.finishSession(db, day(TODAY), opts)).toEqual([]);
    expect(await db.trainingSessions.count()).toBe(1);
  });
  it('a clock forgotten for days and a duration typed over it: going on keeps the duration', async () => {
    const at = Date.now();
    await tp.tapClock(db, day(TODAY), at - 72 * 60 * MINUTE);
    await tp.finishSession(db, day(TODAY), { takeAll: false, today: TODAY, at });
    await tp.editMinutes(db, sessionId(), 60);
    await tp.reopenSession(db, sessionId(), { today: TODAY, at });
    const going = await session();
    expect(going).toMatchObject({ state: 'open', baseMs: 60 * MINUTE, log: [{ t: at, kind: 'start' }] });
    await tp.finishSession(db, sessionId(), { takeAll: false, today: TODAY, at: at + 5 * MINUTE });
    expect(await session()).toMatchObject({ minutes: 65 });
  });
});

describe('the trash', () => {
  it('"Alle löschen" takes the changes, the values they led to stay', async () => {
    const id = await trained();
    await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    expect(await purgeTrash(db)).toBe(1);
    expect(await changes()).toEqual([]);
    expect(await cells()).toMatchObject({ '1': '44x10!' });
    expect(await trashCount(db)).toBe(0);
  });
  it('a session that goes on hides its changes until it is finished', async () => {
    const id = await trained();
    await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    const [change] = await changes();
    await tp.reopenSession(db, id, { today: TODAY });
    expect(await trashCount(db)).toBe(0);
    expect(await tp.undoStoredChange(db, change!.id)).toBe(null);
    await purgeTrash(db);
    await tp.finishSession(db, id, { takeAll: false, today: TODAY });
    expect(await trashCount(db)).toBe(1);
  });
  it('sorts all kinds by time, the newest first', async () => {
    const id = await trained(YESTERDAY);
    await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    await new Promise((r) => setTimeout(r, 5));
    await tp.deleteSession(db, await trained());
    await new Promise((r) => setTimeout(r, 5));
    await tp.deletePlan(db, planId);
    expect((await tp.trashedTraining(db)).map((i) => i.kind)).toEqual(['plan', 'session', 'change']);
  });
});

describe('a deleted plan', () => {
  it('keeps its finished sessions and their entries, and comes back', async () => {
    const id = await trained();
    const before = await stored();
    const change = await tp.deletePlan(db, planId);
    expect(await stored()).toEqual(before);
    expect(await back(change)).toBe(true);
    await tp.deletePlan(db, planId);
    await restoreRecord(db, 'trainingPlans', planId);
    expect((await tp.readPast(db, planId)).map((p) => p.session.id)).toEqual([id]);
  });
  it('with finished sessions cannot be deleted for good, neither alone nor with "Alle löschen"', async () => {
    const id = await trained();
    await tp.deletePlan(db, planId);
    expect(await tp.trashedTraining(db)).toEqual([
      expect.objectContaining({ kind: 'plan', sessions: 1, purgeable: false }),
    ]);
    expect(await purgeRecords(db, [{ table: 'trainingPlans', id: planId }])).toBe(0);
    expect(await purgeTrash(db)).toBe(0);
    expect(await trashCount(db)).toBe(1);
    expect(await db.trainingPlans.get(planId)).toMatchObject({ purgedAt: null, units: plan.units });
    // Nor while that session is in the trash itself: it may come back.
    await tp.deleteSession(db, id);
    expect(await purgeRecords(db, [{ table: 'trainingPlans', id: planId }])).toBe(0);
    // Both at once go: the user deleted exactly this session.
    expect(await purgeTrash(db)).toBe(2);
    expect(await trashCount(db)).toBe(0);
  });
  it('nor while an open session holds a set that was done; one that was only begun goes with it', async () => {
    await tp.tickSet(db, day(TODAY), ex[0]!, '1', true, { l: '40', r: '10' });
    const change = await tp.tickSet(db, day(TODAY, 1), ex[2]!, '1', true, { l: '1', r: '1' });
    await back(change);
    await tp.deletePlan(db, planId);
    expect(await purgeTrash(db)).toBe(0);
    await tp.tickSet(db, sessionId(), ex[0]!, '1', false);
    expect(await purgeTrash(db)).toBe(1);
    expect(await session()).toMatchObject({ deleted: true, purgedAt: expect.any(Number) });
    expect(await trashCount(db)).toBe(0);
  });
  it('deleted for good elsewhere while it was used here stays within reach', async () => {
    await trained();
    await patchRecord(db, 'trainingPlans', planId, { deleted: true, purgedAt: 5 });
    expect(await tp.trashedTraining(db)).toEqual([
      expect.objectContaining({ kind: 'plan', purgeable: false }),
    ]);
    await restoreRecord(db, 'trainingPlans', planId);
    expect(await db.trainingPlans.get(planId)).toMatchObject({ deleted: false, purgedAt: null });
  });
  it('pauses its clock', async () => {
    await tp.tapClock(db, day(TODAY), T0);
    await tp.deletePlan(db, planId);
    expect(timerState((await session()).log)).toBe('paused');
  });
});

describe('the plan', () => {
  const now = async () => (await db.trainingPlans.get(planId))!;
  const names = async () => (await now()).units.map((u) => u.exercises.map((e) => e.name).join());

  it('changing it touches no finished session, and every step can be taken back', async () => {
    const id = await trained();
    const before = await stored();
    const [a, b] = plan.units.map((u) => u.id);
    const steps: [() => Promise<Change>, string[]][] = [
      [
        () => tp.changeExercise(db, planId, ex[0]!, { name: 'Rudern eng', sets: 5 }),
        ['Rudern eng,Klimmzug', 'Kniebeuge,Wadenheben'],
      ],
      [() => tp.moveExercise(db, planId, ex[0]!, b!, 1), ['Klimmzug', 'Kniebeuge,Rudern,Wadenheben']],
      [() => tp.moveExercise(db, planId, ex[0]!, a!), ['Klimmzug,Rudern', 'Kniebeuge,Wadenheben']],
      [
        async () => (await tp.replaceExercise(db, planId, ex[0]!, { name: 'Kabelzug' })).change,
        ['Kabelzug,Klimmzug', 'Kniebeuge,Wadenheben'],
      ],
      [() => tp.removeExercise(db, planId, ex[0]!), ['Klimmzug', 'Kniebeuge,Wadenheben']],
      [() => tp.removeUnit(db, planId, a!), ['Kniebeuge,Wadenheben']],
      [() => tp.moveUnit(db, planId, a!, 1), ['Kniebeuge,Wadenheben', 'Rudern,Klimmzug']],
      [
        () => tp.changeUnit(db, planId, a!, { code: 'Z', name: 'Anders' }),
        ['Rudern,Klimmzug', 'Kniebeuge,Wadenheben'],
      ],
      [() => tp.renamePlan(db, planId, 'Anders'), ['Rudern,Klimmzug', 'Kniebeuge,Wadenheben']],
    ];
    for (const [step, expected] of steps) {
      const change = await step();
      expect(await names()).toEqual(expected);
      expect(await stored(id)).toEqual(before);
      expect(await back(change)).toBe(true);
      expect(await now()).toEqual({ ...plan, updatedAt: expect.any(Number) });
    }
  });
  it('an exercise that comes back under its name has its old values', async () => {
    await trained();
    await tp.removeExercise(db, planId, ex[0]!);
    const { exerciseId } = await tp.addPlanExercise(db, planId, plan.units[1]!.id, exercise('rudern'));
    const wanted = { id: exerciseId, name: 'rudern' };
    expect(lastValues(await tp.readPast(db, planId), wanted, ['1', '2'])).toEqual({
      ...{ '1': { l: '40', r: '10' }, '2': { l: '42', r: '9' } },
    });
  });
  it('a removed unit leaves the order, and its open session keeps its name', async () => {
    const [a, b] = plan.units.map((u) => u.id);
    await tp.setCycle(db, planId, [a!, CYCLE_REST, b!]);
    await tp.tickSet(db, day(TODAY), ex[0]!, '1', true, { l: '40', r: '10' });
    await tp.removeUnit(db, planId, a!);
    expect((await now()).cycle).toEqual([CYCLE_REST, b]);
    await tp.editMinutes(db, sessionId(), 5);
    await tp.tapClock(db, sessionId(), T0);
    await tp.finishSession(db, sessionId(), { takeAll: false, today: TODAY, at: T0 + 30 * MINUTE });
    expect(await session()).toMatchObject({ state: 'done', unitName: 'A Rücken' });
    expect(await cells()).toEqual({ '1': '40x10!' });
    expect(await entry()).toMatchObject({ groupName: 'A Rücken', minutes: 30 });
  });
  it('what was done today in an exercise taken out of the plan still shows', async () => {
    await tp.tickSet(db, day(TODAY), ex[0]!, '1', true, { l: '40', r: '10' });
    await tp.typeSet(db, day(TODAY), ex[1]!, '1', { l: '' });
    await tp.removeExercise(db, planId, ex[0]!);
    const [open] = await tp.readOpen(db, planId);
    expect(tp.rowsBeside(open!.rows, (await now()).units[0]).map((r) => r.name)).toEqual(['Rudern']);
  });
  it('adds units, also to the order', async () => {
    const { unitId } = await tp.addUnit(db, planId, { code: 'C', name: '' });
    expect((await now()).cycle).toEqual([...plan.cycle, unitId]);
  });
  it('a copy has its own sessions, and no second entry, also later', async () => {
    const id = await trained();
    await trained(TOMORROW, { unit: 1 });
    await tp.removeUnit(db, planId, plan.units[1]!.id);
    const copy = (await tp.duplicatePlan(db, planId, 'Zwei Tage, Kopie')).planId;
    const past = await tp.readPast(db, copy);
    expect(past.map((p) => [p.session.date, p.session.minutes, p.session.logged, p.rows.length])).toEqual([
      [TODAY, 50, null, 2],
      [TOMORROW, 50, null, 2],
    ]);
    const plan2 = (await db.trainingPlans.get(copy))!;
    const first = plan2.units[0]!.exercises[0]!;
    expect(first.id).not.toBe(ex[0]);
    expect(lastValues(past, first, ['1'])).toEqual({ '1': { l: '40', r: '10' } });
    await tp.editMinutes(db, past[0]!.session.id, 20);
    expect(await liveEntries()).toHaveLength(2);
    expect((await session(id)).minutes).toBe(50);
  });
  it('comes back with sessions, rows and changes from a backup', async () => {
    const id = await trained();
    await tp.typeSet(db, id, ex[0]!, '1', { l: '44' });
    const before = await stored();
    const backup = parseBackup(JSON.stringify(await createBackup(db, 'test')));
    db = new UserDb(`training-plan-${uuidv7()}`);
    await restoreBackup(db, backup);
    expect(await stored()).toEqual(before);
    expect(await now()).toEqual(expect.objectContaining({ name: 'Zwei Tage' }));
  });
});

describe('200 steps at random', () => {
  /** Small seeded generator (mulberry32): a failing sequence can be run again. */
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const DAYS = [YESTERDAY, TODAY];

  it.each([1, 2, 3, 4])(
    'never two entries for a session, no done value lost (%i)',
    async (seed) => {
      const rnd = random(seed);
      const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(rnd() * list.length)];
      let clock = T0;
      /** What the person expects: the done values of every session, by `session|exercise|set`. */
      const made = new Map<string, string>();
      const undos: { change: Change; before: Map<string, string>; after: Map<string, string> }[] = [];

      /** All done values that are stored, those of deleted sessions too. */
      const values = async () => {
        const out = new Map<string, string>();
        for (const r of await db.trainingRows.toArray())
          for (const [set, c] of r.deleted ? [] : Object.entries(r.sets)) {
            const v = madeValue(c);
            if (v) out.set(`${r.sessionId}|${r.exerciseId}|${set}`, `${v.l}x${v.r}`);
          }
        return out;
      };
      const check = async (step: string) => {
        const seen = await values();
        for (const [place, value] of made)
          expect([step, place, seen.get(place)]).toEqual([step, place, value]);
        const entries = await liveEntries();
        const sessions = await db.trainingSessions.toArray();
        const byId = new Map(sessions.map((s) => [sessionEntryId(s.id), s]));
        expect(new Set(entries.map((e) => e.groupId)).size).toBe(entries.length);
        for (const e of entries)
          expect([step, byId.get(e.id)]).toMatchObject([step, { state: 'done', deleted: false }]);
        // And one for each that belongs into the diary.
        const wanted = sessions.filter(
          (s) => !s.deleted && s.state === 'done' && s.logged && (s.minutes ?? 0) >= 1,
        );
        const gone = wanted.filter((s) => !entries.some((e) => e.id === sessionEntryId(s.id)));
        for (const s of gone) expect(deletedInDiary.has(s.id)).toBe(true);
      };
      const deletedInDiary = new Set<string>();

      for (let i = 0; i < 200; i++) {
        clock += Math.floor(rnd() * 60_000);
        const date = pick(DAYS)!;
        const unit = Math.floor(rnd() * 2);
        const exercises = plan.units[unit]!.exercises;
        const e = pick(exercises)!.id;
        const set = pick(['1', '2'])!;
        const sessions = (await db.trainingSessions.toArray()).sort((a, b) => (a.id < b.id ? -1 : 1));
        const finished = pick(sessions.filter((s) => !s.deleted && s.state === 'done'));
        const at = (s: string) => `${s}|${e}|${set}`;
        const value = `${1 + Math.floor(rnd() * 90)}`;
        const before = new Map(made);
        const ofUnit = finished && finished.unitId === plan.units[unit]!.id;
        const kind = pick([
          ...['tick', 'tick', 'tick', 'tap', 'finish', 'finish', 'reopen', 'past', 'past', 'minutes', 'date'],
          ...['delete', 'restore', 'undo', 'undo', 'stored', 'diary', 'plan'],
        ])!;
        let change: Change | null = null;
        if (kind === 'tick') {
          const ref = day(date, unit);
          change = await tp.tickSet(db, ref, e, set, true, { l: value, r: '8' });
          const written = change.find((c) => c.table === 'trainingRows')?.record as
            { sessionId: string } | undefined;
          if (written) for (const [k, v] of await values()) if (k === at(written.sessionId)) made.set(k, v);
        } else if (kind === 'tap') change = await tp.tapClock(db, day(date, unit), clock);
        else if (kind === 'finish')
          change = await tp.finishSession(db, day(date, unit), {
            takeAll: rnd() < 0.5,
            today: TODAY,
            at: clock,
          });
        else if (kind === 'reopen' && finished)
          change = await tp.reopenSession(db, finished.id, { today: TODAY, at: clock });
        else if (kind === 'past' && ofUnit) {
          change = await tp.typeSet(db, finished.id, e, set, { l: value, r: '7' });
          if (change.length) made.set(at(finished.id), `${value}x7`);
        } else if (kind === 'minutes' && finished)
          change = await tp.editMinutes(db, finished.id, pick([null, 0, 20, 45])!);
        else if (kind === 'date' && finished) change = await tp.editDate(db, finished.id, date);
        else if (kind === 'delete' && finished) change = await tp.deleteSession(db, finished.id);
        else if (kind === 'restore') {
          const gone = pick(sessions.filter((s) => s.deleted && !s.purgedAt));
          if (gone) change = await tp.restoreSession(db, gone.id);
        } else if (kind === 'stored') {
          const item = pick((await tp.trashedTraining(db)).filter((x) => x.kind === 'change'));
          if (item?.kind === 'change') {
            const place = `${item.change.sessionId}|${/^row:(\w+)\/(\w+)$/.exec(item.change.place)?.slice(1).join('|')}`;
            change = await tp.undoStoredChange(db, item.id);
            // The person takes this one value back.
            if (change) {
              const now = (await values()).get(place);
              if (now) made.set(place, now);
              else made.delete(place);
            }
          }
        } else if (kind === 'diary' && finished && (await entry(finished.id))?.deleted === false) {
          await deleteRecord(db, 'exerciseEntries', sessionEntryId(finished.id));
          deletedInDiary.add(finished.id);
        } else if (kind === 'plan') {
          if (rnd() < 0.5) change = await tp.changeExercise(db, planId, e, { name: `Übung ${value}` });
          else {
            await tp.deletePlan(db, planId);
            const emptied = sessions.filter((s) => s.deleted).map((s) => s.id);
            await purgeTrash(db);
            await restoreRecord(db, 'trainingPlans', planId);
            expect((await db.trainingPlans.get(planId))!.purgedAt).toBe(null);
            // What was in the trash is gone because the person emptied it.
            for (const k of made.keys()) if (emptied.includes(k.split('|')[0]!)) made.delete(k);
          }
        } else if (kind === 'undo') {
          const last = undos.pop();
          if (last && (await back(last.change))) {
            // Only what that step changed goes back.
            for (const k of new Set([...last.before.keys(), ...last.after.keys()])) {
              const [was, became] = [last.before.get(k), last.after.get(k)];
              if (was === became) continue;
              if (was === undefined) made.delete(k);
              else made.set(k, was);
            }
          }
        }
        if (change?.length) undos.push({ change, before, after: new Map(made) });
        await check(`${seed}/${i} ${kind}`);
      }
      expect((await db.trainingSessions.toArray()).some((s) => s.state === 'done' && !s.deleted)).toBe(true);
    },
    60_000,
  );
});

describe('a removed unit', () => {
  const removed = () => tp.removedUnits(db, planId);
  const units = async () => (await db.trainingPlans.get(planId))!.units;

  it('is listed only while finished sessions of it live, with the name and day of the last one', async () => {
    await trained(YESTERDAY);
    expect(await removed()).toEqual([]);
    await tp.removeUnit(db, planId, plan.units[0]!.id);
    expect(await removed()).toEqual([{ unitId: plan.units[0]!.id, name: 'A Rücken', lastDate: YESTERDAY }]);
    await tp.removeUnit(db, planId, plan.units[1]!.id);
    expect(await removed()).toHaveLength(1);
    await tp.deleteSession(db, sessionId(YESTERDAY));
    expect(await removed()).toEqual([]);
  });

  it('comes back under its id with the exercises of its last session, at the end of the order', async () => {
    const id = await trained(YESTERDAY, { takeAll: true });
    await tp.removeUnit(db, planId, plan.units[0]!.id);
    const change = await tp.restoreUnit(db, planId, plan.units[0]!.id);
    const back = (await units()).at(-1)!;
    expect(back).toMatchObject({ id: plan.units[0]!.id, code: 'A', name: 'Rücken' });
    expect(back.exercises.map((e) => [e.id, e.name, e.sets, e.warmup, e.load])).toEqual([
      [ex[0], 'Rudern', 2, 1, 'kg'],
      [ex[1], 'Klimmzug', 2, 0, 'kg'],
    ]);
    expect((await db.trainingPlans.get(planId))!.cycle.at(-1)).toBe(plan.units[0]!.id);
    expect((await tp.readPast(db, planId)).map((p) => p.session.id)).toEqual([id]);
    expect(await removed()).toEqual([]);
    await undoChange(db, change);
    expect((await units()).map((u) => u.id)).toEqual([plan.units[1]!.id]);
  });

  it('leaves an exercise where it was moved to, and is not doubled', async () => {
    await trained(YESTERDAY, { takeAll: true });
    await tp.moveExercise(db, planId, ex[1]!, plan.units[1]!.id);
    await tp.removeUnit(db, planId, plan.units[0]!.id);
    await tp.restoreUnit(db, planId, plan.units[0]!.id);
    expect((await units()).at(-1)!.exercises.map((e) => e.id)).toEqual([ex[0]]);
    expect(await tp.restoreUnit(db, planId, plan.units[0]!.id)).toEqual([]);
    expect(await units()).toHaveLength(2);
  });
});
