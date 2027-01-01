/** What the page of the training plan shows (`features/desktop/trainingPlan/sheetModel.ts`). The plan is invented. */
import type { PlanExercise, SessionRow, SetCell, TrainingPlan, TrainingSession } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import {
  buildGroups,
  buildSteps,
  dayCell,
  daysOf,
  shownTab,
  targetText,
  todayValue,
} from '@/features/desktop/trainingPlan/sheetModel';

const ex = (id: string, name: string, over: Partial<PlanExercise> = {}): PlanExercise => ({
  ...{ id, name, warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' },
  ...{ superset: false, alt: null, note: '', clip: null },
  ...over,
});
const plan: TrainingPlan = {
  id: 'p',
  updatedAt: 1,
  deleted: false,
  name: 'Beispiel',
  units: [
    {
      id: 'a',
      code: 'A',
      name: 'Oben',
      exercises: [ex('e1', 'Rudern', { superset: true }), ex('e2', 'Dips')],
    },
    { id: 'b', code: 'B', name: 'Unten', exercises: [ex('e3', 'Kniebeuge', { warmup: 1 })] },
  ],
  cycle: ['a', 'rest', 'b', 'rest'],
  purgedAt: null,
};
const session = (
  id: string,
  unitId: string,
  date: string,
  state: 'open' | 'done' = 'done',
): TrainingSession => ({
  ...{ id, updatedAt: 1, deleted: false, planId: 'p', unitId, unitName: null, date, state },
  ...{ log: null, baseMs: null, minutes: 40, logged: true, seen: null, marks: null, purgedAt: null },
});
const cell = (l: string | null, r: string | null, done = false): SetCell => ({
  ...{ l, r, done, at: null, open: null, auto: false },
});
const row = (
  sessionId: string,
  exerciseId: string,
  name: string,
  sets: Record<string, SetCell>,
  over: Partial<SessionRow> = {},
): SessionRow => ({
  ...{
    id: `${sessionId}:${exerciseId}`,
    updatedAt: 1,
    deleted: false,
    sessionId,
    exerciseId,
    name,
    position: 0,
  },
  ...{ extra: false, target: null, added: null, skipped: false, by: null, sets, seen: null, marks: null },
  ...over,
});
const done = (date: string, rows: SessionRow[], unitId = 'a', n = 0) => ({
  session: session(`s${date}${n}`, unitId, date),
  rows,
});
const past = [
  done('2026-12-01', [
    row('s1', 'e1', 'Rudern', { '1': cell('40', '10', true), '3': cell('40', '6', true) }),
  ]),
  done('2026-12-08', [row('s2', 'e1', 'Rudern', { '1': cell('42', '9', true) })]),
];
const groups = (open?: { session: TrainingSession; rows: SessionRow[] }) =>
  buildGroups({ unit: plan.units[0]!, open, past });

describe('the blocks of a unit', () => {
  it('suggests what was done last and shows what only the past has as a line', () => {
    const [rudern] = groups();
    expect(rudern!.keys).toEqual(['1', '2']);
    expect(rudern!.lines).toEqual(['1', '2', '3']);
    expect(todayValue(rudern!, '1')).toMatchObject({ l: '42', r: '9', pale: true, done: false });
    expect(rudern!.nr).toBe('1A');
  });
  it('shows what was typed over the suggestion', () => {
    const open = {
      session: session('o', 'a', '2026-12-15', 'open'),
      rows: [row('o', 'e1', 'Rudern', { '1': cell('45', null) })],
    };
    expect(todayValue(groups(open)[0]!, '1')).toMatchObject({ l: '45', r: '9', pale: true });
    expect(todayValue(groups(open)[0]!, '1').lPale).toBe(false);
  });
  it('counts as left out only when every set of today is x', () => {
    const x = (sets: Record<string, SetCell>) =>
      groups({
        session: session('o', 'a', '2026-12-15', 'open'),
        rows: [row('o', 'e1', 'Rudern', sets)],
      })[0]!;
    expect(x({ '1': cell('x', 'x') }).skipped).toBe(false);
    expect(x({ '1': cell('x', 'x'), '2': cell('x', 'x') }).skipped).toBe(true);
  });
  it('shows a replacement beside the exercise and an added one at the end', () => {
    const by = { name: 'Liegestütz', clip: null, from: 5, to: 8, seconds: false, sets: {} };
    const open = {
      session: session('o', 'a', '2026-12-15', 'open'),
      rows: [
        row('o', 'e2', 'Dips', {}, { by }),
        row('o', 'x1', 'Plank', {}, { extra: true, added: 2, target: { from: 30, to: 60, seconds: true } }),
        row('o', 'gone', 'Alt', { '1': cell('5', '5', true) }),
      ],
    };
    expect(groups(open).map((g) => [g.kind, g.name, g.target])).toEqual([
      ['planned', 'Rudern', '8-12'],
      ['stub', 'Dips', '8-12'],
      ['swap', 'Liegestütz', '5-8'],
      ['extra', 'Plank', '30-60 s'],
      ['orphan', 'Alt', ''],
    ]);
  });
  it('writes the target', () => {
    expect(targetText({ from: 8, to: 8, seconds: false })).toBe('8');
    expect(targetText({ from: 30, to: 45, seconds: true })).toBe('30-45 s');
  });
});

describe('the days beside today', () => {
  const other = { session: session('o2', 'a', '2026-12-10', 'open'), rows: [] };
  const shown = { session: session('o1', 'a', '2026-12-15', 'open'), rows: [] };
  it('are those of the unit, the newest first, with a second open one', () => {
    const all = [...past, done('2026-12-09', [], 'b')];
    expect(daysOf('a', all, [shown, other], shown).map((d) => d.session.date)).toEqual([
      '2026-12-10',
      '2026-12-08',
      '2026-12-01',
    ]);
  });
});

describe('a cell of an earlier day', () => {
  it('shows what was done and an x, nothing that was only typed', () => {
    const day = done('2026-12-09', [
      row('d', 'e1', 'Rudern', { '1': cell('40', '10', true), '2': cell('x', 'x'), '3': cell('40', '8') }),
    ]);
    const rudern = groups()[0]!;
    expect(dayCell(rudern, day, '1')).toEqual({ l: '40', r: '10' });
    expect(dayCell(rudern, day, '2')).toEqual({ l: 'x', r: 'x' });
    expect(dayCell(rudern, day, '3')).toBeUndefined();
  });
});

describe('the order of the units', () => {
  const steps = (today: string, doneRows = [done('2026-12-08', [])]) =>
    buildSteps(
      plan,
      doneRows.map((p) => p.session),
      today,
    );
  it('marks the unit after the last one and shows the pauses', () => {
    expect(steps('2026-12-15')).toMatchObject({
      suggested: 'b',
      steps: [
        { unitId: 'a', title: 'A', meta: '08.12.', sub: 'Oben', mark: undefined },
        { pause: 'Pause' },
        { unitId: 'b', title: 'B', meta: 'noch nie', mark: 'Heute' },
        { pause: 'Pause' },
      ],
    });
  });
  it('says "Nächste" once something was done today', () => {
    expect(steps('2026-12-08').steps[2]).toMatchObject({ mark: 'Nächste' });
  });
  it('keeps a chosen tab for the day it was chosen on', () => {
    expect(shownTab(plan, 'b', '2026-12-15:a', '2026-12-15')?.id).toBe('a');
    expect(shownTab(plan, 'b', '2026-12-14:a', '2026-12-15')?.id).toBe('b');
    expect(shownTab(plan, null, '', '2026-12-15')?.id).toBe('a');
  });
});
