import type { ReactNode } from 'react';
import { RowButton } from '@/components/tappable';
import { cn } from '@/lib/utils';

export interface RankItem {
  key: string;
  label: string;
  /** Sets the length of the bar. */
  value: number;
  /** The value in words (“612 kcal”). */
  text: string;
  /** A grey detail after it (“18 %”). */
  share?: ReactNode;
}

/**
 * Ranking with bars: the largest sources of a nutrient, sports by time. Rows 32 px, the name stands above its
 * bar, the value at the end. With `onPick` every row is a button.
 */
export function RankBars({
  items,
  color,
  onPick,
  rows = 0,
  className,
}: {
  items: readonly RankItem[];
  color: string;
  onPick?: (key: string) => void;
  /** Room for this many rows is always there: with fewer entries the tile stays equally high. */
  rows?: number;
  className?: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 1e-9);
  return (
    <ol
      role="list"
      className={cn('grid grid-cols-1 content-start gap-0.5', className)}
      style={{ minHeight: rows ? `${rows * 2.375}rem` : undefined }}
    >
      {items.map((i) => {
        const body = (
          <>
            <span className="flex w-full items-baseline gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-left">{i.label}</span>
              {i.share && <span className="tabular shrink-0 text-xs text-muted-foreground">{i.share}</span>}
              <span className="tabular w-20 shrink-0 text-right font-medium">{i.text}</span>
            </span>
            <span className="mt-0.5 block h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full"
                style={{ width: `${(i.value / max) * 100}%`, background: color }}
              />
            </span>
          </>
        );
        return (
          <li key={i.key}>
            {onPick ? (
              <RowButton onClick={() => onPick(i.key)} className="block min-h-0 rounded-md px-2 py-1">
                {body}
              </RowButton>
            ) : (
              <div className="px-2 py-1">{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
