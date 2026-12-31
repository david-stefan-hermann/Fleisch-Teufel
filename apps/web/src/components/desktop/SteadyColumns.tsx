import { useState, type ReactNode } from 'react';
import { useChartWidth } from '@/hooks/useChartWidth';

interface Item {
  key: string;
  /** About as high as this many rows: for the first placing only. */
  size: number;
  node: ReactNode;
}

interface Placed {
  count: number;
  keys: readonly string[];
  at: ReadonlyMap<string, number>;
}

/** Whether the keys both know stand in the same order. */
const sameOrder = (before: readonly string[], now: readonly string[]) => {
  const known = new Set(before);
  const kept = now.filter((k) => known.has(k));
  const still = new Set(kept);
  return before.filter((k) => still.has(k)).every((k, i) => k === kept[i]);
};

function place(items: readonly Item[], count: number, placed: Placed): Placed {
  const keys = items.map((i) => i.key);
  const keep = placed.count === count && sameOrder(placed.keys, keys);
  if (keep && keys.every((k) => placed.at.has(k))) return placed;
  const at = new Map(keep ? placed.at : []);
  const high = Array.from({ length: count }, () => 0);
  for (const i of items) if (at.has(i.key)) high[at.get(i.key)!]! += i.size + 2;
  for (const i of items) {
    if (at.has(i.key)) continue;
    const column = high.indexOf(Math.min(...high));
    at.set(i.key, column);
    high[column]! += i.size + 2;
  }
  return { count, keys, at };
}

/**
 * Cards of different heights side by side that keep their column: one that grows only moves what stands below it. CSS
 * columns would spread the whole list anew with every change. Spread anew only when the number of columns or the order
 * of the cards changes.
 */
export function SteadyColumns({
  items,
  minWidth = 340,
}: {
  items: readonly Item[];
  /** A column is at least this wide. */
  minWidth?: number;
}) {
  const [width, ref] = useChartWidth(minWidth);
  const count = Math.max(1, Math.floor((width + 16) / (minWidth + 16)));
  const [placed, setPlaced] = useState<Placed>({ count: 0, keys: [], at: new Map() });
  const next = place(items, count, placed);
  if (next !== placed) setPlaced(next);
  return (
    <div ref={ref} className="mb-(--page-gap) flex items-start gap-(--page-gap)">
      {Array.from({ length: count }, (_, column) => (
        <div key={column} className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-(--page-gap)">
          {items.filter((i) => next.at.get(i.key) === column).map((i) => i.node)}
        </div>
      ))}
    </div>
  );
}
