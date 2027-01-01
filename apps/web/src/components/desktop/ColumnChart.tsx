import { useState } from 'react';
import { useChartWidth } from '@/hooks/useChartWidth';
import { NO_VALUE } from '@/lib/format';
import { ChartTooltip, type TooltipRow } from './ChartTooltip';
import { BAR_SHARE, barPath, BEFORE_EDGE, BEFORE_FILL, EDGE, niceTicks } from './scale';
import { BEFORE } from './words';

/** A bar in a group: one of several quantities at the same spot. */
export interface ColumnBar {
  label: string;
  color: string;
  /** null: no values. Below zero the bar goes downwards. */
  value: number | null;
  /** Target as a short stroke over this bar. */
  target?: number | null;
  /** Value of the period before: a pale, wider bar behind. */
  before?: number | null;
  faint?: boolean;
  /** Upper limit: what lies above gets the colour for “too much”. */
  limit?: number | null;
}
export interface Column {
  key: string;
  label: string;
  /** Shorter, where the room below the bar is missing (“Mo”). */
  short?: string;
  /** One value or stacked parts, from bottom to top. */
  parts?: readonly { label: string; color: string; value: number }[];
  /** Instead of `parts`: several quantities side by side, the more the narrower. */
  bars?: readonly ColumnBar[];
  /** No value: `NO_VALUE` stands instead of the bar. */
  missing?: boolean;
  /** Target of this column as a short stroke. */
  target?: number | null;
  /** The value of the other group as a pale bar beside it. */
  before?: number | null;
  /** Pale: this column is not the one it is about. */
  faint?: boolean;
}

/** A drawn bar: parts on top of each other, target, pale or not. */
interface Drawn {
  parts: readonly { label: string; color: string; value: number }[];
  target?: number | null;
  faint?: boolean;
  limit?: number | null;
  missing?: boolean;
  /** The period before, behind. */
  before?: number | null;
  /** The other group: grey and equally wide beside it. */
  ghost?: boolean;
}

/**
 * Columns per category (weekday, time of day, meal): one quantity, stacked or several side by side, with a
 * target stroke and a tooltip. The first column is flush with the left end of the grid lines, the last with
 * the right one. Use `TimeChart` for courses over time.
 */
export function ColumnChart({
  label,
  columns,
  format,
  height = 160,
  targetLabel = 'Ziel',
  valueLabels = true,
  beforeLabel = BEFORE,
  showBefore = true,

  fit = false,
}: {
  label: string;
  columns: readonly Column[];
  format: (v: number) => string;
  height?: number;
  targetLabel?: string;
  /** The sum above each column (only with few columns). */
  valueLabels?: boolean;
  /** What `before` is. */
  beforeLabel?: string;
  /**
   * The period before is visible. It counts for the scale also otherwise, so that comparing changes no
   * column.
   */
  showBefore?: boolean;
  /** The axis spans only the values instead of starting at zero (only for deviations around zero). */
  fit?: boolean;
}) {
  const [width, ref] = useChartWidth(640);
  const [hover, setHover] = useState<number | null>(null);
  const drawn = columns.map((c): Drawn[] => {
    const ghost = (v: number): Drawn => ({
      parts: [{ label: beforeLabel, color: 'var(--bar-neutral)', value: v }],
      ghost: true,
      faint: true,
    });
    if (c.bars)
      return c.bars.map((b) => ({ ...b, missing: b.value === null, parts: [{ ...b, value: b.value ?? 0 }] }));
    return [
      ...(c.before != null ? [ghost(c.before)] : []),
      { parts: c.parts ?? [], target: c.target, faint: c.faint, missing: c.missing },
    ];
  });
  const sum = (d: Drawn) => d.parts.reduce((s, p) => s + p.value, 0);
  const every = drawn.flat().flatMap((d) => [d.missing ? 0 : sum(d), d.target ?? 0, d.before ?? 0]);
  const top = Math.max(...every, fit ? 0.1 : 1);
  const low = Math.min(0, ...every);
  // Below zero the value stands below the bar: it keeps room down to the labels of the axis.
  const { range, ticks } = niceTicks(low * 1.15, top, height > 170 ? 4 : 3);
  // “15.000” needs more room than “2.000”.
  const LEFT = Math.max(...ticks.map((t) => format(t).replace(/\u00a0.*$/, '').length)) > 5 ? 48 : 40;
  const TOP = 16;
  const FOOT = 20;
  const plot = height - TOP - FOOT;
  const y = (v: number) => TOP + ((range[1] - v) / (range[1] - range[0])) * plot;
  // Flush at both edges: the empty room beside the outer columns is dropped.
  const slot = (width - LEFT) / Math.max(1, columns.length - (1 - BAR_SHARE));
  const group = slot * BAR_SHARE;
  const x0 = (i: number) => LEFT + slot * i;
  const unit = (list: readonly Drawn[]) => {
    const n = Math.max(1, list.length);
    // With wide bars enough distance for the period before to show between them too.
    const space = group / n > 40 ? 6 : group / n > 8 ? 2 : 1;
    return { space, w: Math.max(1, (group - space * (n - 1)) / n) };
  };
  /**
   * From where to where the period before stands behind bar `k`: outside over the whole room, inside up to
   * the neighbour.
   */
  const behind = (i: number, k: number, count: number, w: number, space: number): [number, number] => {
    const [left, out] = [x0(i) + k * (w + space), (slot - group) / 2];
    return [
      Math.max(LEFT, left - (k ? space / 2 : out)),
      Math.min(width, left + w + (k < count - 1 ? space / 2 : out)),
    ];
  };
  const bare = (v: number) => format(v).replace(/\u00a0.*$/, '');
  const c = hover === null ? null : columns[hover]!;
  const rows: TooltipRow[] = !c
    ? []
    : c.bars
      ? c.bars.flatMap((b) => [
          { color: b.color, label: b.label, value: b.value === null ? NO_VALUE : format(b.value) },
          ...(b.target != null
            ? [{ color: 'var(--foreground)', label: targetLabel, value: format(b.target) }]
            : []),
          ...(showBefore && b.before != null
            ? [{ color: 'var(--bar-neutral)', label: beforeLabel, value: format(b.before) }]
            : []),
        ])
      : [
          ...(c.missing
            ? [{ label, value: NO_VALUE }]
            : [...(c.parts ?? [])]
                .reverse()
                .map((p) => ({ color: p.color, label: p.label, value: format(p.value) }))),
          ...((c.parts?.length ?? 0) > 1
            ? [{ label: 'Summe', value: format((c.parts ?? []).reduce((s, p) => s + p.value, 0)) }]
            : []),
          ...(c.target != null
            ? [{ color: 'var(--foreground)', label: targetLabel, value: format(c.target) }]
            : []),
          ...(c.before != null
            ? [{ color: 'var(--bar-neutral)', label: beforeLabel, value: format(c.before) }]
            : []),
        ];
  return (
    <div ref={ref} className="relative">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={label}
        className="block overflow-visible"
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t} aria-hidden>
            <line
              x1={LEFT}
              x2={width}
              y1={y(t)}
              y2={y(t)}
              stroke={t === 0 && range[0] < 0 ? 'var(--muted-foreground)' : 'var(--border)'}
            />
            <text
              x={LEFT - 6}
              y={y(t) + 4}
              textAnchor="end"
              className="tabular text-micro"
              fill="var(--muted-foreground)"
            >
              {bare(t)}
            </text>
          </g>
        ))}
        {columns.map((col, i) => {
          const list = drawn[i]!;
          const main = list.filter((d) => !d.ghost);
          const { w, space } = unit(list);
          const cx = x0(i) + group / 2;
          const said = main
            .map(
              (d) =>
                `${d.parts.map((p) => p.label).join(', ')} ${d.missing ? 'keine Werte' : format(sum(d))}`,
            )
            .join(', ');
          let x = x0(i);
          return (
            <g
              key={col.key}
              role="img"
              tabIndex={0}
              aria-label={
                main.length === 1
                  ? `${col.label}: ${main[0]!.missing ? 'keine Werte' : format(sum(main[0]!))}`
                  : `${col.label}: ${said}`
              }
              className="group outline-none"
              onPointerEnter={() => setHover(i)}
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && setHover(i)}
              onBlur={() => setHover(null)}
            >
              <rect
                x={Math.max(LEFT, x0(i) - (slot - group) / 2)}
                y={0}
                width={slot}
                height={height - FOOT}
                rx={6}
                fill="var(--foreground)"
                opacity={hover === i ? 0.05 : 0}
              />
              {showBefore &&
                list.map((d, k) => {
                  if (!d.before) return null;
                  const [a, b] = behind(i, k, list.length, w, space);
                  return (
                    <g key={k}>
                      <rect
                        x={a}
                        width={b - a}
                        y={y(d.before)}
                        height={y(0) - y(d.before)}
                        fill={BEFORE_FILL}
                      />
                      <rect x={a} width={b - a} y={y(d.before)} height={EDGE} fill={BEFORE_EDGE} />
                    </g>
                  );
                })}
              {list.map((d, k) => {
                const left = x;
                const wide = w;
                x += wide + space;
                const total = sum(d);
                const cut = d.limit != null && total > d.limit ? d.limit : null;
                let base = 0;
                return (
                  <g key={k}>
                    {!d.missing &&
                      (total < 0 ? (
                        <path
                          d={`M${left},${y(0)}h${wide}V${y(total)}h${-wide}Z`}
                          fill={d.parts[0]!.color}
                          opacity={d.faint ? 0.4 : 1}
                        />
                      ) : (
                        d.parts.map((p, n) => {
                          const y1 = y(cut ?? base + p.value);
                          const y0 = y(base) - (n > 0 ? 2 : 0);
                          base += p.value;
                          const last = n === d.parts.length - 1 && cut === null;
                          return (
                            <path
                              key={p.label}
                              d={barPath(left, y1, wide, Math.max(0, y0 - y1), last ? 4 : 0)}
                              fill={p.color}
                              opacity={d.faint ? 0.4 : 1}
                            />
                          );
                        })
                      ))}
                    {cut !== null && (
                      <path d={barPath(left, y(total), wide, y(cut) - y(total), 4)} fill="var(--over)" />
                    )}
                    {d.target != null && !d.missing && (
                      <line
                        x1={left - Math.min(4, space + 1)}
                        x2={left + wide + Math.min(4, space + 1)}
                        y1={y(d.target)}
                        y2={y(d.target)}
                        stroke="var(--foreground)"
                        strokeWidth={2}
                      />
                    )}
                    {(d.missing || (valueLabels && total !== 0 && wide > 24)) && (
                      <text
                        x={left + wide / 2}
                        y={
                          total < 0 && !d.missing
                            ? y(total) + 12
                            : (d.missing ? y(0) : Math.min(y(total), y(d.target ?? 0))) - 5
                        }
                        textAnchor="middle"
                        // A rim in the tile's colour keeps the figure readable over the edge of the period
                        // before.
                        stroke="var(--card)"
                        strokeWidth={showBefore && d.before ? 3 : 0}
                        paintOrder="stroke"
                        className={d.ghost ? 'tabular text-micro' : 'tabular text-micro font-medium'}
                        fill={d.ghost ? 'var(--muted-foreground)' : 'var(--foreground)'}
                      >
                        {d.missing ? NO_VALUE : bare(total)}
                      </text>
                    )}
                  </g>
                );
              })}
              <text
                x={cx}
                y={height - 5}
                textAnchor="middle"
                className="text-micro"
                fill="var(--muted-foreground)"
              >
                {slot < 84 && col.short ? col.short : col.label}
              </text>
            </g>
          );
        })}
      </svg>
      {c && hover !== null && <ChartTooltip x={x0(hover) + group / 2} y={TOP} title={c.label} rows={rows} />}
    </div>
  );
}
