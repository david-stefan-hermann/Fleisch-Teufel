/** The column of today: the cells of a line and the text over a whole block. */
import { cleanLoad, cleanReps, compareSets, tickCell } from '@ft/shared';
import type { ReactNode } from 'react';
import { SheetCell, SheetTick } from '@/components/desktop/SheetGrid';
import { TextLink } from '@/components/tappable';
import { loadText } from './loads';
import { todayValue, type Group } from './sheetModel';
import type { SetWrites } from './useSetWrites';

export const setName = (g: Group, key: string) =>
  `${g.name}, ${key.startsWith('W') ? `Aufwärmsatz ${key.slice(1)}` : `Satz ${key}`}`;

export function todayCells(
  g: Group,
  key: string,
  writes: SetWrites,
): [ReactNode, ReactNode, ReactNode] | undefined {
  if (g.kind === 'stub' || g.skipped || !g.keys.includes(key)) return undefined;
  const v = todayValue(g, key);
  const label = setName(g, key);
  const fill = g.fill[key];
  const trend =
    v.done && !key.startsWith('W') && fill ? compareSets(v.cell, tickCell(undefined, fill, 0)) : 0;
  const seconds = g.kind === 'planned' && g.exercise?.seconds;
  return [
    <SheetCell
      key="l"
      label={`${label}, Last`}
      value={v.l}
      clean={(t) => cleanLoad(t)}
      format={loadText}
      bands={g.exercise?.load === 'band' ? ['noir', 'lila'] : undefined}
      pale={v.lPale}
      done={v.done}
      onCommit={(l) => writes.type(g, key, { l })}
      onEnter={(l) => writes.enter(g, key, l === null ? {} : { l })}
    />,
    <SheetCell
      key="r"
      label={`${label}, ${seconds ? 'Sekunden' : 'Wiederholungen'}`}
      value={v.r}
      numeric
      clean={cleanReps}
      pale={v.rPale}
      done={v.done}
      trend={trend}
      onCommit={(r) => writes.type(g, key, { r })}
      onEnter={(r) => writes.enter(g, key, r === null ? {} : { r })}
    />,
    <SheetTick
      key="t"
      label={`${label} gemacht`}
      checked={v.done}
      onChange={(ticked) => writes.tick(g, key, ticked)}
    />,
  ];
}

/** What stands instead of the cells of a block: replaced or left out. */
export function todayNote(g: Group, onBack: () => void): ReactNode {
  if (g.kind === 'stub') return 'heute ersetzt';
  if (!g.skipped) return undefined;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="line-through">weggelassen</span>
      <TextLink inline onClick={onBack}>
        doch machen
      </TextLink>
    </span>
  );
}
