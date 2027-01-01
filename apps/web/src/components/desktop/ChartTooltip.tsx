import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TooltipRow {
  /** Colour of the short stroke before the name; no stroke without a colour. */
  color?: string;
  dash?: boolean;
  label: string;
  value: ReactNode;
}

/**
 * The box that follows the pointer or the keyboard focus in a chart: all series at this spot, the value bold,
 * the name grey. It lies in a `relative` box, flips to the other side at the edges and catches no pointer.
 */
export function ChartTooltip({
  x,
  y,
  title,
  rows,
  foot,
}: {
  x: number;
  y: number;
  title: string;
  rows: readonly TooltipRow[];
  foot?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.offsetParent as HTMLElement | null;
    if (!el || !box) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = x + 14 + w > box.clientWidth ? Math.max(0, x - 14 - w) : x + 14;
    const top = Math.min(Math.max(0, y - 12), Math.max(0, box.clientHeight - h));
    setPlace((p) => (p && p.left === left && p.top === top ? p : { left, top }));
  }, [x, y, title, rows.length]);
  return (
    <div
      ref={ref}
      role="presentation"
      className={cn(
        'pointer-events-none absolute z-20 min-w-40 rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md',
        !place && 'invisible',
      )}
      style={place ?? { left: 0, top: 0 }}
    >
      <p className="mb-1 font-semibold whitespace-nowrap">{title}</p>
      <ul role="list" className="tabular grid gap-0.5">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-2 whitespace-nowrap">
            {r.color && (
              <span
                aria-hidden
                className={cn('w-3 shrink-0', r.dash ? 'border-t-2 border-dashed' : 'h-0.5 rounded-full')}
                style={r.dash ? { borderColor: r.color } : { background: r.color }}
              />
            )}
            <span className="text-muted-foreground">{r.label}</span>
            <span className="ml-auto pl-3 font-semibold">{r.value}</span>
          </li>
        ))}
      </ul>
      {foot && <p className="mt-1 text-muted-foreground">{foot}</p>}
    </div>
  );
}
