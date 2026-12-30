import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** How an entry draws its series: the mark it stands for in the chart. */
export type LegendSwatch = 'point' | 'dot' | 'line' | 'thickLine' | 'dash' | 'band' | 'region';

export interface LegendEntry {
  key: string;
  /** Left out: a figure without a mark in the chart (a target beyond its scale); the place of the mark stays. */
  swatch?: LegendSwatch;
  /** A CSS colour (`var(--primary)`). */
  color: string;
  /** For `band` and `region`: the strength of the fill. */
  opacity?: number;
  label: ReactNode;
  /** The value of the chosen day (`table`). */
  value?: ReactNode;
  /** The series is switched off (with `onToggle`). */
  hidden?: boolean;
  /** Makes the entry a button that shows or hides its series (44 px, `aria-pressed`). */
  onToggle?: () => void;
}

/** The mark of one entry, 14 px wide, in the colour of its series. */
function LegendMark({ swatch, color, opacity = 1 }: Pick<LegendEntry, 'swatch' | 'color' | 'opacity'>) {
  const box = 'inline-block w-3.5 shrink-0';
  if (!swatch) return <span aria-hidden className={box} />;
  switch (swatch) {
    case 'point':
      return (
        <span aria-hidden className={box}>
          <span className="mx-auto block size-2.5 rounded-full" style={{ background: color }} />
        </span>
      );
    case 'dot':
      return (
        <span aria-hidden className={box}>
          <span className="mx-auto block size-2.5 rounded-full border-2" style={{ borderColor: color }} />
        </span>
      );
    case 'line':
    case 'thickLine':
      return (
        <span
          aria-hidden
          className={cn(box, 'rounded-full', swatch === 'thickLine' ? 'h-0.75' : 'h-0.5')}
          style={{ background: color }}
        />
      );
    case 'dash':
      return (
        <span aria-hidden className={cn(box, 'border-t-2 border-dashed')} style={{ borderColor: color }} />
      );
    case 'band':
    case 'region':
      return (
        <span
          aria-hidden
          className={cn(box, 'h-2.5', swatch === 'band' && 'rounded-full')}
          style={{ background: color, opacity }}
        />
      );
  }
}

/**
 * The legend of every chart (plan K16, design system Z21): 14 px, the same marks everywhere, the
 * entries side by side and wrapping. `inline`: marks and labels only, under a chart of its own.
 * `table`: each entry carries the value of the chosen day right behind its label ("Gewicht 84 kg"),
 * under an optional `title` (the day). `rows`: one row per entry with its value at the right end, for
 * a long readout of one day (the forecast chart). An entry with `onToggle` is a button that shows or hides its
 * series (`aria-pressed`, 44 px high); then every entry of the legend takes that height, so the rows
 * stay evenly spaced.
 */
export function ChartLegend({
  items,
  layout,
  title,
  className,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: {
  items: readonly LegendEntry[];
  layout: 'inline' | 'table' | 'rows';
  /** Above `table` or `rows`: what the values belong to ("Mo., 15. Dez. 2026"). */
  title?: ReactNode;
  className?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}) {
  const tall = items.some((i) => i.onToggle);
  const list = (
    <ul
      aria-label={ariaLabel ?? 'Legende'}
      data-testid={layout === 'inline' ? testId : undefined}
      className={cn(
        'flex flex-wrap items-center gap-x-4 text-sm',
        tall ? 'gap-y-0' : 'gap-y-1',
        layout === 'inline' ? cn('text-muted-foreground', className) : title && 'mt-1',
      )}
    >
      {items.map((item) => (
        <li key={item.key} className="flex">
          <Entry item={item} tall={tall} className="gap-1.5">
            {layout === 'table' && <Value item={item} />}
          </Entry>
        </li>
      ))}
    </ul>
  );
  if (layout === 'inline') return list;
  return (
    <div data-testid={testId} className={cn('tabular text-sm', className)}>
      {title && (
        <p data-slot="legend-title" className="font-semibold">
          {title}
        </p>
      )}
      {layout === 'table' ? (
        list
      ) : (
        <ul aria-label={ariaLabel ?? 'Legende'} className={cn(title && 'mt-1')}>
          {items.map((item) => (
            <li key={item.key} className="flex">
              <Entry item={item} tall={tall} className="w-full justify-between gap-3">
                <Value item={item} />
              </Entry>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Value({ item }: { item: LegendEntry }) {
  if (item.value === undefined) return null;
  return (
    <span
      data-slot="legend-value"
      className={cn('shrink-0 font-semibold text-foreground', item.hidden && 'opacity-50')}
    >
      {item.value}
    </span>
  );
}

function Entry({
  item,
  tall,
  className,
  children,
}: {
  item: LegendEntry;
  /** The legend has buttons: every entry is 44 px high. */
  tall: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const name = (
    <span
      className={cn('flex min-w-0 items-center gap-1.5 text-muted-foreground', item.hidden && 'opacity-50')}
    >
      <LegendMark swatch={item.swatch} color={item.color} opacity={item.opacity} />
      <span className={cn('min-w-0', item.hidden && 'line-through')}>{item.label}</span>
    </span>
  );
  if (!item.onToggle)
    return (
      <span className={cn('flex items-center', tall ? 'min-h-11' : 'min-h-7', className)}>
        {name}
        {children}
      </span>
    );
  return (
    <button
      type="button"
      aria-pressed={!item.hidden}
      onClick={item.onToggle}
      className={cn(
        'flex min-h-11 items-center rounded-md text-left transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none',
        className,
      )}
    >
      {name}
      {children}
    </button>
  );
}
