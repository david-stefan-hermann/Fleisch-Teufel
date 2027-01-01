import { dailyTrend, trendOn, type ISODate, type WeightPoint } from '@ft/shared';
import { useId, useRef, type PointerEvent } from 'react';
import { ChartMark } from '@/components/ChartControls';
import { ChartFrame } from '@/components/ChartFrame';
import { ChartLegend } from '@/components/ChartLegend';
import { curvePath } from '@/features/progress/forecastChart';
import {
  axisTicks,
  CHART_W,
  chartHeight,
  dayAxis,
  fitTicks,
  gridLines,
  weightRange,
  yScale,
} from '@/features/progress/verlauf/verlaufChart';
import { useChartWidth } from '@/hooks/useChartWidth';
import { fmtDayDot, fmtMonthShort } from '@/lib/format';
import { TREND_COLOR } from '@/lib/weightChart';

export interface StripMark<K extends string = string> {
  key: K;
  /** Its name: „Foto A“. */
  label: string;
  /** The letter in the knob; without it the knob is plain. */
  letter?: string;
  date: ISODate;
  /** What a screen reader says it stands at; without it the day. */
  valueText?: string;
}

const PAD = { left: 44, right: 14, top: 30, bottom: 24 };

/**
 * The weight trend with the photo days as points and marks that are dragged, clicked into place (the nearer one) or
 * moved from day to day with the arrow keys; with two marks the area between them is shaded. The caller decides which
 * photo a day means (`onPoint` hands over the date under the pointer). Comparison and time lapse.
 */
export function TrendStrip<K extends string>({
  trend,
  days,
  from,
  to,
  marks,
  onPoint,
  onStep,
  maxHeight = 150,
  minHeight = 130,
  testId,
}: {
  trend: WeightPoint[];
  /** The days with photos, old to new. */
  days: readonly ISODate[];
  from: ISODate;
  to: ISODate;
  marks: readonly StripMark<K>[];
  onPoint: (key: K, date: ISODate) => void;
  /** `by` photo days from where the mark stands. */
  onStep: (key: K, by: number) => void;
  maxHeight?: number;
  minHeight?: number;
  testId: string;
}) {
  const id = useId();
  const [width, measure] = useChartWidth(CHART_W);
  const axis = dayAxis(from, to, PAD, width, false);
  const height = chartHeight(width, maxHeight, minHeight);
  const line = dailyTrend(trend, from, to);
  const range = line.length ? weightRange(line.map((p) => p.kg)) : ([0, 1] as [number, number]);
  const bottom = height - PAD.bottom;
  const y = yScale(range, PAD.top, bottom);
  const yOf = (d: ISODate) => {
    const t = trendOn(trend, d);
    return t !== undefined ? y(t) : bottom;
  };
  const dragging = useRef<K | null>(null);
  const svgX = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - r.left) / (r.width || 1)) * width;
  };
  const xs = marks.map((m) => axis.x(m.date));
  return (
    <ChartFrame ref={measure}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        height={height}
        className="block w-full cursor-ew-resize touch-none select-none"
        data-testid={`${testId}-strip`}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const x = svgX(e);
          const near = marks.reduce((a, b) =>
            Math.abs(x - axis.x(b.date)) < Math.abs(x - axis.x(a.date)) ? b : a,
          );
          dragging.current = near.key;
          e.currentTarget.setPointerCapture(e.pointerId);
          onPoint(near.key, axis.dayAt(x));
        }}
        onPointerMove={(e) => dragging.current && onPoint(dragging.current, axis.dayAt(svgX(e)))}
        onPointerUp={() => (dragging.current = null)}
        onPointerCancel={() => (dragging.current = null)}
      >
        <defs>
          <clipPath id={`${id}-plot`}>
            <rect x={PAD.left} y={PAD.top - 6} width={axis.plotW} height={bottom - PAD.top + 12} />
          </clipPath>
        </defs>
        {xs.length === 2 && (
          <rect
            x={Math.min(...xs)}
            y={PAD.top - 6}
            width={Math.abs(xs[1]! - xs[0]!)}
            height={bottom - PAD.top + 6}
            fill="var(--primary)"
            fillOpacity={0.07}
          />
        )}
        {line.length > 0 &&
          gridLines(range, Math.max(1, Math.round((range[1] - range[0]) / 3))).map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
              <text
                x={PAD.left - 8}
                y={y(v) + 4}
                textAnchor="end"
                className="text-micro"
                fill="var(--muted-foreground)"
              >
                {v.toLocaleString('de-DE')}
              </text>
            </g>
          ))}
        {fitTicks(axisTicks(from, to), axis.x, width).map((t) => (
          <text
            key={t.date}
            x={t.x}
            y={height - 6}
            textAnchor="middle"
            className="text-micro"
            fill="var(--muted-foreground)"
          >
            {t.kind === 'day' ? fmtDayDot(t.date) : fmtMonthShort(t.date)}
          </text>
        ))}
        <g clipPath={`url(#${id}-plot)`}>
          {line.length > 1 && (
            <path
              d={curvePath(line.map((p) => [axis.x(p.date), y(p.kg)] as const))}
              fill="none"
              stroke={`var(${TREND_COLOR})`}
              strokeWidth={2}
            />
          )}
        </g>
        {/* Not clipped: the first photo stands on the axis. */}
        {days.map((d) => (
          <circle key={d} cx={axis.x(d)} cy={yOf(d)} r={3.5} fill="var(--muted-foreground)" />
        ))}
        {marks.map((m) => {
          const x = axis.x(m.date);
          const now = days.indexOf(m.date);
          return (
            <ChartMark
              key={m.key}
              label={m.label}
              min={0}
              max={days.length - 1}
              now={now}
              valueText={m.valueText ?? fmtDayDot(m.date)}
              className="[&:focus-visible>circle]:stroke-focus-ring [&:focus-visible>circle]:stroke-4"
              data-testid={`${testId}-mark-${m.key}`}
              onKeyDown={(e) => {
                const by =
                  e.key === 'ArrowLeft'
                    ? -1
                    : e.key === 'ArrowRight'
                      ? 1
                      : e.key === 'Home'
                        ? -now
                        : e.key === 'End'
                          ? days.length - 1 - now
                          : null;
                if (by === null) return;
                e.preventDefault();
                onStep(m.key, by);
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                dragging.current = m.key;
                (e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(e.pointerId);
              }}
            >
              {/* The area to grab: 44 across along the whole mark, invisible. */}
              <rect x={x - 22} y={0} width={44} height={bottom} fill="transparent" />
              <line x1={x} x2={x} y1={14} y2={bottom} stroke="var(--primary)" strokeWidth={2} />
              <circle cx={x} cy={13} r={11} fill="var(--primary)" stroke="var(--card)" strokeWidth={1.5} />
              {m.letter && (
                <text
                  x={x}
                  y={17.5}
                  textAnchor="middle"
                  className="text-xs"
                  fontWeight={700}
                  fill="var(--primary-foreground)"
                >
                  {m.letter}
                </text>
              )}
            </ChartMark>
          );
        })}
      </svg>
      <ChartLegend
        layout="inline"
        className="mt-1 px-2"
        items={[
          { key: 'trend', swatch: 'thickLine', color: `var(${TREND_COLOR})`, label: 'Trend' },
          { key: 'photo', swatch: 'point', color: 'var(--muted-foreground)', label: 'Foto' },
        ]}
      />
    </ChartFrame>
  );
}
