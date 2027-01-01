/** What the sheet of a unit shows, computed from plan, open session and past. */
import {
  CYCLE_REST,
  exerciseNumbers,
  lastValues,
  nextUnit,
  setKeysOf,
  shownSets,
  valuesIn,
  type ISODate,
  type PastSession,
  type PlanExercise,
  type PlanUnit,
  type SessionRow,
  type SetCell,
  type SetValue,
  type TrainingPlan,
  type TrainingSession,
} from '@ft/shared';
import { rowsBeside } from '@/db/trainingPlan';
import { fmtDayDot } from '@/lib/format';

export interface Day {
  session: TrainingSession;
  rows: readonly SessionRow[];
}

export interface Group {
  /** `stub`: the exercise something else is done instead of; `orphan`: entered, but no longer in the unit. */
  kind: 'planned' | 'stub' | 'swap' | 'extra' | 'orphan';
  id: string;
  exerciseId: string;
  name: string;
  nr: string;
  target: string;
  /** The sets of today. */
  keys: string[];
  /** The lines: also sets only the past has. */
  lines: string[];
  exercise?: PlanExercise;
  row?: SessionRow;
  skipped: boolean;
  /** What is suggested per set. */
  fill: Record<string, SetValue>;
}

export const targetText = (e: { from: number; to: number; seconds: boolean }): string =>
  `${e.from === e.to ? e.from : `${e.from}-${e.to}`}${e.seconds ? ' s' : ''}`;

const isX = (c: SetCell | undefined) => c?.l === 'x' && c.r === 'x';

/** Left out by the person, or every set of today is `x` (one that is not entered yet is not). */
const leftOut = (row: SessionRow | undefined, keys: readonly string[]) =>
  !!row && (row.skipped || (keys.length > 0 && keys.every((k) => isX(shownSets(row).sets[k]))));

/** Warm-up first, then by number. */
const order = (a: string, b: string) =>
  Number(!a.startsWith('W')) - Number(!b.startsWith('W')) ||
  Number(a.replace('W', '')) - Number(b.replace('W', ''));

export function buildGroups({
  unit,
  open,
  past,
}: {
  unit: PlanUnit;
  open: Day | undefined;
  /** The finished sessions of the plan. */
  past: readonly PastSession[];
}): Group[] {
  // A session that goes on is filled from what was before it.
  const until = open?.session.date;
  const nrs = exerciseNumbers(unit.exercises);
  const earlier = past.filter((p) => p.session.unitId === unit.id);
  const make = (
    g: Omit<Group, 'lines' | 'skipped' | 'fill'> & { pastId: string | null; withPast?: boolean },
  ): Group => {
    const { pastId, withPast, ...group } = g;
    const more = withPast
      ? earlier
          .flatMap((p) => Object.keys(valuesIn(p.rows, { id: pastId, name: g.name }) ?? {}))
          .filter((k) => /^\d/.test(k))
      : [];
    return {
      ...group,
      lines: [...new Set([...g.keys, ...more])].sort(order),
      skipped: g.kind === 'planned' && leftOut(g.row, g.keys),
      fill: lastValues(past, { id: pastId, name: g.name }, g.keys, until),
    };
  };
  const groups: Group[] = [];
  unit.exercises.forEach((e, i) => {
    const row = open?.rows.find((r) => r.exerciseId === e.id);
    const base = {
      exerciseId: e.id,
      name: e.name,
      nr: nrs[i]!,
      target: targetText(e),
      exercise: e,
      row,
    };
    if (row?.by) {
      groups.push(make({ ...base, kind: 'stub', id: e.id, keys: ['1'], pastId: e.id }));
      groups.push(
        make({
          ...base,
          kind: 'swap',
          id: `${e.id}:by`,
          name: row.by.name,
          nr: '',
          target: targetText(row.by),
          keys: setKeysOf(e, row),
          pastId: null,
        }),
      );
    } else
      groups.push(
        make({
          ...base,
          kind: 'planned',
          id: e.id,
          keys: setKeysOf(e, row),
          pastId: e.id,
          withPast: true,
        }),
      );
  });
  for (const row of rowsBeside(open?.rows ?? [], unit)) {
    const entered = Object.keys(shownSets(row).sets);
    const keys = row.extra
      ? setKeysOf(null, row)
      : [...new Set([...setKeysOf(null, row), ...entered])].sort(order);
    groups.push(
      make({
        kind: row.extra ? 'extra' : 'orphan',
        id: row.exerciseId,
        exerciseId: row.exerciseId,
        name: shownSets(row).name,
        nr: '',
        target: row.target ? targetText(row.target) : '',
        keys,
        row,
        pastId: row.extra ? null : row.exerciseId,
      }),
    );
  }
  return groups;
}

export interface TodayValue {
  l: string;
  r: string;
  /** Each half: only suggested, nothing typed. */
  lPale: boolean;
  rPale: boolean;
  pale: boolean;
  done: boolean;
  cell: SetCell | undefined;
}

export function todayValue(g: Group, key: string): TodayValue {
  const cell = g.row ? shownSets(g.row).sets[key] : undefined;
  const fill = g.fill[key];
  const done = !!cell?.done;
  const lPale = cell?.l == null && !done;
  const rPale = cell?.r == null && !done;
  return {
    l: cell?.l ?? fill?.l ?? '',
    r: cell?.r ?? fill?.r ?? '',
    lPale,
    rPale,
    pale: lPale || rPale,
    done,
    cell,
  };
}

/**
 * The columns beside today: the finished sessions of the unit and an open one that is not the one shown (two devices),
 * the newest first.
 */
export function daysOf(
  unitId: string,
  past: readonly Day[],
  open: readonly Day[],
  shown: Day | undefined,
): Day[] {
  return [...past, ...open.filter((o) => o.session.id !== shown?.session.id)]
    .filter((d) => d.session.unitId === unitId)
    .sort((a, b) => (a.session.date < b.session.date ? 1 : a.session.date > b.session.date ? -1 : 0));
}

/** The sets a group had on a day, those done. Null: it was not done there. */
export const dayValues = (g: Group, day: Day): Record<string, SetValue> | null =>
  valuesIn(day.rows, { id: g.kind === 'swap' || g.kind === 'extra' ? null : g.exerciseId, name: g.name });

/** What stands in a cell of a day: a set that was done, or the `x` of one that was not. */
export function dayCell(g: Group, day: Day, key: string): SetValue | undefined {
  const value = dayValues(g, day)?.[key];
  if (value) return value;
  const row = day.rows.find((r) => r.exerciseId === g.exerciseId && !r.by);
  const cell = g.kind === 'planned' || g.kind === 'stub' ? row?.sets[key] : undefined;
  return cell?.l === 'x' || cell?.r === 'x' ? { l: cell.l ?? '', r: cell.r ?? '' } : undefined;
}

/** One text over all sets of a day instead of the values; null: the values show. */
export function dayNote(g: Group, day: Day): { text: 'weggelassen' | 'ersetzt'; by?: string } | null {
  if (g.kind !== 'planned' && g.kind !== 'stub') return null;
  const row = day.rows.find((r) => r.exerciseId === g.exerciseId);
  if (row && leftOut(row, Object.keys(shownSets(row).sets))) return { text: 'weggelassen' };
  return row?.by ? { text: 'ersetzt', by: row.by.name } : null;
}

export type TabStep =
  | { id: string; unitId: string; title: string; meta: string; sub: string; mark?: string }
  | { id: string; pause: string };

/** The cycle of the plan as tabs; units that are not in it come after it. */
export function buildSteps(
  plan: TrainingPlan,
  done: readonly TrainingSession[],
  today: ISODate,
): { steps: TabStep[]; suggested: string | null } {
  const suggested = nextUnit(plan, done);
  const doneToday = done.some((s) => s.planId === plan.id && s.date === today);
  const ids = [...plan.cycle, ...plan.units.map((u) => u.id).filter((id) => !plan.cycle.includes(id))];
  const marked = ids.indexOf(suggested ?? '');
  const steps = ids.flatMap((id, i): TabStep[] => {
    if (id === CYCLE_REST) return [{ id: `${i}`, pause: 'Pause' }];
    const unit = plan.units.find((u) => u.id === id);
    if (!unit) return [];
    const last = done
      .filter((s) => s.unitId === id)
      .map((s) => s.date)
      .sort()
      .at(-1);
    return [
      {
        id: `${i}`,
        unitId: id,
        title: unit.code,
        meta: last ? fmtDayDot(last) : 'noch nie',
        sub: unit.name,
        mark: i === marked ? (doneToday ? 'Nächste' : 'Heute') : undefined,
      },
    ];
  });
  return { steps, suggested };
}

/** The unit shown: the tab chosen today (`<day>:<unit>`), else the suggested one. */
export function shownTab(
  plan: TrainingPlan,
  suggested: string | null,
  chosen: string,
  today: ISODate,
): PlanUnit | undefined {
  const [day, id] = [chosen.slice(0, 10), chosen.slice(11)];
  return (
    (day === today ? plan.units.find((u) => u.id === id) : undefined) ??
    plan.units.find((u) => u.id === suggested) ??
    plan.units[0]
  );
}
