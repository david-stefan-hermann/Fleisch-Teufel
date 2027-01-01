/** Nothing that is derived from two versions of a training may be stored when no device can read it (docs/sync.md). */
import { describe, expect, it } from 'vitest';
import {
  entryFor,
  exerciseEntrySchema,
  finishClock,
  FULL_LOG,
  incomingWins,
  MAX_SEEN_DEVICES,
  MAX_SEEN_EDITS,
  meetTraining,
  reopenClock,
  runTime,
  settleSession,
  shortened,
  stampTraining,
  timerState,
  trainingChangeSchema,
  trainingSessionSchema,
  validLog,
  writeEntry,
  type ClockEvent,
  type ExerciseEntry,
  type TrainingChange,
  type TrainingSession,
} from '../src/index.js';

const MIN = 60_000;
const empty: TrainingSession = {
  ...{ id: 'ts:unitaaaaaa:2026-10-07:0', updatedAt: 0, deleted: false, planId: 'plan', unitId: 'unitaaaaaa' },
  ...{ unitName: 'A', date: '2026-10-07', state: 'done', log: null, baseMs: null, minutes: 50, logged: true },
  ...{ seen: null, marks: null, purgedAt: null },
};
const session = stampTraining('trainingSessions', undefined, { ...empty, updatedAt: 100 }, 'aaaaaaaa');
const entry = entryFor(session, [], { weightKg: 80, now: 100 })!;
const later = (a: ExerciseEntry, b: ExerciseEntry) => (incomingWins(a, b) ? b : a);

/** As an app version before the plan writes: over the entry, with `fromPlan` as it came. */
const foreign = (e: ExerciseEntry, patch: Partial<ExerciseEntry>, updatedAt: number): ExerciseEntry => ({
  ...e,
  ...patch,
  updatedAt,
});

describe('what a session remembers of devices', () => {
  it('stays within its bounds after any number of changes in the diary', () => {
    let [s, e] = [session, entry];
    for (let i = 1; i <= 60; i++) {
      const settled = settleSession(s, [e, foreign(e, { minutes: 50 + i }, 1000 * i)]);
      [s, e] = [settled.session, settled.entry!];
      expect(trainingSessionSchema.safeParse(s).error).toBeUndefined();
      expect(s.minutes).toBe(50 + i);
    }
    expect(Object.keys(s.seen!)).toHaveLength(1 + MAX_SEEN_EDITS);
    // They never push out a device: what that wrote would count as unknown.
    expect(s.seen).toHaveProperty('aaaaaaaa');
  });

  it('a change in the diary that was taken in and forgotten does not come back', () => {
    let [s, e] = [session, entry];
    const first = foreign(entry, { minutes: 75 }, 1000);
    for (let i = 1; i <= 20; i++) {
      const settled = settleSession(s, [e, i === 1 ? first : foreign(e, { date: '2026-10-08' }, 1000 * i)]);
      const back = stampTraining(
        'trainingSessions',
        settled.session,
        { ...settled.session, minutes: 50, date: '2026-10-07', updatedAt: 1000 * i + 500 },
        'aaaaaaaa',
      );
      [s, e] = [back, settleSession(back, [settled.entry!]).entry!];
    }
    const again = settleSession(s, [e, first]);
    expect(again.session).toMatchObject({ minutes: 50, date: '2026-10-07' });
    expect(again.lost.map((c) => c.before!.minutes)).toEqual([75]);
  });

  it('a change on this device is a write of this device', () => {
    let [s, e] = [session, entry];
    for (let i = 1; i <= 60; i++) {
      const written = writeEntry(s, e, { ...e, minutes: 50 + i, updatedAt: 1000 * i }, 'bbbbbbbb');
      expect(written.lost).toEqual([]);
      [s, e] = [written.session, written.entry];
    }
    expect(Object.keys(s.seen!)).toEqual(['bbbbbbbb', 'aaaaaaaa']);
    expect([s.minutes, e.minutes]).toEqual([110, 110]);
  });
});

describe('a clock with many events', () => {
  const long = (n: number): ClockEvent[] =>
    Array.from({ length: n }, (_, i) => ({ t: i * MIN, kind: !i ? 'start' : i % 2 ? 'pause' : 'resume' }));

  it.each([FULL_LOG, FULL_LOG + 1, FULL_LOG + 2, 199, 200])('of %i: the same duration and state', (n) => {
    const clock = { log: long(n), baseMs: 7 };
    const short = shortened(clock);
    expect(short.log!.length).toBeLessThanOrEqual(FULL_LOG);
    expect(validLog(short.log!, n * MIN)).toBe(true);
    expect(timerState(short.log)).toBe(timerState(clock.log));
    for (const at of [n * MIN, (n + 9) * MIN]) expect(runTime(short, at)).toBe(runTime(clock, at));
    expect(shortened(short)).toBe(short);
  });

  it('finished and going on again and again it never outgrows its schema', () => {
    let s: TrainingSession = { ...session, state: 'open', minutes: null, log: long(FULL_LOG) };
    for (let i = 0; i < 100; i++) {
      const at = (FULL_LOG + 2 * i) * MIN;
      s = shortened({ ...s, ...finishClock(s, at, true) });
      expect(trainingSessionSchema.safeParse(s).error).toBeUndefined();
      s = shortened({ ...s, ...reopenClock(s, at + MIN, true), minutes: null });
      expect(trainingSessionSchema.safeParse(s).error).toBeUndefined();
    }
  });

  it('full on one device, finished on the other: what both make of it can be stored', () => {
    const open = stampTraining<TrainingSession>(
      'trainingSessions',
      undefined,
      { ...empty, state: 'open', minutes: null, logged: null, updatedAt: 100 },
      'aaaaaaaa',
    );
    const ran = stampTraining(
      'trainingSessions',
      open,
      { ...open, log: long(199), updatedAt: 200 },
      'aaaaaaaa',
    );
    const done = stampTraining(
      'trainingSessions',
      open,
      { ...open, state: 'done', logged: true, updatedAt: 300 * MIN },
      'bbbbbbbb',
    );
    const { record } = meetTraining('trainingSessions', done, ran);
    expect(trainingSessionSchema.safeParse(record).error).toBeUndefined();
    expect(record).toMatchObject({ state: 'done' });
    expect(record.minutes).toBe(Math.round(runTime({ log: long(199), baseMs: null }, 300 * MIN) / MIN));
  });
});

describe('what would not pass its schema is not stored', () => {
  it('two versions: the winner stays as it is, and it is reported', () => {
    const bad = stampTraining(
      'trainingSessions',
      session,
      { ...session, date: 'x', updatedAt: 200 },
      'bbbbbbbb',
    );
    const good = stampTraining(
      'trainingSessions',
      session,
      { ...session, minutes: 51, updatedAt: 300 },
      'aaaaaaaa',
    );
    const met = meetTraining('trainingSessions', bad, good);
    expect(met.record).toBe(good);
    expect(met.refused).toHaveLength(1);
  });
  it('session and entry: both stay as they are', () => {
    const bad = foreign(entry, { minutes: 5000 }, 200);
    const settled = settleSession(session, [bad]);
    expect(settled.session).toBe(session);
    expect(settled.entry).toBe(bad);
    expect(settled.refused).not.toEqual([]);
  });
});

it('any sequence on any number of devices leaves records every device can read', () => {
  let seed = 4711;
  const rnd = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
  const pick = <T>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]!;
  const fits = (s: TrainingSession, e: ExerciseEntry, lost: readonly TrainingChange[]) => {
    expect(trainingSessionSchema.safeParse(s).error).toBeUndefined();
    expect(exerciseEntrySchema.safeParse(e).error).toBeUndefined();
    for (const c of lost) expect(trainingChangeSchema.safeParse(c).error).toBeUndefined();
  };
  for (let run = 0; run < 4; run++) {
    const all = Array.from({ length: 30 }, (_, i) => ({
      id: `device${String(i).padStart(2, '0')}`,
      ...{ s: session, e: entry },
    }));
    for (let at = 1000; at < 1400; at++) {
      const d = pick(all);
      const what = rnd();
      const patch = pick<Partial<ExerciseEntry>>([
        { minutes: 1 + Math.floor(rnd() * 300) },
        { date: pick(['2026-10-05', '2026-10-06']) },
        { deleted: !d.e.deleted },
        { note: `n${at}`, kcal: at },
      ]);
      if (what < 0.3) {
        const r = writeEntry(d.s, d.e, { ...d.e, ...patch, updatedAt: at }, d.id);
        expect(r.refused).toEqual([]);
        fits(r.session, r.entry, r.lost);
        [d.s, d.e] = [r.session, r.entry];
        continue;
      }
      const from = pick(all);
      const other = what < 0.6 ? foreign(from.e, patch, at) : from.e;
      const met = meetTraining('trainingSessions', d.s, from.s);
      const r = settleSession(met.record, [d.e, other]);
      expect([...(met.refused ?? []), ...r.refused]).toEqual([]);
      fits(r.session, r.entry!, [...met.lost, ...r.lost]);
      [d.s, d.e] = [r.session, r.entry!];
    }
    // Everybody hears of everybody: at rest, and the same everywhere.
    let server = { s: session, e: entry };
    for (let round = 0; round < 4; round++)
      for (const d of all) {
        const { session: s, entry: e } = settleSession(
          meetTraining('trainingSessions', server.s, d.s).record,
          [server.e, d.e],
        );
        server = { s, e: e! };
        const mine = settleSession(meetTraining('trainingSessions', d.s, s).record, [d.e, e!]);
        [d.s, d.e] = [mine.session, later(mine.entry!, e!)];
      }
    for (const d of all) expect([d.s, d.e], `run ${run}`).toEqual([server.s, server.e]);
    expect(Object.keys(server.s.seen!).length).toBeLessThanOrEqual(MAX_SEEN_DEVICES + MAX_SEEN_EDITS);
  }
});
