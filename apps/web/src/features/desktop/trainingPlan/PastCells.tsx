/** The values of an earlier day in one line of the sheet. */
import { compareSets, tickCell, type SetValue } from '@ft/shared';
import { SheetCell } from '@/components/desktop/SheetGrid';
import { fmtDayDot } from '@/lib/format';
import { loadText } from './loads';
import { dayCell, dayValues, type Day, type Group } from './sheetModel';

const NONE = () => {};
const same = (v: string) => v;

/** `before`: the values of the days before this one, the nearest first. */
export function pastCells(
  g: Group,
  day: Day,
  before: readonly Day[],
  key: string,
  label: string,
): [React.ReactNode, React.ReactNode] {
  const value = dayCell(g, day, key);
  const warm = key.startsWith('W');
  let old: SetValue | undefined;
  for (let i = 0; i < before.length && !old; i++) old = dayValues(g, before[i]!)?.[key];
  const done = (v: SetValue | undefined) => (v ? tickCell(undefined, v, 0) : undefined);
  const said = `${label}, ${fmtDayDot(day.session.date)}`;
  return [
    <SheetCell
      key="l"
      readOnly
      label={`${said}, Last`}
      value={value?.l ?? ''}
      clean={same}
      format={loadText}
      bands={g.exercise?.load === 'band' ? ['noir', 'lila'] : undefined}
      onCommit={NONE}
    />,
    <SheetCell
      key="r"
      readOnly
      label={`${said}, Wiederholungen`}
      value={value?.r ?? ''}
      clean={same}
      trend={warm ? 0 : compareSets(done(value), done(old))}
      onCommit={NONE}
    />,
  ];
}
