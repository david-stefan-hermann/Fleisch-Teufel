import { cn } from '@/lib/utils';
import { BAR_SHARE, BEFORE_EDGE, BEFORE_FILL, EDGE } from './scale';

/**
 * A small trend line without axes below a figure. Shape only: the number beside it says the value, the page's
 * chart shows it exactly. Missing values break the line. With `before` the bars of the period before stand
 * pale behind; place, size and colour of the own bars do not depend on whether they show (`showBefore`).
 */
export function Sparkline({
  values,
  color = 'var(--muted-foreground)',
  height = 32,
  bars = false,
  before,
  showBefore = false,
  className,
}: {
  values: readonly (number | null)[];
  /** Colour of the line (`var(--protein)`). */
  color?: string;
  height?: number;
  /** Bars instead of a line (sums: training). */
  bars?: boolean;
  /**
   * Bars only: the same spots in the period before. Always counts for the scale, so switching moves nothing.
   */
  before?: readonly (number | null)[];
  showBefore?: boolean;
  className?: string;
}) {
  const known = values.filter((v): v is number => v !== null);
  const W = 120;
  if (known.length < 2) return <div style={{ height }} className={className} />;
  const lo = bars ? 0 : Math.min(...known);
  const old = before?.map((v) => v ?? 0) ?? [];
  const hi = Math.max(...known, ...old);
  // Flush at both edges, like every chart.
  const slot = W / (values.length - (1 - BAR_SHARE));
  const x = (i: number) => (bars ? i * slot : (i / (values.length - 1)) * W);
  const y = (v: number) => height - 3 - ((v - lo) / (hi - lo || 1)) * (height - 6);
  const ghosts =
    showBefore && bars ? old.slice(0, values.length).flatMap((v, i) => (v ? [{ i, v }] : [])) : [];
  /** As wide as the whole room: the period before shows left and right of the bar. */
  const wide = (i: number) => {
    const a = Math.max(0, x(i) - (slot * (1 - BAR_SHARE)) / 2);
    return { x: a, width: Math.min(W, x(i) + (slot * (1 + BAR_SHARE)) / 2) - a };
  };
  let d = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) pen = false;
    else {
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
  });
  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      preserveAspectRatio="none"
      aria-hidden
      className={cn('block w-full', className)}
      style={{ height }}
    >
      {bars ? (
        <>
          {ghosts.map(({ i, v }) => (
            <g key={i}>
              <rect {...wide(i)} y={y(v)} height={height - y(v)} fill={BEFORE_FILL} />
              <rect {...wide(i)} y={y(v)} height={EDGE} fill={BEFORE_EDGE} />
            </g>
          ))}
          {values.map((v, i) =>
            v ? (
              // The tile's colour first, so nothing behind shines through.
              <g key={i}>
                {['var(--card)', color].map((fill, n) => (
                  <rect
                    key={n}
                    x={x(i)}
                    width={slot * BAR_SHARE}
                    y={y(v)}
                    height={height - y(v)}
                    fill={fill}
                    opacity={n ? 0.75 : 1}
                  />
                ))}
              </g>
            ) : null,
          )}
        </>
      ) : (
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}
