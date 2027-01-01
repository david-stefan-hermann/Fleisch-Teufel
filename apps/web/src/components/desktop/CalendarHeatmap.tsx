import { addDays, diffDays, startOfWeek, WEEKDAYS_SHORT_DE, type ISODate } from '@ft/shared';
import { useRef, useState, type KeyboardEvent } from 'react';
import { useToday } from '@/hooks/data';
import { useChartWidth } from '@/hooks/useChartWidth';
import { fmtDayLong, fmtMonthShort, NO_VALUE } from '@/lib/format';
import { ChartTooltip, type TooltipRow } from './ChartTooltip';

/** Room a month name needs at the top. */
const MONTH_WIDTH = 24;

/**
 * Calendar heatmap: weeks as columns, Monday on top, one field per day. One colour from light to strong
 * (amount, no verdict); a day without values is an empty frame, never the lightest level. Below optionally
 * the weekly figure. A click chooses the day; one tab stop, arrow keys walk the days. With `span` it shows
 * more than the page's period: the period is outlined, the rest paler, and the tile stays the same for every
 * choice.
 */
export function CalendarHeatmap({
  label,
  from,
  to,
  value,
  format,
  color,
  steps,
  weekSum,
  weekLabel = 'Ø',
  selected = null,
  onSelect,
  span,
  fillOf,
  rowsOf,
  maxCell = 38,
  rowHeight,
  today: given,
}: {
  label: string;
  from: ISODate;
  to: ISODate;
  value: (date: ISODate) => number | null;
  format: (v: number) => string;
  /** Colour token of the quantity (`var(--exercise)`). */
  color: string;
  /** Ascending limits of the four levels; without them from the values. */
  steps?: readonly [number, number, number];
  /** Figure below each week (mean or sum). */
  weekSum?: (monday: ISODate) => string | null;
  weekLabel?: string;
  selected?: ISODate | null;
  onSelect?: (date: ISODate) => void;
  /** The page's period within `from` to `to`. */
  span?: { from: ISODate; to: ISODate };
  /** Own colour of a day (the diary's verdict) instead of the four levels. */
  fillOf?: (date: ISODate) => string | null;
  /** Rows of the tooltip; without them the value. */
  rowsOf?: (date: ISODate) => readonly TooltipRow[];
  /** Largest height of a day in px; the width always fills the whole tile. */
  maxCell?: number;
  /** Fixed height of a day: as many rows stay equally high, however many weeks stand side by side. */
  rowHeight?: number;
  /** The app's day, marked with a dot; without it the live one of this device. */
  today?: ISODate;
}) {
  const live = useToday();
  const today = given ?? live;
  const [width, ref] = useChartWidth(640);
  const grid = useRef<SVGGElement>(null);
  const [hover, setHover] = useState<ISODate | null>(null);
  const start = startOfWeek(from);
  const weeks = Math.floor(diffDays(start, to) / 7) + 1;
  const LEFT = 26;
  const TOP = 18;
  // The last column ends exactly at the right edge.
  const gap = width / weeks > 24 ? 3 : 2;
  const cell = Math.max(8, (width - LEFT + gap) / weeks);
  const high = rowHeight ?? Math.max(12, Math.min(maxCell, cell));
  const s = cell - gap;
  const sh = high - gap;
  const days: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const known = days
    .map(value)
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const q = (p: number) => known[Math.floor(known.length * p)] ?? 0;
  const cuts = steps ?? ([q(0.25), q(0.5), q(0.75)] as const);
  const LEVEL = [22, 42, 66, 92];
  const fill = (v: number) =>
    `color-mix(in oklab, ${color} ${LEVEL[cuts.filter((c) => v >= c).length]}%, var(--card))`;
  const xy = (d: ISODate) => {
    const i = diffDays(start, d);
    return [LEFT + Math.floor(i / 7) * cell, TOP + (i % 7) * high] as const;
  };
  const showSum = weekSum && cell >= 22;
  const height = TOP + 7 * high + (showSum ? 18 : 0);
  const focusDay = selected && selected >= from && selected <= to ? selected : to;
  const move = (e: KeyboardEvent, d: ISODate) => {
    const k = { ArrowRight: 7, ArrowLeft: -7, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (k) {
      const next = addDays(d, k);
      if (next >= from && next <= to)
        grid.current?.querySelector<SVGElement>(`[data-day="${next}"]`)?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') onSelect?.(d);
    else return;
    e.preventDefault();
  };
  const h = hover ? xy(hover) : null;
  const v = hover ? value(hover) : null;
  return (
    <div ref={ref} className="relative">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={label}
        className="block"
      >
        {WEEKDAYS_SHORT_DE.map((w, i) =>
          i % 2 === 0 ? (
            <text
              key={w}
              x={0}
              y={TOP + i * high + sh / 2 + 4}
              className="text-micro"
              fill="var(--muted-foreground)"
            >
              {w}
            </text>
          ) : null,
        )}
        {Array.from({ length: weeks }, (_, w) => {
          const monday = addDays(start, w * 7);
          const first = [0, 1, 2, 3, 4, 5, 6]
            .map((i) => addDays(monday, i))
            .find((d) => d.endsWith('-01') && d <= to);
          // A name too close to the right edge ends there instead of running out of the drawing.
          const atEnd = LEFT + w * cell + MONTH_WIDTH > width;
          return (
            <g key={monday}>
              {(first || (w === 0 && Number(from.slice(8)) < 20)) && (
                <text
                  x={atEnd ? width : LEFT + w * cell}
                  y={11}
                  textAnchor={atEnd ? 'end' : undefined}
                  className="text-micro"
                  fill="var(--muted-foreground)"
                >
                  {fmtMonthShort(first ?? from)}
                </text>
              )}
              {showSum && (
                <text
                  x={LEFT + w * cell + s / 2}
                  y={height - 4}
                  textAnchor="middle"
                  className="tabular text-micro"
                  fill="var(--muted-foreground)"
                >
                  {weekSum(monday) ?? ''}
                </text>
              )}
            </g>
          );
        })}
        {showSum && (
          <text x={0} y={height - 4} className="text-micro" fill="var(--muted-foreground)">
            {weekLabel}
          </text>
        )}
        <g ref={grid} onPointerLeave={() => setHover(null)}>
          {days.map((d) => {
            const [x, y] = xy(d);
            const val = value(d);
            const on = d === selected;
            return (
              <g
                key={d}
                role="button"
                data-day={d}
                tabIndex={d === focusDay ? 0 : -1}
                aria-label={`${fmtDayLong(d)}: ${val === null ? 'keine Werte' : format(val)}`}
                className="group cursor-pointer outline-none"
                onPointerEnter={() => setHover(d)}
                onFocus={(e) => e.currentTarget.matches(':focus-visible') && setHover(d)}
                onBlur={() => setHover(null)}
                onClick={() => onSelect?.(d)}
                onKeyDown={(e) => move(e, d)}
              >
                <rect x={x - gap / 2} y={y - gap / 2} width={cell} height={high} fill="transparent" />
                <rect
                  x={x + 0.5}
                  y={y + 0.5}
                  width={s - 1}
                  height={sh - 1}
                  rx={Math.min(4, s / 4)}
                  fill={fillOf ? (fillOf(d) ?? 'transparent') : val === null ? 'transparent' : fill(val)}
                  opacity={span && (d < span.from || d > span.to) && !on && hover !== d ? 0.7 : 1}
                  stroke={
                    on
                      ? 'var(--primary)'
                      : hover === d
                        ? 'var(--foreground)'
                        : val === null
                          ? 'var(--border)'
                          : 'transparent'
                  }
                  strokeWidth={on || hover === d ? 2 : 1}
                  className="group-focus-visible:stroke-focus-ring group-focus-visible:[stroke-width:3]"
                />
                {d === today && <circle cx={x + s / 2} cy={y + sh / 2} r={2.5} fill="var(--foreground)" />}
              </g>
            );
          })}
        </g>
        {span && (span.from > from || span.to < to) && (
          <path
            d={outline(
              diffDays(start, span.from),
              diffDays(start, span.to),
              cell,
              high,
              LEFT - gap / 2,
              TOP - gap / 2,
              width - 1,
            )}
            fill="none"
            stroke="var(--foreground)"
            strokeWidth={2}
            strokeLinejoin="round"
            className="pointer-events-none"
          />
        )}
      </svg>
      {hover && h && (
        <ChartTooltip
          x={h[0] + s}
          y={h[1]}
          title={fmtDayLong(hover)}
          rows={rowsOf?.(hover) ?? [{ color, label, value: v === null ? NO_VALUE : format(v) }]}
        />
      )}
    </div>
  );
}

/** The outline around days `a` to `b` (counted from the first Monday), column by column. */
function outline(
  a: number,
  b: number,
  cell: number,
  high: number,
  left: number,
  top: number,
  right: number,
): string {
  const [w0, d0, w1, d1] = [Math.floor(a / 7), a % 7, Math.floor(b / 7), b % 7];
  const at = (w: number, d: number) => `${Math.min(right, left + w * cell)},${top + d * high}`;
  const box = (w: number, from: number, to: number) =>
    `M${at(w, from)}L${at(w + 1, from)}L${at(w + 1, to)}L${at(w, to)}Z`;
  if (w0 === w1) return box(w0, d0, d1 + 1);
  if (w1 === w0 + 1 && d1 < d0) return box(w0, d0, 7) + box(w1, 0, d1 + 1);
  const top0 = d0 ? `${at(w0 + 1, 0)}L` : `${at(w0, 0)}L`;
  const end = d1 < 6 ? `${at(w1 + 1, d1 + 1)}L${at(w1, d1 + 1)}L${at(w1, 7)}` : at(w1 + 1, 7);
  return `M${top0}${at(w1 + 1, 0)}L${end}L${at(w0, 7)}L${at(w0, d0)}${d0 ? `L${at(w0 + 1, d0)}` : ''}Z`;
}

/** The four levels of the heatmap with “weniger” and “mehr”. */
export function HeatScale({ color }: { color: string }) {
  return (
    <span className="flex items-center gap-1 text-micro text-muted-foreground" aria-hidden>
      weniger
      {[22, 42, 66, 92].map((l) => (
        <svg key={l} width={12} height={12}>
          <rect width={12} height={12} rx={3} fill={`color-mix(in oklab, ${color} ${l}%, var(--card))`} />
        </svg>
      ))}
      mehr
    </span>
  );
}
