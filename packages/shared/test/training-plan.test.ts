import { describe, expect, it } from 'vitest';
import {
  cleanLoad,
  cleanReps,
  closeSession,
  compareSets,
  effectiveSession,
  entryFor,
  exerciseEntrySchema,
  exerciseNote,
  exerciseNumbers,
  freeSessionId,
  idSchema,
  isLeftOut,
  isTextLoad,
  lastValues,
  loadColor,
  nextUnit,
  noteWithoutSide,
  placeBefore,
  readyForMore,
  reopenSession,
  sessionEntryId,
  setKeysOf,
  settleSession,
  shortId,
  shortIdSchema,
  stampTraining,
  tickCell,
  trainingChangeSchema,
  trainingKcal,
  trainingRowId,
  trainingRowSchema,
  trainingSessionSchema,
  typeCell,
  valuesIn,
  type ExerciseEntry,
  type PastSession,
  type PlanExercise,
  type PlanUnit,
  type RowContent,
  type SetCell,
  type TrainingChange,
  type TrainingPlan,
  type TrainingSession,
} from '../src/index.js';

// Everything here is invented.
const A = 'unitaaaaaa';
const B = 'unitbbbbbb';
const ROW = 'exrowing00';
const PRESS = 'express000';
const CURL = 'excurl0000';
const T0 = new Date(2026, 9, 7, 18, 0).getTime();
const MIN = 60_000;

const exercise = (id: string, name: string, over: Partial<PlanExercise> = {}): PlanExercise => ({
  id,
  name,
  warmup: 0,
  sets: 3,
  from: 8,
  to: 12,
  seconds: false,
  perSide: false,
  load: 'kg',
  superset: false,
  alt: null,
  note: '',
  clip: null,
  ...over,
});
const unit = (id: string, code: string, exercises: PlanExercise[]): PlanUnit => ({
  id,
  code,
  name: 'Oberkörper',
  exercises,
});
const session = (unitId: string, date: string, over: Partial<TrainingSession> = {}): TrainingSession => ({
  id: `ts:${unitId}:${date}:0`,
  updatedAt: 1,
  deleted: false,
  planId: 'plan',
  unitId,
  unitName: null,
  date,
  state: 'done',
  log: null,
  baseMs: null,
  minutes: null,
  logged: null,
  seen: null,
  marks: null,
  purgedAt: null,
  ...over,
});
const made = (l: string, r: string, over: Partial<SetCell> = {}): SetCell => ({
  l,
  r,
  done: true,
  at: null,
  open: null,
  auto: false,
  ...over,
});
const typed = (l: string | null, r: string | null): SetCell => ({ ...made('', ''), l, r, done: false });
const row = (exerciseId: string, name: string, over: Partial<RowContent> = {}) => ({
  sessionId: '',
  exerciseId,
  name,
  position: 0,
  extra: false,
  target: null,
  added: null,
  skipped: false,
  by: null,
  sets: {},
  ...over,
});
const by = (name: string, sets: RowContent['sets']): RowContent['by'] => ({
  name,
  clip: null,
  from: 8,
  to: 12,
  seconds: false,
  sets,
});
const past = (s: TrainingSession, ...rows: ReturnType<typeof row>[]): PastSession => ({
  session: s,
  rows: rows.map((r) => ({ ...r, sessionId: s.id })),
});
const rowing = { id: ROW, name: 'Rudern' };

describe('ids', () => {
  it('makes short ids, and composed ones that fit', () => {
    const ids = Array.from({ length: 200 }, () => shortId());
    expect(new Set(ids).size).toBe(200);
    for (const id of ids) expect(shortIdSchema.safeParse(id).success).toBe(true);
    const sid = `ts:${ids[0]}:2026-10-07:99`;
    expect(trainingSessionSchema.shape.id.safeParse(sid).success).toBe(true);
    expect(trainingRowId(sid, ids[1]!)).toBe(`tr:${ids[0]}:2026-10-07:99:${ids[1]}`);
    expect(sessionEntryId(sid)).toBe(`te:${ids[0]}:2026-10-07:99`);
    for (const id of [trainingRowId(sid, ids[1]!), sessionEntryId(sid)])
      expect(idSchema.safeParse(id).success).toBe(true);
  });

  it('takes the next free number of the day; a deleted session keeps its own', () => {
    expect(freeSessionId(A, '2026-10-07', [])).toBe(`ts:${A}:2026-10-07:0`);
    expect(freeSessionId(A, '2026-10-07', [`ts:${A}:2026-10-07:0`, `ts:${B}:2026-10-07:1`])).toBe(
      `ts:${A}:2026-10-07:1`,
    );
  });
});

describe('values', () => {
  it('reads what was typed as a load', () => {
    expect(cleanLoad(' 42.5 ')).toBe('42,5');
    expect(cleanLoad('20 + Mini')).toBe('20+Mini');
    expect(cleanLoad('X')).toBe('x');
    expect(cleanLoad('')).toBe('');
    expect(cleanLoad('Langhantel')).toBe('Langhantel');
    // A load the plan already has is written like there.
    expect(cleanLoad('ROT', ['rot'])).toBe('rot');
    expect(cleanLoad('12kg!')).toBeNull();
    expect(cleanLoad('x'.repeat(41))).toBeNull();
  });
  it('reads what was typed as repetitions', () => {
    expect(cleanReps(' 12 ')).toBe('12');
    expect(cleanReps('45s')).toBe('45');
    expect(cleanReps('X')).toBe('x');
    expect(cleanReps('zwölf')).toBeNull();
  });
  it('compares kilograms only with the same addition', () => {
    expect(compareSets(made('42', '8'), made('40', '12'))).toBe(1);
    expect(compareSets(made('40', '8'), made('40', '12'))).toBe(-1);
    expect(compareSets(made('7,5', '8'), made('10', '8'))).toBe(-1);
    expect(compareSets(made('20+Mini', '8'), made('10+Mini', '8'))).toBe(1);
    expect(compareSets(made('20+Mini', '8'), made('10', '8'))).toBe(0);
    expect(compareSets(made('rot', '9'), made('rot', '8'))).toBe(1);
    expect(compareSets(made('rot', '9'), made('blau', '8'))).toBe(0);
    expect(compareSets(made('40', '9'), undefined)).toBe(0);
  });
  it('tells a load without a number and its color', () => {
    expect(isTextLoad('rot')).toBe(true);
    expect(isTextLoad('20+Mini')).toBe(false);
    expect(isTextLoad('x')).toBe(false);
    expect(loadColor('Hellblau')).toBe('blue');
    expect(loadColor('schwarz')).toBe('black');
    expect(loadColor('Langhantel')).toBeNull();
  });
  it('numbers supersets together', () => {
    const list = [
      exercise('e1', 'a'),
      exercise('e2', 'b', { superset: true }),
      exercise('e3', 'c'),
      exercise('e4', 'd'),
    ];
    expect(exerciseNumbers(list)).toEqual(['1', '2A', '2B', '3']);
  });
  it('keeps a made set visible beyond the number of sets', () => {
    const e = exercise(ROW, 'Rudern', { warmup: 1, sets: 2 });
    expect(setKeysOf(e, undefined)).toEqual(['W1', '1', '2']);
    expect(setKeysOf(e, row(ROW, 'Rudern', { added: -1 }))).toEqual(['W1', '1']);
    expect(setKeysOf(e, row(ROW, 'Rudern', { sets: { '4': made('40', '9') } }))).toEqual([
      'W1',
      '1',
      '2',
      '3',
      '4',
    ]);
    // The exercise done instead has no warm-up sets.
    expect(setKeysOf(e, row(ROW, 'Rudern', { added: 1, by: by('Latzug', {}) }))).toEqual(['1', '2', '3']);
  });
});

describe('ticking', () => {
  it('writes the suggested values down for good', () => {
    expect(tickCell(undefined, { l: '40', r: '9' }, 5)).toEqual(made('40', '9', { at: 5 }));
    expect(tickCell(typeCell(undefined, { l: '42' }), { l: '40', r: '9' }, 5)).toEqual(
      made('42', '9', { at: 5 }),
    );
  });
  it('makes a filled-in set one of the person once it is changed', () => {
    expect(typeCell(made('40', '9', { auto: true }), { r: '10' })).toEqual(made('40', '10'));
    expect(tickCell(made('x', 'x', { done: false, auto: true }), { l: '40', r: '9' }, 5)).toMatchObject({
      l: '40',
      r: '9',
      auto: false,
      done: true,
    });
  });
});

describe('what was done last time', () => {
  const list = [
    past(
      session(A, '2026-10-01'),
      row(ROW, 'Rudern', { sets: { '1': made('40', '10'), '2': made('40', '9'), '3': made('40', '8') } }),
    ),
    past(
      session(A, '2026-10-05'),
      row(ROW, 'Rudern', {
        sets: { '1': made('42', '10'), '2': { ...made('x', 'x'), done: false }, '3': typed('44', '9') },
      }),
    ),
  ];
  it('takes each set from the last time it was done; x and not ticked do not count', () => {
    expect(lastValues(list, rowing, ['1', '2', '3'])).toEqual({
      '1': { l: '42', r: '10' },
      '2': { l: '40', r: '9' },
      '3': { l: '40', r: '8' },
    });
  });
  it('begins an additional set with the one before', () => {
    expect(lastValues(list, rowing, ['1', '2', '3', '4', '5'])['5']).toEqual({ l: '40', r: '8' });
    expect(lastValues(list, rowing, ['W1'])).toEqual({});
  });
  it('goes by the date of the session, whatever the order of the list, and up to a date only', () => {
    expect(lastValues([...list].reverse(), rowing, ['1'])['1']!.l).toBe('42');
    expect(lastValues(list, rowing, ['1'], '2026-10-04')['1']!.l).toBe('40');
  });
  it('finds it in another unit by its name, also when it was done instead or added', () => {
    const other = (r: ReturnType<typeof row>) => past(session(B, '2026-10-09'), r);
    const set = { '1': made('50', '8') };
    for (const r of [
      row('exother000', ' rudern ', { sets: set }),
      row(PRESS, 'Drücken', { by: by('Rudern', set) }),
      row('exadded000', 'Rudern', { extra: true, added: 1, sets: set }),
    ])
      expect(lastValues([...list, other(r)], rowing, ['1'])['1']).toEqual({ l: '50', r: '8' });
  });
  it('finds it again in its own unit under a new id', () => {
    expect(lastValues(list, { id: 'exnewid000', name: 'Rudern' }, ['1'])['1']!.l).toBe('42');
  });
  it('finds it by its id after it was renamed', () => {
    expect(lastValues(list, { id: ROW, name: 'Kabelrudern' }, ['1'])['1']!.l).toBe('42');
  });
  it('leaves out what was left out, done instead, open or deleted', () => {
    const set = { '1': made('99', '9') };
    for (const p of [
      past(session(A, '2026-10-09'), row(ROW, 'Rudern', { skipped: true, sets: set })),
      past(session(A, '2026-10-09'), row(ROW, 'Rudern', { by: by('Latzug', {}), sets: set })),
      past(session(A, '2026-10-09', { state: 'open' }), row(ROW, 'Rudern', { sets: set })),
      past(session(A, '2026-10-09', { deleted: true }), row(ROW, 'Rudern', { sets: set })),
    ])
      expect(lastValues([...list, p], rowing, ['1'])['1']!.l).toBe('42');
  });
  it('says when it is time for more', () => {
    const e = exercise(ROW, 'Rudern', { sets: 2, to: 10 });
    const top = past(
      session(A, '2026-10-09'),
      row(ROW, 'Rudern', { sets: { '1': made('42', '10'), '2': made('42', '11') } }),
    );
    expect(readyForMore([...list, top], e)).toBe(true);
    expect(readyForMore([...list, top], { ...e, load: 'body' })).toBe(false);
    expect(readyForMore([...list, top], { ...e, to: 11 })).toBe(false);
    expect(readyForMore(list, e)).toBe(false);
    expect(readyForMore([], e)).toBe(false);
  });
});

describe('the next unit', () => {
  const plan = (cycle: string[]): TrainingPlan => ({
    id: 'plan',
    updatedAt: 1,
    deleted: false,
    name: 'Zweier',
    units: [unit(A, 'A', []), unit(B, 'B', [])],
    cycle,
    purgedAt: null,
  });
  it('follows the last one done, without the days of rest', () => {
    const p = plan([A, 'rest', B, 'rest']);
    expect(nextUnit(p, [])).toBe(A);
    expect(nextUnit(p, [session(A, '2026-10-01')])).toBe(B);
    expect(nextUnit(p, [session(B, '2026-10-03'), session(A, '2026-10-01')])).toBe(A);
    expect(nextUnit(p, [session(A, '2026-10-01', { state: 'open' })])).toBe(A);
    expect(nextUnit(p, [session(A, '2026-10-01', { deleted: true })])).toBe(A);
    expect(nextUnit(p, [session(A, '2026-10-01', { planId: 'other' })])).toBe(A);
  });
  it('passes over a unit that is gone and works without an order', () => {
    expect(nextUnit(plan(['unitgone00', B]), [])).toBe(B);
    expect(nextUnit(plan([]), [])).toBe(A);
    expect(nextUnit({ ...plan([]), units: [] }, [])).toBeNull();
  });
});

describe('finishing and going on', () => {
  const u = unit(A, 'A1', [
    exercise(ROW, 'Rudern'),
    exercise(PRESS, 'Drücken', { sets: 2 }),
    exercise(CURL, 'Curls', { sets: 1 }),
  ]);
  const before = [
    past(
      session(A, '2026-10-01'),
      row(ROW, 'Rudern', { sets: { '1': made('40', '10'), '2': made('40', '9'), '3': made('40', '8') } }),
      row(PRESS, 'Drücken', { sets: { '1': made('30', '10'), '2': made('30', '10') } }),
    ),
  ];
  const open = session(A, '2026-10-07', {
    state: 'open',
    log: [{ kind: 'start', t: T0 }],
  });
  const mine = [
    row(ROW, 'Rudern', { sets: { '1': made('42', '10', { at: 7 }), '2': typed('44', null) } }),
    row(PRESS, 'Drücken', { position: 1, skipped: true }),
    row('exadded000', 'Dips', { extra: true, added: 2, position: 9, sets: { '1': made('0', '12') } }),
  ].map((r) => ({ ...r, sessionId: open.id }));
  const finish = (takeAll: boolean, s = open, rows = mine) =>
    closeSession({
      session: s,
      rows,
      unit: u,
      past: before,
      takeAll,
      at: T0 + 51 * MIN,
      today: '2026-10-07',
    });
  const sets = (f: ReturnType<typeof finish>, id: string) => f.rows.find((r) => r.exerciseId === id)!.sets;
  const reopen = (f: ReturnType<typeof finish>, today = '2026-10-07') =>
    reopenSession({
      session: { ...open, ...f.session },
      rows: f.rows,
      unit: u,
      at: T0 + 55 * MIN,
      today,
    });

  it('leaves open sets as not done and remembers what was typed in them', () => {
    const f = finish(false);
    expect(f.session).toMatchObject({
      state: 'done',
      minutes: 51,
      unitName: 'A1 Oberkörper',
      logged: true,
    });
    expect(sets(f, ROW)).toEqual({
      '1': made('42', '10', { at: 7 }),
      '2': { l: 'x', r: 'x', done: false, at: null, open: { l: '44', r: null }, auto: true },
      '3': { l: 'x', r: 'x', done: false, at: null, open: null, auto: true },
    });
    expect({ open: f.open, done: f.done }).toEqual({ open: 2, done: 2 });
  });

  it('takes over what was suggested when asked to', () => {
    const f = finish(true);
    expect(sets(f, ROW)['2']).toEqual(made('44', '9'));
    expect(sets(f, ROW)['3']).toEqual(made('40', '8', { auto: true }));
    expect(f.done).toBe(4);
  });

  it('writes a row for every exercise; one with an x in every set counts as left out', () => {
    const f = finish(false);
    expect(f.rows.map((r) => r.exerciseId)).toEqual([ROW, PRESS, CURL, 'exadded000']);
    expect(f.rows.map((r) => isLeftOut(r))).toEqual([false, true, true, false]);
    // Left out on purpose: nothing is written into it.
    expect(sets(f, PRESS)).toEqual({});
    expect(f.rows.every((r) => r.sessionId === open.id)).toBe(true);
  });

  it.each([true, false])('finishing, going on and finishing again gives the same rows (all: %s)', (all) => {
    const first = finish(all);
    for (const today of ['2026-10-07', '2026-10-20']) {
      const again = reopen(first, today);
      expect(again.session).toMatchObject({ state: 'open', minutes: null });
      const second = finish(all, { ...open, ...first.session, ...again.session }, again.rows);
      expect(second.rows).toEqual(first.rows);
      expect(finish(false, { ...open, ...again.session }, again.rows).rows).toEqual(first.rows);
    }
  });

  it('going on brings back everything as it was: ticks, typed values and what was added, left out or done instead', () => {
    const rows = [
      row(ROW, 'Rudern', { by: by('Latzug', { '1': made('50', '9'), '2': typed(null, '7') }), added: 1 }),
      row(PRESS, 'Drücken', { position: 1, skipped: true, sets: { '1': typed('30', null) } }),
      row(CURL, 'Curls', { position: 2, sets: { '1': typed('x', 'x') } }),
      row('exgone0000', 'Alte Übung', { position: 3, sets: { '1': typed('5', '5') } }),
    ].map((r) => ({ ...r, sessionId: open.id }));
    const f = finish(false, open, rows);
    expect(reopen({ ...f, rows: [...f.rows, rows[3]!] }).rows).toEqual(rows);
  });

  it('keeps the number of sets of a finished row when the plan has another one by now', () => {
    const f = finish(false);
    const more = { ...u, exercises: u.exercises.map((e) => ({ ...e, sets: e.sets + 2 })) };
    const s = { ...open, ...f.session };
    const again = reopenSession({
      session: s,
      rows: f.rows,
      unit: more,
      at: T0 + 55 * MIN,
      today: '2026-10-07',
    });
    expect(setKeysOf(more.exercises[0]!, again.rows[0])).toEqual(['1', '2', '3']);
  });

  it('leaves half a value of a finished session as it is, also without its unit', () => {
    const s = session(A, '2026-10-02', { minutes: 40, logged: null });
    const half = [row(CURL, 'Curls', { position: 2, sets: { '1': typed('12', '') } })].map((r) => ({
      ...r,
      sessionId: s.id,
    }));
    const again = reopenSession({ session: s, rows: half, unit: u, at: T0, today: '2026-10-07' });
    const f = finish(false, { ...s, ...again.session }, again.rows);
    expect(sets(f, CURL)).toEqual(half[0]!.sets);
    expect(f.session.minutes).toBe(40);
    expect(
      reopenSession({ session: s, rows: half, unit: null, at: T0, today: '2026-10-07' }).rows,
    ).toHaveLength(1);
  });

  it('suggests an older session only what was done up to its day', () => {
    const later = past(session(A, '2026-10-09'), row(ROW, 'Rudern', { sets: { '3': made('99', '1') } }));
    const f = closeSession({
      session: open,
      rows: [],
      unit: u,
      past: [...before, later],
      takeAll: true,
      at: T0,
      today: '2026-10-20',
    });
    expect(sets(f, ROW)['3']!.l).toBe('40');
  });

  it('does not rename or change what a finished row holds when the plan changes', () => {
    const f = finish(false);
    const renamed = { ...u, exercises: u.exercises.map((e) => ({ ...e, name: `${e.name} neu` })) };
    const again = closeSession({
      session: { ...open, ...f.session },
      rows: reopen(f).rows,
      unit: { ...renamed, name: 'Neu' },
      past: before,
      takeAll: false,
      at: T0 + 60 * MIN,
      today: '2026-10-07',
    });
    expect(again.rows).toEqual(f.rows);
    expect(again.session.unitName).toBe('A1 Oberkörper');
  });

  it('writes rows that pass the schema', () => {
    for (const r of [...finish(true).rows, ...finish(false).rows])
      expect(
        trainingRowSchema.safeParse({
          ...r,
          id: trainingRowId(r.sessionId, r.exerciseId),
          updatedAt: 1,
          deleted: false,
        }).success,
      ).toBe(true);
  });
});

describe('reading a finished session', () => {
  it('counts a set nobody finished as not done', () => {
    const rows = [row(ROW, 'Rudern', { sets: { '1': made('42', '8'), '2': typed('44', '9') } })];
    expect(valuesIn(rows, rowing)).toEqual({ '1': { l: '42', r: '8' } });
  });
});

describe('the diary entry of a session (entryFor)', () => {
  const s = session(A, '2026-10-07', {
    unitName: 'A1 Oberkörper',
    minutes: 51,
    logged: true,
    log: [
      { kind: 'start', t: T0 },
      { kind: 'end', t: T0 + 51 * MIN },
    ],
  });
  const open: TrainingSession = { ...s, state: 'open', minutes: null, logged: null };
  const write = { weightKg: 80, now: 99 };
  /** What a write of the plan leaves: alive, a tombstone, or `entry` itself. */
  const written = (after: TrainingSession, e?: ExerciseEntry, weightKg = 80) =>
    entryFor(after, e ? [e] : [], { ...write, weightKg })!;
  const entry = written(s);
  /** Changed or deleted in the diary: what the entry notes of the session stays as it was. */
  const inDiary = (patch: Partial<ExerciseEntry>): ExerciseEntry => ({ ...entry, updatedAt: 200, ...patch });
  const settled = (session: TrainingSession, ...entries: ExerciseEntry[]) => {
    const first = settleSession(session, entries);
    // Settled once, nothing is left to do.
    const again = settleSession(first.session, [first.entry!]);
    expect(again.session).toBe(first.session);
    expect(again.entry).toBe(first.entry);
    expect(again.lost).toEqual([]);
    return first;
  };

  it('finishing with a minute or more writes a package with one activity', () => {
    expect(entry).toMatchObject({
      id: sessionEntryId(s.id),
      groupId: sessionEntryId(s.id),
      groupName: 'A1 Oberkörper',
      typeKey: 'strength',
      name: 'Krafttraining',
      intensity: 'moderate',
      minutes: 51,
      date: '2026-10-07',
      weightKg: 80,
      kcal: trainingKcal(entry.met, 80, 51),
      loggedAt: T0 + 51 * MIN,
      photoIds: [],
      templateId: null,
      note: null,
    });
    expect(written({ ...s, log: null }).loggedAt).toBe(99);
    expect(exerciseEntrySchema.safeParse(entry).success).toBe(true);
  });
  it('finishing without a duration writes none, and without the weight of the day nobody does', () => {
    for (const minutes of [null, 0]) expect(entryFor({ ...s, minutes }, [], write)).toBeUndefined();
    expect(settleSession(s, []).entry).toBeUndefined();
  });
  it('a changed duration or date moves along, typed kcal stay', () => {
    const r = written({ ...s, minutes: 30, date: '2026-10-06' }, entry, 78);
    expect(r).toMatchObject({ minutes: 30, date: '2026-10-06', weightKg: 78, loggedAt: entry.loggedAt });
    expect(r.kcal).toBe(trainingKcal(entry.met, 78, 30));
    expect(written({ ...s, minutes: 30 }, inDiary({ kcal: 999 })).kcal).toBe(999);
    expect(written({ ...s, unitName: 'B' }, entry)).toBe(entry);
  });
  it('a duration of nothing and back: gone and there again', () => {
    const none = written({ ...s, minutes: 0 }, entry);
    expect(none).toMatchObject({ deleted: true });
    expect(written(s, none)).toMatchObject({ deleted: false, minutes: 51 });
  });
  it('going on and deleting the session take it away, finishing and restoring bring it back', () => {
    for (const without of [open, { ...s, deleted: true }]) {
      const own = inDiary({ note: 'gut', intensity: 'vigorous' });
      const { session, entry: gone } = settled(without, own);
      expect(session).toBe(without);
      expect(gone).toMatchObject({ deleted: true });
      expect(written(s, gone)).toMatchObject({ deleted: false, note: 'gut', intensity: 'vigorous' });
    }
  });
  it('changed in the diary: that goes into the session, and a later change builds on it', () => {
    const changed = inDiary({ minutes: 50, date: '2026-10-08', note: 'müde' });
    expect(effectiveSession(s, changed)).toMatchObject({ minutes: 50, date: '2026-10-08' });
    const r = settled(s, changed);
    expect(r).toMatchObject({ session: { minutes: 50, date: '2026-10-08' }, lost: [] });
    expect(r.entry).toMatchObject({ minutes: 50, date: '2026-10-08', note: 'müde' });
    expect(written({ ...r.session, minutes: 40 }, r.entry)).toMatchObject({
      ...{ minutes: 40, date: '2026-10-08', note: 'müde' },
    });
  });
  it('deleted in the diary: its values stay, and only finishing again brings it back', () => {
    const r = settled(s, inDiary({ minutes: 50, deleted: true }));
    expect(r).toMatchObject({ session: { minutes: 50, logged: false }, entry: { deleted: true } });
    expect(written({ ...r.session, minutes: 40 }, r.entry).deleted).toBe(true);
    expect(written({ ...r.session, logged: true }, r.entry)).toMatchObject({ deleted: false, minutes: 50 });
    // Brought back in the diary itself it follows the session again.
    const back = settled(r.session, { ...r.entry!, deleted: false, updatedAt: 300 });
    expect(back).toMatchObject({ session: { logged: true }, entry: { deleted: false } });
  });
  it('taken away with the session it does not count as deleted in the diary', () => {
    const gone = settled(open, entry).entry!;
    expect(settled(s, gone)).toMatchObject({ session: { logged: true }, entry: { deleted: false } });
  });
  it('of two versions the one a person changed last keeps its kcal and note, whichever is newer', () => {
    const own = inDiary({ kcal: 777, note: 'müde' });
    const moved = { ...written({ ...s, date: '2026-10-06' }, entry), updatedAt: 500 };
    for (const pair of [[own, moved] as const, [moved, own] as const])
      expect(settled({ ...s, date: '2026-10-06' }, ...pair).entry).toMatchObject({
        ...{ kcal: 777, note: 'müde', date: '2026-10-06', minutes: 51, updatedAt: 501 },
      });
  });
  it('a session taken over from elsewhere gets none, until it is trained again', () => {
    expect(entryFor({ ...s, logged: null, minutes: 40 }, [], write)).toBeUndefined();
  });

  describe('against a change of the plan', () => {
    const stamped = stampTraining('trainingSessions', undefined, { ...s, updatedAt: 100 }, 'aaaaaaaa');
    const planned = (at: number) =>
      stampTraining('trainingSessions', stamped, { ...stamped, minutes: 40, updatedAt: at }, 'aaaaaaaa');

    it('the later one counts, the other is kept, and each change is taken once', () => {
      const phone = inDiary({ minutes: 50 });
      const later = settled(planned(300), phone);
      expect(later.session.minutes).toBe(40);
      expect(later.lost).toEqual([expect.objectContaining({ kind: 'time', lost: true })]);
      expect(later.lost[0]!.before).toMatchObject({ minutes: 50 });
      const before = settled(planned(150), phone);
      expect(before.session.minutes).toBe(50);
      expect(before.lost[0]!.before).toMatchObject({ minutes: 40 });
      // The same version arrives once more.
      expect(settleSession(before.session, [before.entry!, phone]).session).toBe(before.session);
      for (const r of [later, before]) {
        expect(trainingSessionSchema.safeParse(r.session).success).toBe(true);
        expect(trainingChangeSchema.safeParse(r.lost[0]).success).toBe(true);
      }
    });
    it('of a session that goes on the duration is kept as a change', () => {
      const going = { ...stamped, state: 'open' as const, minutes: null };
      const r = settled(going, inDiary({ minutes: 50 }));
      expect(r.session).toMatchObject({ state: 'open', minutes: null });
      expect(r.entry!.deleted).toBe(true);
      expect(r.lost[0]!.before).toMatchObject({ minutes: 50 });
    });
  });
});

describe('taking back a change (placeBefore)', () => {
  const change = (
    id: string,
    place: string,
    at: number,
    over: Partial<TrainingChange> = {},
  ): TrainingChange => ({
    id,
    updatedAt: 1,
    deleted: false,
    sessionId: 's',
    kind: 'value',
    place,
    label: 'x',
    before: null,
    after: null,
    at,
    lost: null,
    purgedAt: null,
    ...over,
  });
  const all = [
    change('a', 'row:r/1', 1),
    change('b', 'row:r/2', 2),
    change('c', 'row:r/1', 3),
    change('d', 'row:r', 4, { kind: 'row' }),
    change('e', 'row:r/1', 5),
    change('other', 'row:r/1', 9, { sessionId: 't' }),
    change('gone', 'row:r/1', 9, { deleted: true }),
    change('lost', 'row:r/1', 6, { lost: true }),
  ];
  const ids = (id: string) =>
    placeBefore(
      all,
      all.find((c) => c.id === id)!,
    ).map((c) => c.id);
  it('takes the newer ones of the same place along', () => {
    expect(ids('e')).toEqual(['e']);
    expect(ids('b')).toEqual(['b']);
    expect(ids('a')).toEqual(['a', 'c', 'e']);
    // A whole row holds its sets: what was written into them since goes, too.
    expect(ids('d')).toEqual(['d', 'e']);
  });
  it('takes what another device had replaced alone', () => {
    expect(ids('lost')).toEqual(['lost']);
  });
});

describe('the note of an exercise', () => {
  it('has "je Seite" in front while it is done per side, once', () => {
    expect(exerciseNote({ note: '', perSide: true })).toBe('je Seite');
    expect(exerciseNote({ note: 'langsam', perSide: true })).toBe('je Seite, langsam');
    expect(exerciseNote({ note: 'langsam, Je Seite', perSide: true })).toBe('langsam, Je Seite');
    expect(exerciseNote({ note: 'langsam', perSide: false })).toBe('langsam');
    expect(exerciseNote({ note: 'x'.repeat(500), perSide: true })).toHaveLength(500);
  });
  it('loses only "je Seite"', () => {
    expect(noteWithoutSide('je Seite')).toBe('');
    expect(noteWithoutSide('je Seite, langsam')).toBe('langsam');
    expect(noteWithoutSide('langsam, je Seite, tief')).toBe('langsam, tief');
    expect(noteWithoutSide('10 je Seite langsam')).toBe('10 langsam');
    expect(noteWithoutSide('langsam, tief')).toBe('langsam, tief');
  });
});
