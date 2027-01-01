import { describe, expect, it } from 'vitest';
import {
  idSchema,
  incomingWins,
  isLeftOut,
  isMergedTable,
  mergeTraining,
  shownSets,
  stampTraining,
  trainingChangeSchema,
  trainingRowId,
  trainingRowSchema,
  trainingSessionSchema,
  type MergedTable,
  type SessionRow,
  type SetCell,
  type TrainingChange,
  type TrainingSession,
} from '../src/index.js';

// Two or three devices in small: each holds a version, the server merges like `push`.
const A = 'deviceaa';
const B = 'devicebb';
const C = 'devicecc';
const SID = 'ts:unitaaaaaa:2026-10-07:0';
const EX = 'exrowing00';

const cell = (l: string | null, r: string | null, over: Partial<SetCell> = {}): SetCell => ({
  l,
  r,
  done: true,
  at: null,
  open: null,
  auto: false,
  ...over,
});
const typed = (l: string | null, r: string | null) => cell(l, r, { done: false });
const out = (open: SetCell['open'] = null) => cell('x', 'x', { done: false, auto: true, open });
const emptyRow: SessionRow = {
  id: trainingRowId(SID, EX),
  updatedAt: 0,
  deleted: false,
  sessionId: SID,
  exerciseId: EX,
  name: 'Rudern',
  position: 0,
  extra: false,
  target: null,
  added: null,
  skipped: false,
  by: null,
  sets: {},
  seen: null,
  marks: null,
};
const emptySession: TrainingSession = {
  id: SID,
  updatedAt: 0,
  deleted: false,
  planId: 'plan',
  unitId: 'unitaaaaaa',
  unitName: null,
  date: '2026-10-07',
  state: 'open',
  log: [{ kind: 'start', t: 100 }],
  baseMs: null,
  minutes: null,
  logged: null,
  seen: null,
  marks: null,
  purgedAt: null,
};

/** What `writeRecord` does: a new version, stamped. */
const write =
  <T extends SessionRow | TrainingSession>(table: MergedTable) =>
  (device: string, at: number, prev: T | null, next: Partial<T>): T =>
    stampTraining(table, prev ?? undefined, { ...(prev ?? next), ...next, updatedAt: at } as T, device) as T;
const row = write<SessionRow>('trainingRows');
const ses = write<TrainingSession>('trainingSessions');
const first = (device: string, at: number, next: Partial<SessionRow>) =>
  row(device, at, null, { ...emptyRow, ...next });

/** Both orders of arrival must give the same record and the same changes. */
function meet<T extends SessionRow | TrainingSession>(
  table: MergedTable,
  a: T,
  b: T,
): { record: T; lost: TrainingChange[] } {
  const run = (stored: T, incoming: T) =>
    incomingWins(stored, incoming)
      ? mergeTraining(table, incoming, stored)
      : mergeTraining(table, stored, incoming);
  const one = run(a, b);
  expect(run(b, a)).toEqual(one);
  for (const c of one.lost) {
    expect(trainingChangeSchema.safeParse(c).error).toBeUndefined();
    expect(c).toMatchObject({ lost: true, sessionId: SID, deleted: false, purgedAt: null });
  }
  const schema = table === 'trainingRows' ? trainingRowSchema : trainingSessionSchema;
  expect(schema.safeParse(one.record).error).toBeUndefined();
  // Merging once more, with either of the two, changes nothing and reports nothing again.
  for (const old of [a, b]) {
    const again = run(old, one.record as T);
    expect(again).toEqual({ record: one.record, lost: [] });
  }
  return one as { record: T; lost: TrainingChange[] };
}
const rows = (a: SessionRow, b: SessionRow) => meet('trainingRows', a, b);
const sessions = (a: TrainingSession, b: TrainingSession) => meet('trainingSessions', a, b);

describe('stamping', () => {
  it('remembers who wrote what, only for what changed', () => {
    const one = first(A, 10, { sets: { '1': cell('40', '9') } });
    expect(one.seen).toEqual({ [A]: 10 });
    expect(one.marks).toEqual({ '*': `${A}:a` });
    const two = row(B, 20, one, { sets: { ...one.sets, '2': cell('40', '8') } });
    expect(two.seen).toEqual({ [A]: 10, [B]: 20 });
    expect(two.marks).toEqual({ '*': `${A}:a`, 'set/2': `${B}:k` });
    expect(row(B, 30, two, {}).marks).toEqual(two.marks);
  });
  it('never goes back, also when the clock of the device does', () => {
    const one = first(A, 1000, { sets: { '1': cell('40', '9') } });
    // The sync set the version back to the time of the server.
    const two = row(A, 501, { ...one, updatedAt: 500 }, { sets: { '1': cell('42', '9') } });
    expect(two.seen![A]).toBe(1001);
  });
  it('ignores what the caller brings along (an undo writes the old record)', () => {
    const one = first(A, 10, { sets: { '1': cell('40', '9') } });
    const two = row(A, 20, one, { sets: { '1': cell('42', '9') } });
    const undone = stampTraining('trainingRows', two, { ...one, updatedAt: 30 }, A);
    expect(undone.seen).toEqual({ [A]: 30 });
    expect(undone.marks).toMatchObject({ 'set/1': `${A}:u` });
    const bare = { ...two, marks: null, seen: null, updatedAt: 40 };
    expect(stampTraining('trainingRows', two, bare, B)).toMatchObject({
      marks: two.marks,
      seen: { [A]: 20, [B]: 40 },
    });
  });
  it('forgets the oldest device beyond the limit', () => {
    let r = first('device00', 1, {});
    for (let i = 1; i < 25; i++) r = row(`device${String(i).padStart(2, '0')}`, i + 1, r, {});
    expect(Object.keys(r.seen!)).toHaveLength(20);
    expect(r.seen).not.toHaveProperty('device00');
    expect(r.seen).toHaveProperty('device24');
  });
  it('is for sessions and rows only', () => {
    expect(['trainingSessions', 'trainingRows'].every((t) => isMergedTable(t as never))).toBe(true);
    expect(['trainingPlans', 'trainingChanges', 'weightEntries'].some((t) => isMergedTable(t as never))).toBe(
      false,
    );
  });
});

describe('one after the other', () => {
  it('takes the later version as it is', () => {
    const one = first(A, 10, { sets: { '1': cell('40', '9') } });
    const two = row(B, 20, one, { sets: { '1': cell('42', '9') } });
    expect(rows(one, two)).toEqual({ record: two, lost: [] });
  });
  it('takes an undo and a set that was taken away as they are', () => {
    const one = first(A, 10, { sets: { '1': cell('40', '9'), '2': cell('40', '8') } });
    const two = row(B, 20, one, { sets: { '1': cell('40', '9') } });
    expect(rows(one, two).record.sets).toEqual({ '1': cell('40', '9') });
  });
  it('a later change under an earlier time (clock set back) is not lost', () => {
    const one = first(A, 100, { sets: { '1': cell('40', '9') } });
    const two = { ...row(B, 101, one, { sets: { '1': cell('42', '9') } }), updatedAt: 90 };
    expect(rows(one, two)).toEqual({ record: { ...two, updatedAt: 101 }, lost: [] });
  });
  it('falls back to the later record without stamps', () => {
    const a = { ...emptyRow, updatedAt: 1 };
    const b = { ...emptyRow, updatedAt: 2, sets: { '1': cell('1', '1') } };
    expect(mergeTraining('trainingRows', b, a)).toEqual({ record: b, lost: [] });
  });
});

describe('two devices at the same exercise', () => {
  const base = first(A, 10, { sets: { '1': cell('40', '9') } });

  it('keeps different sets of both', () => {
    const a = row(A, 20, base, { sets: { ...base.sets, '2': cell('40', '8') } });
    const b = row(B, 30, base, { sets: { ...base.sets, '3': cell('40', '7') } });
    const { record, lost } = rows(a, b);
    expect(record.sets).toEqual({ '1': cell('40', '9'), '2': cell('40', '8'), '3': cell('40', '7') });
    expect(record).toMatchObject({ updatedAt: 31, seen: { [A]: 20, [B]: 30 } });
    expect(lost).toEqual([]);
  });

  it('the same set: the later value counts, the other one is kept as a change', () => {
    const a = row(A, 20, base, { sets: { '1': cell('42', '9') } });
    const b = row(B, 30, base, { sets: { '1': cell('44', '6') } });
    const { record, lost } = rows(a, b);
    expect(record.sets['1']).toEqual(cell('44', '6'));
    expect(lost).toMatchObject([
      {
        kind: 'value',
        place: `row:${EX}/1`,
        label: 'Rudern, Satz 1',
        before: cell('42', '9'),
        after: cell('44', '6'),
        at: 30,
        updatedAt: 20,
      },
    ]);
  });

  it('the same value twice is no conflict', () => {
    const a = row(A, 20, base, { sets: { '1': cell('42', '9', { at: 20 }) } });
    const b = row(B, 30, base, { sets: { '1': cell('42', '9', { at: 30 }) } });
    expect(rows(a, b).lost).toEqual([]);
  });

  it('a done set beats one that was only typed, whichever is later', () => {
    const a = row(A, 20, base, { sets: { ...base.sets, '2': cell('42', '9') } });
    const b = row(B, 30, base, { sets: { ...base.sets, '2': typed('44', null) } });
    const { record, lost } = rows(a, b);
    expect(record.sets['2']).toEqual(cell('42', '9'));
    expect(lost).toMatchObject([{ before: typed('44', null), after: cell('42', '9') }]);
  });

  it('an undo on one device holds against a change of another set on the other', () => {
    const a1 = row(A, 20, base, { sets: { '1': cell('99', '9') } });
    const b = row(B, 40, a1, { sets: { ...a1.sets, '2': cell('40', '8') } });
    const a2 = row(A, 30, a1, { sets: base.sets });
    expect(rows(a2, b)).toMatchObject({
      record: { sets: { '1': cell('40', '9'), '2': cell('40', '8') } },
      lost: [],
    });
  });

  it('a device that types again after it lost reports only what it did not know', () => {
    const a = row(A, 20, base, { sets: { '1': cell('42', '9') } });
    const b = row(B, 30, base, { sets: { '1': cell('44', '6') } });
    const merged = rows(a, b);
    const b2 = row(B, 40, b, { sets: { '1': cell('45', '6') } });
    const again = rows(merged.record, b2);
    expect(again.record.sets['1']).toEqual(cell('45', '6'));
    expect(again.lost).toEqual([]);
  });

  it('works with three devices', () => {
    const a = row(A, 20, base, { sets: { ...base.sets, '2': cell('a', '1') } });
    const b = row(B, 30, base, { sets: { ...base.sets, '2': cell('b', '1') } });
    const c = row(C, 40, base, { sets: { ...base.sets, '3': cell('c', '1') } });
    const ab = rows(a, b);
    const abc = rows(ab.record, c);
    expect(abc.record.sets).toMatchObject({ '2': cell('b', '1'), '3': cell('c', '1') });
    expect([...ab.lost, ...abc.lost].map((x) => (x.before as SetCell).l)).toEqual(['a']);
    // In another order the same values.
    const bc = rows(b, c);
    const all = rows(bc.record, a);
    expect(all.record.sets).toEqual(abc.record.sets);
    expect(all.lost.map((x) => x.id)).toEqual(ab.lost.map((x) => x.id));
  });

  it('a set taken away stays away after two merges', () => {
    const two = row(A, 15, base, { sets: { ...base.sets, '2': cell('40', '8') } });
    const gone = row(A, 20, two, { sets: base.sets });
    const a = row(A, 25, gone, { added: 2 });
    const b = row(B, 30, gone, { position: 3 });
    const c = row(C, 40, two, { extra: true });
    expect(rows(rows(a, b).record, c).record.sets).toEqual(base.sets);
  });

  it('two devices that begin the same row offline keep both', () => {
    const a = first(A, 20, { sets: { '1': cell('40', '9') } });
    const b = first(B, 30, { sets: { '2': cell('41', '9') } });
    expect(rows(a, b)).toMatchObject({
      record: { sets: { '1': cell('40', '9'), '2': cell('41', '9') } },
      lost: [],
    });
  });
});

describe('one finishes, the other goes on offline', () => {
  const base = first(A, 10, { sets: { '1': cell('40', '9') } });

  it('a set ticked later takes nothing of what finishing wrote', () => {
    const a = row(A, 20, base, {
      sets: { ...base.sets, '2': cell('40', '8'), '3': out() },
    });
    const b = row(B, 30, base, { sets: { ...base.sets, '3': cell('38', '8') } });
    expect(rows(a, b)).toMatchObject({
      record: { sets: { '1': cell('40', '9'), '2': cell('40', '8'), '3': cell('38', '8') } },
      lost: [],
    });
  });

  it('a set ticked before counts more than what finishing later filled in', () => {
    for (const filled of [out(), cell('40', '8', { auto: true })]) {
      const a = row(A, 30, base, { sets: { ...base.sets, '2': filled } });
      const b = row(B, 20, base, { sets: { ...base.sets, '2': cell('38', '8') } });
      expect(rows(a, b)).toMatchObject({ record: { sets: { '2': cell('38', '8') } }, lost: [] });
    }
  });

  it('what was typed and left open by finishing is kept, too', () => {
    const a = row(A, 30, base, { sets: { ...base.sets, '2': out({ l: '50', r: null }) } });
    const b = row(B, 20, base, { sets: { ...base.sets, '2': cell('38', '8') } });
    expect(rows(a, b).lost).toMatchObject([{ before: typed('50', null), after: cell('38', '8') }]);
  });

  it('an exercise left out comes back with a set done elsewhere', () => {
    const a = row(A, 30, base, { skipped: true });
    const b = row(B, 20, base, { sets: { ...base.sets, '2': cell('38', '8') } });
    const { record } = rows(a, b);
    expect(isLeftOut(record)).toBe(false);
    expect(record.sets['2']).toEqual(cell('38', '8'));
    // Nothing done meanwhile: it stays left out.
    const c = row(B, 20, base, { sets: { ...base.sets, '2': typed('38', null) } });
    expect(rows(a, c).record.skipped).toBe(true);
  });

  it('a row taken away comes back with what was entered elsewhere', () => {
    const a = row(A, 30, base, { deleted: true });
    const b = row(B, 20, base, { sets: { ...base.sets, '2': cell('38', '8') } });
    expect(rows(a, b).record).toMatchObject({ deleted: false, sets: { '2': cell('38', '8') } });
    expect(rows(a, row(B, 20, base, { position: 4 })).record.deleted).toBe(true);
  });
});

describe('done instead', () => {
  const base = first(A, 10, { sets: {} });
  const by = (name: string, sets: SessionRow['sets'] = {}) => ({
    name,
    clip: null,
    from: 8,
    to: 12,
    seconds: false,
    sets,
  });

  it('sets of the same replacement come together', () => {
    const both = row(A, 15, base, { by: by('Latzug') });
    const a = row(A, 20, both, { by: by('Latzug', { '1': cell('50', '9') }) });
    const b = row(B, 30, both, { by: by('Latzug', { '2': cell('50', '8') }) });
    expect(rows(a, b)).toMatchObject({
      record: { by: { name: 'Latzug', sets: { '1': cell('50', '9'), '2': cell('50', '8') } } },
      lost: [],
    });
  });

  it('a replacement without values gives way to sets done elsewhere', () => {
    const a = row(A, 30, base, { by: by('Latzug') });
    const b = row(B, 20, base, { sets: { '1': cell('40', '9') } });
    const { record, lost } = rows(a, b);
    expect(shownSets(record)).toMatchObject({ name: 'Rudern', sets: { '1': cell('40', '9') } });
    expect(lost).toEqual([]);
  });

  it('values under both: the later one shows, the whole other row is kept', () => {
    const a = row(A, 30, base, { by: by('Latzug', { '1': cell('50', '9') }) });
    const b = row(B, 20, base, { sets: { '1': cell('40', '9') } });
    const { record, lost } = rows(a, b);
    expect(shownSets(record).name).toBe('Latzug');
    expect(lost).toMatchObject([
      {
        kind: 'row',
        place: `row:${EX}`,
        label: 'Rudern',
        before: { by: null, sets: { '1': cell('40', '9') } },
      },
    ]);
    expect(lost[0]!.after).toMatchObject({ by: { name: 'Latzug' } });
  });

  it('two different replacements: the same', () => {
    const a = row(A, 30, base, { by: by('Latzug', { '1': cell('50', '9') }) });
    const b = row(B, 20, base, { by: by('Klimmzug', { '1': cell('0', '9') }) });
    const { record, lost } = rows(a, b);
    expect(record.by).toEqual(a.by);
    expect(lost).toMatchObject([{ kind: 'row', before: { by: { name: 'Klimmzug' } } }]);
  });

  it('a replacement taken back while the other device filled it is kept', () => {
    const both = row(A, 15, base, { by: by('Latzug') });
    const a = row(A, 30, both, { by: null, sets: { '1': cell('40', '9') } });
    const b = row(B, 20, both, { by: by('Latzug', { '1': cell('50', '9') }) });
    const { record, lost } = rows(a, b);
    expect(record.by).toBeNull();
    expect(lost).toMatchObject([{ kind: 'row', before: { by: { sets: { '1': cell('50', '9') } } } }]);
  });
});

describe('any order of work and sync', () => {
  /** Small repeatable random numbers. */
  const random = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
  const pick = <T>(rnd: () => number, list: readonly T[]) => list[Math.floor(rnd() * list.length)]!;

  it('three devices end with the same record, and no value done is gone unless somebody who saw it replaced it', () => {
    for (let run = 0; run < 400; run++) {
      const rnd = random(run + 1);
      const devices = new Map<string, { local: SessionRow | null; pending: boolean }>(
        [A, B, C].map((d) => [d, { local: null, pending: false }]),
      );
      let server: SessionRow | null = null;
      const lost = new Map<string, TrainingChange>();
      const entered = new Set<string>();
      const replaced = new Set<string>();
      let now = 1000;
      const join = (x: SessionRow, y: SessionRow) => {
        const r = incomingWins(x, y)
          ? mergeTraining('trainingRows', y, x)
          : mergeTraining('trainingRows', x, y);
        for (const c of r.lost) if (!lost.has(c.id)) lost.set(c.id, c);
        return r.record;
      };
      const sync = (d: string) => {
        const me = devices.get(d)!;
        // Sometimes the connection ends between push and pull.
        if (me.pending && me.local) server = server ? join(server, me.local) : me.local;
        me.pending = false;
        if (rnd() < 0.2 || !server) return;
        me.local = me.local ? join(me.local, server) : server;
      };
      for (let step = 0; step < 14; step++) {
        const d = pick(rnd, [A, B, C]);
        const me = devices.get(d)!;
        if (rnd() < 0.35) {
          sync(d);
          continue;
        }
        // Clocks that differ by a little.
        now += 10;
        const at = now + Math.floor(rnd() * 60) - 30;
        const old = me.local ?? emptyRow;
        const shown = old.by ? 'by' : 'sets';
        const value = (c?: SetCell) => c?.done && !c.auto && replaced.add(c.l!);
        let next: Partial<SessionRow>;
        const what = rnd();
        if (what < 0.6) {
          const key = pick(rnd, ['1', '2', '3']);
          const load = `v${run}-${step}`;
          entered.add(load);
          const sets = shown === 'by' ? old.by!.sets : old.sets;
          value(sets[key]);
          const filled = { ...sets, [key]: cell(load, '9') };
          next = old.by ? { by: { ...old.by, sets: filled } } : { sets: filled };
        } else if (what < 0.7) {
          const sets = { ...(old.by?.sets ?? old.sets) };
          for (const k of ['1', '2', '3']) if (!sets[k]?.done) sets[k] = out();
          next = old.by ? { by: { ...old.by, sets } } : { sets };
        } else if (what < 0.8) {
          next = { skipped: !old.skipped };
        } else {
          Object.values(shownSets(old).sets).forEach(value);
          next = {
            by: old.by
              ? null
              : { name: pick(rnd, ['P', 'Q']), clip: null, from: 1, to: 2, seconds: false, sets: {} },
          };
        }
        me.local = stampTraining(
          'trainingRows',
          me.local ?? undefined,
          { ...old, ...next, updatedAt: at },
          d,
        );
        me.pending = true;
      }
      for (let i = 0; i < 2; i++)
        for (const [d, me] of devices) {
          if (me.pending && me.local) server = server ? join(server, me.local) : me.local;
          me.pending = false;
          if (server) me.local = me.local ? join(me.local, server) : server;
          expect(me.local, d).toEqual(server);
        }
      const kept = JSON.stringify([shownSets(server!), ...lost.values()]);
      for (const load of entered) if (!replaced.has(load)) expect(kept, `run ${run}`).toContain(`"${load}"`);
      for (const c of lost.values()) expect(trainingChangeSchema.safeParse(c).success).toBe(true);
    }
  });
});

describe('the session', () => {
  const base = ses(A, 10, null, emptySession);
  const ended = [...base.log!, { kind: 'end' as const, t: 500 }];
  const paused = [...base.log!, { kind: 'pause' as const, t: 300 }];
  const done = { state: 'done' as const, log: ended, minutes: 51, unitName: 'A1', logged: true };

  it('stays finished when the other device only paused, whichever is later', () => {
    for (const [x, y] of [
      [20, 30],
      [30, 20],
    ] as const) {
      const { record, lost } = sessions(ses(A, x, base, done), ses(B, y, base, { log: paused }));
      expect(record).toMatchObject(done);
      expect(lost).toMatchObject([
        { kind: 'time', place: 'time', label: 'Dauer', before: { log: paused, baseMs: null, minutes: null } },
      ]);
    }
  });
  it('reports no clock that is only the beginning of the other', () => {
    const a = ses(A, 20, base, done);
    const b = ses(B, 30, base, { log: [...base.log!], baseMs: 0 });
    expect(sessions(a, b).lost).toEqual([]);
  });
  it('finished on both: one session, the other duration is kept', () => {
    const a = ses(A, 20, base, done);
    const b = ses(B, 30, base, { ...done, log: [...base.log!, { kind: 'end', t: 900 }], minutes: 60 });
    const { record, lost } = sessions(a, b);
    expect(record).toMatchObject({ state: 'done', minutes: 60 });
    expect(lost).toMatchObject([{ kind: 'time', before: { minutes: 51 }, after: { minutes: 60 } }]);
  });
  it('a deleted one stays deleted and brings the change of the other along', () => {
    const d = ses(A, 15, base, done);
    const a = ses(A, 20, d, { deleted: true });
    const b = ses(B, 30, d, { date: '2026-10-06' });
    expect(sessions(a, b)).toMatchObject({ record: { deleted: true, date: '2026-10-06' }, lost: [] });
  });
  it('the day changed on both: the later one, the other is kept', () => {
    const a = ses(A, 20, base, { date: '2026-10-05' });
    const b = ses(B, 30, base, { date: '2026-10-06' });
    const { record, lost } = sessions(a, b);
    expect(record.date).toBe('2026-10-06');
    expect(lost).toMatchObject([
      { kind: 'date', place: 'date', before: { date: '2026-10-05' }, after: { date: '2026-10-06' } },
    ]);
  });
  it('begun on both, taken back on one: it is there', () => {
    const a = ses(A, 40, base, { deleted: true });
    const b = ses(B, 30, null, emptySession);
    expect(sessions(a, b).record.deleted).toBe(false);
  });
  it('finished on one, begun on the other without knowing of it: finished', () => {
    const a = ses(A, 20, base, done);
    const b = ses(B, 30, null, { ...emptySession, log: [{ kind: 'start', t: 250 }] });
    const { record, lost } = sessions(a, b);
    expect(record).toMatchObject({ state: 'done', minutes: 51 });
    expect(lost).toMatchObject([{ kind: 'time', before: { log: [{ kind: 'start', t: 250 }] } }]);
  });
  it('going on holds against a change of the finished one', () => {
    const d = ses(A, 15, base, done);
    const a = ses(A, 20, d, { state: 'open', log: paused, minutes: null });
    const b = ses(B, 30, d, { minutes: 40, log: null });
    const { record, lost } = sessions(a, b);
    expect(record).toMatchObject({ state: 'open', log: paused });
    expect(lost).toMatchObject([{ kind: 'time', before: { minutes: 40 } }]);
  });
});

it('the ids of kept changes fit in the worst case', () => {
  const sid = 'ts:unitaaaaaa:2026-10-07:99';
  const at = Date.UTC(2058, 0, 1);
  const wide = { ...emptyRow, id: trainingRowId(sid, EX), sessionId: sid };
  const by = { name: 'Latzug', clip: null, from: 8, to: 12, seconds: false, sets: {} };
  const base = stampTraining('trainingRows', undefined, { ...wide, by, updatedAt: at }, A);
  const edit = (device: string, t: number, l: string) =>
    stampTraining(
      'trainingRows',
      base,
      { ...base, by: { ...by, sets: { W1: cell(l, '1') } }, updatedAt: t },
      device,
    );
  const { lost } = mergeTraining('trainingRows', edit(B, at + 2, '1'), edit(A, at + 1, '2'));
  expect(lost).toHaveLength(1);
  expect(idSchema.safeParse(lost[0]!.id).success).toBe(true);
});
