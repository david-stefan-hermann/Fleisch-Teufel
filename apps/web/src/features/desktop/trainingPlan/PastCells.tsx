/** The values of an earlier day in one line of the sheet. */
import {
  cleanLoad,
  cleanReps,
  compareSets,
  rowPlace,
  tickCell,
  type SetCell,
  type SetValue,
  type TrainingChange,
} from '@ft/shared';
import type { ReactNode } from 'react';
import { SheetCell } from '@/components/desktop/SheetGrid';
import type { CellText } from '@/db/trainingPlan';
import { fmtDayDot } from '@/lib/format';
import { BANDS, loadText } from './loads';
import { dayCell, dayRow, dayValues, type Day, type Group } from './sheetModel';

/** What stood in a half of a set before it was first changed; undefined: it was not changed. */
function wasIn(first: TrainingChange | undefined, half: 'l' | 'r', now: string): string | undefined {
  if (!first) return undefined;
  const before = (first.before as SetCell | null)?.[half] ?? '';
  if (before === now) return undefined;
  return before ? (half === 'l' ? loadText(before) : before) : 'leer';
}

export interface PastWrite {
  (g: Group, day: Day, exerciseId: string, key: string, typed: Partial<CellText>): void;
}

/**
 * `before`: the values of the days before this one, the nearest first; `changed`: the changed places of the day. No cells
 * where the group has no place in that day.
 */
export function pastCells(
  g: Group,
  day: Day,
  before: readonly Day[],
  key: string,
  label: string,
  changed: ReadonlyMap<string, TrainingChange> | undefined,
  write: PastWrite,
): [ReactNode, ReactNode] | undefined {
  const row = dayRow(g, day);
  // A planned exercise can be entered later, also in a day that does not have it.
  const exerciseId = row?.exerciseId ?? (g.kind === 'planned' || g.kind === 'stub' ? g.exerciseId : '');
  if (!exerciseId || (g.rowOf && !(key in (row?.by?.sets ?? row?.sets ?? {})))) return undefined;
  const value = dayCell(g, day, key);
  const warm = key.startsWith('W');
  let old: SetValue | undefined;
  for (let i = 0; i < before.length && !old; i++) old = dayValues(g, before[i]!)?.[key];
  const done = (v: SetValue | undefined) => (v ? tickCell(undefined, v, 0) : undefined);
  const said = `${label}, ${fmtDayDot(day.session.date)}`;
  const first = changed?.get(rowPlace(exerciseId, key, !!row?.by));
  const band =
    g.exercise?.load === 'band' || (BANDS as readonly string[]).includes(value?.l.toLowerCase() ?? '');
  return [
    <SheetCell
      key="l"
      label={`${said}, Last`}
      value={value?.l ?? ''}
      clean={(t) => cleanLoad(t)}
      format={loadText}
      bands={band ? BANDS : undefined}
      was={wasIn(first, 'l', value?.l ?? '')}
      onCommit={(l) => l !== (value?.l ?? '') && write(g, day, exerciseId, key, { l })}
    />,
    <SheetCell
      key="r"
      label={`${said}, Wiederholungen`}
      value={value?.r ?? ''}
      numeric
      clean={cleanReps}
      trend={warm ? 0 : compareSets(done(value), done(old))}
      was={wasIn(first, 'r', value?.r ?? '')}
      onCommit={(r) => r !== (value?.r ?? '') && write(g, day, exerciseId, key, { r })}
    />,
  ];
}
