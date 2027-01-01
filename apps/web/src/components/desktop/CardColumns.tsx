import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useChartWidth } from '@/hooks/useChartWidth';
import { usePlace } from './place';

const GAP = 16;

/**
 * Cards of different heights, put into columns by hand: each is as high as its content, the columns end where they end, and
 * a card that grows only moves what stands below it. `columns` says who stands where, for each number of columns, the most
 * first; a card not in `cards` is left out. In another width the cards are moved with everything typed in them, not drawn
 * anew.
 */
export function CardColumns<K extends string>({
  cards,
  columns,
  minWidth = 336,
}: {
  cards: Readonly<Partial<Record<K, ReactNode>>>;
  columns: readonly (readonly (readonly K[])[])[];
  /** A column is at least this wide. */
  minWidth?: number;
}) {
  const [width, ref] = useChartWidth(0);
  const all = columns[0]!.flat();
  const [boxes] = useState(
    () =>
      new Map(
        all.map((key) => {
          const box = document.createElement('div');
          box.dataset.columnCard = key;
          box.className = 'min-w-0 scroll-mt-[calc(var(--topbar-h)+var(--page-gap))]';
          return [key, box] as const;
        }),
      ),
  );
  const fit = Math.max(1, Math.floor((width + GAP) / (minWidth + GAP)));
  const shown = columns.find((c) => c.length <= fit) ?? [columns.at(-1)!.flat()];
  return (
    <div ref={ref} className="flex items-start gap-[var(--page-gap)]">
      {shown.map((keys, i) => (
        <div key={i} className="flex min-w-0 flex-1 basis-0 flex-col gap-[var(--page-gap)]">
          {keys.map((key) => cards[key] && <Place key={key} box={boxes.get(key)!} />)}
        </div>
      ))}
      {all.map((key) => cards[key] && createPortal(cards[key], boxes.get(key)!, key))}
    </div>
  );
}
function Place({ box }: { box: HTMLElement }) {
  return <div ref={usePlace(box)} className="contents" />;
}

/** A card alone on its page: as wide as two of three columns where three have room, else over the whole width. */
export function LoneCard({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div className="@min-[65rem]:w-[calc((100%-2*var(--page-gap))/3*2+var(--page-gap))]">{children}</div>
    </div>
  );
}
