import { memo, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ChartButton, ChartSlider } from '@/components/ChartControls';
import { useChartWidth } from '@/hooks/useChartWidth';
import { fmt0, fmtFixed, NO_VALUE } from '@/lib/format';
import { ChartTooltip, type TooltipRow } from './ChartTooltip';
import {
  bandPath,
  curvePath,
  GLUCOSE_FLOOR,
  glucoseTicks,
  pointNear,
  type GlucosePointAt,
} from './glucoseScale';
import { barPath } from './scale';

export interface GlucoseCurve {
  key: string;
  label: string;
  /** Ascending in `min`; a longer stretch without points breaks the line. */
  points: readonly GlucosePointAt[];
  /** `main` strong, `thin` pale (many days on each other), `median` in the text colour. */
  look: 'main' | 'thin' | 'median';
}
export interface ChartMeal {
  id: string;
  min: number;
  name: string;
  /** Null: not known. */
  carbs: number | null;
}
export interface ChartEvent {
  key: string;
  name: string;
  detail: string;
  min: number;
}

const LEFT = 40;
const RIGHT = 14;
const TOP = 12;
const LANE = 84;
const FOOT = 22;
const carbsText = (m: ChartMeal) => (m.carbs === null ? NO_VALUE : `${fmt0(m.carbs)}\u00a0g KH`);
const one = (v: number) => fmtFixed(v, 1);

/** The pale lines. Apart from the rest, so the pointer does not draw hundreds of them again. */
const ThinLines = memo(function ThinLines({
  paths,
  dimmed,
}: {
  paths: readonly { key: string; d: string }[];
  dimmed: boolean;
}) {
  // The more lines lie on each other, the paler each of them.
  const opacity = paths.length > 14 ? Math.max(0.08, 0.35 * Math.sqrt(14 / paths.length)) : 0.35;
  return (
    <g
      fill="none"
      stroke="var(--bolus)"
      strokeWidth={1}
      strokeLinejoin="round"
      strokeLinecap="round"
      opacity={dimmed ? 0.5 : 1}
    >
      {paths.map((p) => (
        <path key={p.key} d={p.d} strokeOpacity={opacity} />
      ))}
    </g>
  );
});

/**
 * Glucose over the time of day (or from the beginning of a meal) with the target range as a band. Below it, on the same
 * axis, a lane of its own with the carbs of the meals (columns, own scale). One crosshair and tooltip for all; the arrow
 * keys go in steps of 5 minutes, with Shift by the hour, up and down through the pale lines. It shows values only, never
 * a verdict; where nothing was measured there is no line.
 */
export function GlucoseChart({
  label,
  curves,
  band,
  range,
  top,
  meals,
  events = [],
  from = 0,
  to,
  ticks,
  formatX,
  noTime = 'keine Uhrzeit',
  height = 280,
  selectedMeal = null,
  onMeal,
  highlighted = null,
  onHighlight,
  onPick,
}: {
  label: string;
  curves: readonly GlucoseCurve[];
  /** The middle half of many days. */
  band?: readonly { min: number; lo: number; hi: number }[];
  /** The target range, mmol/l. */
  range: readonly [number, number];
  /** The upper end of the scale, mmol/l. */
  top: number;
  meals?: readonly ChartMeal[];
  events?: readonly ChartEvent[];
  from?: number;
  to: number;
  /** Where the axis is lettered, in minutes. */
  ticks: readonly number[];
  formatX: (min: number) => string;
  /** What the slider says before a place is chosen. */
  noTime?: string;
  height?: number;
  selectedMeal?: string | null;
  onMeal?: (id: string) => void;
  /** The pale line that stands out. */
  highlighted?: string | null;
  onHighlight?: (key: string | null) => void;
  onPick?: (key: string) => void;
}) {
  const [width, ref] = useChartWidth(900);
  const [hover, setHover] = useState<{ min: number; y: number } | null>(null);
  const lane = meals ? LANE : 0;
  const total = TOP + height + lane + FOOT;
  const bottom = TOP + height;
  const { x, y } = useMemo(
    () => ({
      x: (min: number) => LEFT + ((min - from) / (to - from)) * (width - LEFT - RIGHT),
      y: (v: number) => TOP + (1 - (v - GLUCOSE_FLOOR) / (top - GLUCOSE_FLOOR)) * height,
    }),
    [from, to, width, top, height],
  );
  const drawn = useMemo(() => curves.map((c) => ({ ...c, d: curvePath(c.points, x, y) })), [curves, x, y]);
  const pale = useMemo(() => drawn.filter((c) => c.look === 'thin'), [drawn]);
  const area = useMemo(() => (band ? bandPath(band, x, y) : ''), [band, x, y]);
  const laneBase = bottom + LANE - 6;
  const maxCarbs = Math.max(60, ...(meals ?? []).map((m) => m.carbs ?? 0));
  const barH = (g: number | null) => Math.max(3, ((g ?? 0) / maxCarbs) * (LANE - 36));

  const place = (min: number, py: number | null) => {
    const m = Math.max(from, Math.min(to, Math.round(min / 5) * 5));
    setHover({ min: m, y: py ?? TOP + 10 });
    if (!onHighlight || py === null) return;
    let best: { key: string; d: number } | null = null;
    for (const c of pale) {
      const p = pointNear(c.points, m);
      if (!p) continue;
      const d = Math.abs(y(p.mmol) - py);
      if (!best || d < best.d) best = { key: c.key, d };
    }
    onHighlight(best && best.d < 40 ? best.key : null);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    place(from + ((e.clientX - box.left - LEFT) / (width - LEFT - RIGHT)) * (to - from), e.clientY - box.top);
  };
  const onKey = (e: KeyboardEvent) => {
    const now = hover?.min ?? Math.round((from + to) / 2);
    const step = e.shiftKey ? 60 : 5;
    if (e.key === 'ArrowRight') place(now + step, null);
    else if (e.key === 'ArrowLeft') place(now - step, null);
    else if (e.key === 'Home') place(from, null);
    else if (e.key === 'End') place(to, null);
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && onHighlight && pale.length) {
      const i = pale.findIndex((c) => c.key === highlighted);
      const next = i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : -1) + pale.length) % pale.length;
      onHighlight(pale[next]!.key);
      if (!hover) setHover({ min: now, y: TOP + 10 });
    } else if (e.key === 'Enter' && highlighted) onPick?.(highlighted);
    else return;
    e.preventDefault();
  };
  const leave = () => {
    setHover(null);
    onHighlight?.(null);
  };

  const strong = drawn.filter((c) => c.look !== 'thin');
  const lit = pale.find((c) => c.key === highlighted);
  const shown = lit ? [...strong, lit] : strong;
  const color = (c: GlucoseCurve) => (c.look === 'median' ? 'var(--foreground)' : 'var(--bolus)');
  const spread = hover && band ? pointNear(band, hover.min) : null;
  const rows: TooltipRow[] = hover
    ? [
        ...shown.map((c) => {
          const p = pointNear(c.points, hover.min);
          return { color: color(c), label: c.label, value: p ? `${one(p.mmol)}\u00a0mmol/l` : 'kein Wert' };
        }),
        ...(spread
          ? [{ label: 'Mittlere Hälfte', value: `${one(spread.lo)} bis ${one(spread.hi)}\u00a0mmol/l` }]
          : []),
        ...(meals ?? [])
          .filter((m) => Math.abs(m.min - hover.min) <= 20)
          .map((m) => ({ color: 'var(--carbs)', label: m.name, value: carbsText(m) })),
        ...events
          .filter((t) => Math.abs(t.min - hover.min) <= 20)
          .map((t) => ({ color: 'var(--exercise)', label: t.name, value: t.detail })),
      ]
    : [];

  return (
    <div ref={ref} className="relative">
      <ChartSlider
        label={label}
        min={from}
        max={to}
        now={hover?.min ?? from}
        valueText={
          hover
            ? `${formatX(hover.min)}: ${rows.map((r) => `${r.label} ${String(r.value)}`).join(', ')}`
            : noTime
        }
        width={width}
        height={total}
        viewBox={`0 0 ${width} ${total}`}
        onPointerMove={onMove}
        onPointerLeave={leave}
        onKeyDown={onKey}
        onBlur={leave}
        onClick={() => highlighted && onPick?.(highlighted)}
        className={onPick && highlighted ? 'cursor-pointer' : undefined}
        controls={meals?.map((m, i) => {
          const before = meals[i - 1];
          const next = meals[i + 1];
          const tight =
            (before && x(m.min) - x(before.min) < 104) || (next && x(next.min) - x(m.min) < 104) || false;
          const cx = Math.min(x(m.min), width - RIGHT - 24);
          const h = barH(m.carbs);
          return (
            <ChartButton
              key={m.id}
              label={`${m.name}, ${formatX(m.min)}${m.carbs === null ? '' : `, ${fmt0(m.carbs)} g Kohlenhydrate`}`}
              onPress={() => onMeal?.(m.id)}
              className="group"
            >
              <rect x={cx - 22} y={bottom + 4} width={44} height={LANE - 8} fill="transparent" />
              <path
                d={barPath(cx - 9, laneBase - h, 18, h, 4)}
                fill="var(--carbs)"
                className="group-focus-visible:stroke-[var(--focus-ring)] group-focus-visible:[stroke-width:3]"
              />
              <text
                x={cx}
                y={laneBase - h - 5}
                textAnchor="middle"
                className="tabular text-micro font-medium"
                fill="var(--foreground)"
              >
                {tight || m.name.length > 16 ? '' : `${m.name} `}
                {m.carbs !== null && `${fmt0(m.carbs)}\u00a0g`}
              </text>
            </ChartButton>
          );
        })}
      >
        <rect
          x={LEFT}
          width={Math.max(0, width - LEFT - RIGHT)}
          y={y(range[1])}
          height={y(range[0]) - y(range[1])}
          fill="var(--muted-foreground)"
          opacity={0.08}
        />
        {glucoseTicks(top).map((t) => (
          <g key={t}>
            <line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} stroke="var(--border)" />
            <text
              x={LEFT - 8}
              y={y(t) + 4}
              textAnchor="end"
              className="tabular text-micro"
              fill="var(--muted-foreground)"
            >
              {t}
            </text>
          </g>
        ))}
        {range.map((v) => (
          <line
            key={v}
            x1={LEFT}
            x2={width - RIGHT}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--muted-foreground)"
            strokeDasharray="2 3"
            opacity={0.7}
          />
        ))}
        {ticks.map((t) => (
          <text
            key={t}
            x={x(t)}
            y={total - 5}
            textAnchor={t === from ? 'start' : t === to ? 'end' : 'middle'}
            className="tabular text-micro"
            fill="var(--muted-foreground)"
          >
            {formatX(t)}
          </text>
        ))}
        {lane > 0 && <line x1={LEFT} x2={width - RIGHT} y1={laneBase} y2={laneBase} stroke="var(--border)" />}
        {events.map((t) => {
          const end = x(t.min) > width - 160;
          return (
            <g key={t.key}>
              <line
                x1={x(t.min)}
                x2={x(t.min)}
                y1={TOP}
                y2={lane ? laneBase : bottom}
                stroke="var(--exercise)"
                strokeWidth={1.5}
              />
              <text
                x={x(t.min) + (end ? -6 : 6)}
                y={TOP + 14}
                textAnchor={end ? 'end' : 'start'}
                className="text-micro font-medium"
                fill="var(--exercise-text)"
              >
                {t.name}
              </text>
            </g>
          );
        })}
        {meals?.map((m) => (
          <line
            key={m.id}
            x1={x(m.min)}
            x2={x(m.min)}
            y1={TOP}
            y2={bottom + 6}
            stroke={m.id === selectedMeal ? 'var(--primary)' : 'var(--carbs)'}
            strokeWidth={m.id === selectedMeal ? 1.5 : 1}
            strokeDasharray={m.id === selectedMeal ? undefined : '3 4'}
          />
        ))}
        {from < 0 && (
          <line
            x1={x(0)}
            x2={x(0)}
            y1={TOP}
            y2={bottom}
            stroke="var(--muted-foreground)"
            strokeDasharray="3 4"
          />
        )}
        <ThinLines paths={pale} dimmed={!!lit} />
        {area && <path d={area} fill="var(--bolus)" opacity={0.25} />}
        {shown.map((c) => (
          <path
            key={c.key}
            d={c.d}
            fill="none"
            stroke={color(c)}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {hover && (
          <>
            <line
              x1={x(hover.min)}
              x2={x(hover.min)}
              y1={TOP}
              y2={lane ? laneBase : bottom}
              stroke="var(--muted-foreground)"
            />
            {shown.map((c) => {
              const p = pointNear(c.points, hover.min);
              return (
                p && (
                  <circle
                    key={c.key}
                    cx={x(p.min)}
                    cy={y(p.mmol)}
                    r={4.5}
                    fill={color(c)}
                    stroke="var(--card)"
                    strokeWidth={2}
                  />
                )
              );
            })}
          </>
        )}
      </ChartSlider>
      {hover && <ChartTooltip x={x(hover.min)} y={hover.y} title={formatX(hover.min)} rows={rows} />}
    </div>
  );
}

/** The height of the times below a strip with `axis`. */
export const STRIP_AXIS = 16;

/** A day as a narrow strip: curve, range and meals. All strips of a list have the same axes. */
export const GlucoseStrip = memo(function GlucoseStrip({
  points,
  meals,
  range,
  top,
  width,
  height,
  ticks,
  axis,
}: {
  points: readonly GlucosePointAt[];
  meals: readonly { id: string; min: number; carbs: number }[];
  range: readonly [number, number];
  top: number;
  /** In screen pixels, measured once for the whole list. */
  width: number;
  height: number;
  ticks: readonly number[];
  /** Letters the ticks below (at the last strip). */
  axis?: (min: number) => string;
}) {
  const x = (min: number) => (min / 1440) * width;
  const y = (v: number) => (1 - (v - GLUCOSE_FLOOR) / (top - GLUCOSE_FLOOR)) * height;
  /** At most just under a quarter of the strip. */
  const bar = (carbs: number) => (Math.min(16, 2 + carbs / 8) / 72) * height;
  const total = height + (axis ? STRIP_AXIS : 0);
  return (
    <svg width={width} height={total} viewBox={`0 0 ${width} ${total}`} aria-hidden className="block">
      {axis &&
        ticks.map((m) => (
          <text
            key={m}
            x={x(m)}
            y={height + 13}
            textAnchor={m ? 'middle' : 'start'}
            className="tabular text-micro"
            fill="var(--muted-foreground)"
          >
            {axis(m)}
          </text>
        ))}
      <rect
        width={width}
        y={y(range[1])}
        height={y(range[0]) - y(range[1])}
        fill="var(--muted-foreground)"
        opacity={0.1}
      />
      {ticks.map((m) => (
        <line key={m} x1={x(m)} x2={x(m)} y1={0} y2={height} stroke="var(--border)" />
      ))}
      {meals.map((m) => (
        <path
          key={m.id}
          d={barPath(x(m.min) - 4, height - bar(m.carbs), 8, bar(m.carbs), 3)}
          fill="var(--carbs)"
        />
      ))}
      <path
        d={curvePath(points, x, y)}
        fill="none"
        stroke="var(--bolus)"
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
});
