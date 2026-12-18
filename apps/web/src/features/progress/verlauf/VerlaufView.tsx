import {
  addDays,
  dateRange,
  diffDays,
  goalKindOf,
  isBlocked,
  phaseAdjustedTrend,
  round,
  startOfWeek,
  weightOn,
  type ISODate,
  type ProgressPhoto,
} from '@ft/shared';
import {
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { CHART_REGION } from '@/components/Chart';
import { Section } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { VerlaufRange } from '@/app/router';
import { fmt0, fmtDayDot, fmtPhotoWhen, fmtWeekdayDot, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Dash, Dot, Line } from '../chartLegend';
import { curvePath, tickStep } from '../forecastChart';
import { ProgressImage } from '../photos/ProgressImage';
import {
  Figure,
  kg2,
  LegendItem,
  NO_PICK,
  photosByDay,
  pickOfDay,
  signedKg,
  SvgThumb,
  Swatch,
  type PhotoPick,
  useOpenPhoto,
} from './parts';
import { useKcalMode, type KcalMode } from './kcalPref';
import { RANGE_TITLES, type VerlaufData } from './useVerlaufData';
import {
  AHEAD_DAYS,
  axisTicks,
  CHART_W,
  dayAxis,
  gridLines,
  KCAL_H,
  KCAL_PAD,
  kcalRange,
  THUMB,
  thinThumbs,
  WEIGHT_H,
  WEIGHT_PAD,
  daySpan,
  weightRange,
  yScale,
  type DayAxis,
} from './verlaufChart';

const monthShort = new Intl.DateTimeFormat('de-DE', { month: 'short' });
function tickLabel(t: { date: ISODate; kind: 'month' | 'day' }): string {
  if (t.kind === 'day') return fmtDayDot(t.date);
  const name = monthShort.format(new Date(`${t.date}T12:00:00`));
  return t.date.slice(5, 7) === '01' ? `${name} ${t.date.slice(0, 4)}` : name;
}

/** Whether a change of the trend goes the way of the goal (losing or gaining); maintaining has no direction. */
export function towardsGoal(change: number, data: VerlaufData): boolean {
  const kind = goalKindOf(data.settings);
  return kind === 'lose' ? change < 0 : kind === 'maintain' ? false : change > 0;
}

/**
 * A: the weight with the photos on their days, the kcal per week or per day (switch, per device) below it,
 * and the chosen day's photo on the right. The mouse over a chart chooses the day, a click holds it
 * ("festgehalten"), a second click lets it go, pressing and moving drags the held day; the arrow keys move it.
 */
export function VerlaufView({ data, range }: { data: VerlaufData; range: VerlaufRange }) {
  const { from, today } = data;
  const [hover, setHover] = useState<ISODate | null>(null);
  const [pinned, setPinned] = useState<ISODate | null>(null);
  const [pick, setPick] = useState<PhotoPick>(NO_PICK);
  const [kcalMode, setKcalMode] = useKcalMode();
  const clamp = (d: ISODate) => (d < from ? from : d > today ? today : d);
  const selected = clamp(pinned ?? hover ?? today);

  const weightAxis = useMemo(() => dayAxis(from, addDays(today, AHEAD_DAYS)), [from, today]);
  const kcalAxis = useMemo(() => dayAxis(from, addDays(today, AHEAD_DAYS), KCAL_PAD), [from, today]);
  const byDay = useMemo(() => photosByDay(data.photos), [data.photos]);
  // The photo day on or before the chosen day.
  const photoDay = useMemo(() => {
    let found: ISODate | null = null;
    for (const d of byDay.keys()) if (d <= selected && (!found || d > found)) found = d;
    return found;
  }, [byDay, selected]);
  const photo = photoDay ? pickOfDay(byDay.get(photoDay)!, pick) : null;

  const toggleAt = (date: ISODate) => setPinned((p) => (p === date ? null : date));
  const choosePhoto = (p: ProgressPhoto) => {
    setPick({ id: p.id, pose: p.pose ?? null });
    setPinned(p.date);
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <Figures data={data} />
        <Section
          title={
            <>
              Gewicht{' '}
              <span className="text-xs font-normal text-muted-foreground">
                {RANGE_TITLES[range]} und {AHEAD_DAYS} Tage Prognose
              </span>
            </>
          }
        >
          <WeightChart
            data={data}
            axis={weightAxis}
            byDay={byDay}
            pick={pick}
            selected={selected}
            pinned={pinned}
            onHover={setHover}
            onToggle={toggleAt}
            onPin={(d) => setPinned(clamp(d))}
            onUnpin={() => setPinned(null)}
            onPhoto={choosePhoto}
          />
        </Section>
        <Section
          title={
            <>
              {kcalMode === 'week' ? 'Kalorien pro Woche' : 'Kalorien pro Tag'}{' '}
              <span className="text-xs font-normal text-muted-foreground">
                {kcalMode === 'week' ? 'Ø am Tag gegen Budget' : 'gegen Budget'}
              </span>
            </>
          }
          action={
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={kcalMode}
              onValueChange={(v) => v && setKcalMode(v as KcalMode)}
              aria-label="Kalorien pro"
            >
              <ToggleGroupItem value="week" className="px-2.5 text-xs">
                Woche
              </ToggleGroupItem>
              <ToggleGroupItem value="day" className="px-2.5 text-xs">
                Tag
              </ToggleGroupItem>
            </ToggleGroup>
          }
        >
          <KcalChart
            data={data}
            axis={kcalAxis}
            mode={kcalMode}
            selected={selected}
            onHover={setHover}
            onToggle={toggleAt}
            onPin={(d) => setPinned(clamp(d))}
          />
        </Section>
      </div>
      <DayPhotoPanel
        data={data}
        selected={selected}
        pinned={pinned !== null}
        photo={photo}
        dayPhotos={photoDay ? byDay.get(photoDay)! : []}
        kcalMode={kcalMode}
        onPick={(p) => setPick({ id: p.id, pose: p.pose ?? null })}
      />
    </div>
  );
}

function Figures({ data }: { data: VerlaufData }) {
  const { from, today, trend, weights, photos, settings } = data;
  const latest = weights.at(-1);
  const last = trend.at(-1);
  // The trend on the first day of the range (or its first value inside it) against today's.
  const startPoint = trend.find((p) => p.date >= from);
  const start = weightOn(trend, from) !== undefined ? { date: from, kg: weightOn(trend, from)! } : startPoint;
  const change = last && start ? round(last.kg - start.kg, 2) : null;
  const phases = settings.waterPhases ?? [];
  const trend30 = phaseAdjustedTrend(
    weights.filter((w) => w.date >= addDays(today, -29)),
    phases,
  );
  const weekly = trend30 ? round(trend30.slopePerDay * 7, 2) : null;
  const trend30Phase = dateRange(addDays(today, -29), today).some((d) => isBlocked(phases, d));
  const inRange = photos.filter((p) => p.date >= from && p.date <= today);
  const photoDayCount = new Set(inRange.map((p) => p.date)).size;
  return (
    <Section>
      <dl className="tabular grid grid-cols-4 gap-2 p-4 text-center">
        <Figure
          label="Trend"
          value={last ? kg2(last.kg) : NO_VALUE}
          sub={latest ? `${kg2(latest.kg)} am ${fmtDayDot(latest.date)}` : undefined}
        />
        <Figure
          label="Veränderung"
          value={change === null ? NO_VALUE : signedKg(change)}
          sub={start ? `seit ${fmtDayDot(start.date)}${start.date.slice(0, 4)}` : undefined}
          tone={change !== null && towardsGoal(change, data) ? 'good' : undefined}
        />
        <Figure
          label="Trend / Woche"
          value={weekly === null ? NO_VALUE : signedKg(weekly)}
          sub={trend30Phase ? '30 Tage, ohne Kreatin-Phase' : 'letzte 30 Tage'}
        />
        <Figure
          label="Fotos"
          value={fmt0(inRange.length)}
          sub={`an ${fmt0(photoDayCount)} ${photoDayCount === 1 ? 'Tag' : 'Tagen'}`}
        />
      </dl>
    </Section>
  );
}

/** Shared pointer handling of both charts: the x position in chart units. */
function chartX(e: { clientX: number; currentTarget: Element }): number {
  const r = e.currentTarget.getBoundingClientRect();
  return ((e.clientX - r.left) / (r.width || 1)) * CHART_W;
}

/** Movement in px after which a pressed pointer drags the chosen day instead of clicking. */
const DRAG_PX = 4;

/**
 * Pointer handling of both charts: hovering (mouse) shows a day, a click holds or releases it, and a
 * press that moves drags the held day along (pointer capture, so it may leave the chart); the day stays
 * held after letting go. A finger only drags sideways (`touch-pan-y` keeps the page scrolling).
 */
function useChartPointer(
  axis: DayAxis,
  today: ISODate,
  { onHover, onToggle, onPin }: Pick<ChartHandlers, 'onHover' | 'onToggle' | 'onPin'>,
) {
  const press = useRef<{ id: number; x: number; dragging: boolean } | null>(null);
  // A click that ends a drag is no click.
  const dragged = useRef(false);
  const dayOf = (e: { clientX: number; currentTarget: Element }) => axis.dayAt(chartX(e), today);
  return {
    onPointerDown: (e: PointerEvent<SVGSVGElement>) => {
      if (e.button !== 0) return;
      press.current = { id: e.pointerId, x: e.clientX, dragging: false };
      dragged.current = false;
    },
    onPointerMove: (e: PointerEvent<SVGSVGElement>) => {
      const p = press.current;
      if (p && p.id === e.pointerId) {
        if (!p.dragging && Math.abs(e.clientX - p.x) >= DRAG_PX) {
          p.dragging = true;
          dragged.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        if (p.dragging) {
          onPin(dayOf(e));
          return;
        }
      }
      if (e.pointerType !== 'touch') onHover(dayOf(e));
    },
    onPointerUp: (e: PointerEvent<SVGSVGElement>) => {
      if (press.current?.id === e.pointerId) press.current = null;
    },
    onPointerCancel: () => {
      press.current = null;
    },
    onPointerLeave: () => {
      if (!press.current?.dragging) onHover(null);
    },
    onClick: (e: MouseEvent<SVGSVGElement>) => {
      if (dragged.current) {
        dragged.current = false;
        return;
      }
      onToggle(dayOf(e));
    },
  };
}

interface ChartHandlers {
  onHover: (d: ISODate | null) => void;
  onToggle: (d: ISODate) => void;
  onPin: (d: ISODate) => void;
}

function WeightChart({
  data,
  axis,
  byDay,
  pick,
  selected,
  pinned,
  onHover,
  onToggle,
  onPin,
  onUnpin,
  onPhoto,
}: {
  data: VerlaufData;
  axis: DayAxis;
  byDay: Map<ISODate, ProgressPhoto[]>;
  pick: PhotoPick;
  selected: ISODate;
  pinned: ISODate | null;
  onHover: (d: ISODate | null) => void;
  onToggle: (d: ISODate) => void;
  onPin: (d: ISODate) => void;
  onUnpin: () => void;
  onPhoto: (p: ProgressPhoto) => void;
}) {
  const id = useId();
  const { from, today, weights, trend, forecast, regions } = data;
  const end = axis.to;
  const visibleWeights = weights.filter((w) => w.date >= from && w.date <= today);
  const visibleTrend = trend.filter((p) => p.date >= from && p.date <= today);
  // The trend line starts at the range's first day when a value from before carries into it.
  const before = weightOn(trend, from);
  const trendLine =
    before !== undefined && visibleTrend[0]?.date !== from
      ? [{ date: from, kg: before }, ...visibleTrend]
      : visibleTrend;
  const yr = weightRange([
    ...visibleWeights.map((w) => w.kg),
    ...trendLine.map((p) => p.kg),
    ...forecast.flatMap((p) => [p.lo, p.hi]),
  ]);
  const plotBottom = WEIGHT_H - WEIGHT_PAD.bottom;
  const y = yScale(yr, WEIGHT_PAD.top, plotBottom);
  const step = tickStep(yr[1] - yr[0]);
  const days = [...byDay.entries()]
    .filter(([d]) => d >= from && d <= today)
    .map(([date, photos]) => ({ date, photos, photo: pickOfDay(photos, pick)! }));
  const thumbs = thinThumbs(days, axis.x);
  const trendAt = (d: ISODate) => weightOn(trend, d);
  const band =
    forecast.length > 1
      ? curvePath(forecast.map((p) => [axis.x(p.date), y(p.hi)] as const)) +
        curvePath([...forecast].reverse().map((p) => [axis.x(p.date), y(p.lo)] as const)).replace(/^M/, 'L') +
        'Z'
      : '';
  const selTrend = trendAt(selected);

  const onKey = (e: KeyboardEvent) => {
    const next =
      e.key === 'ArrowLeft'
        ? addDays(selected, -1)
        : e.key === 'ArrowRight'
          ? addDays(selected, 1)
          : e.key === 'Home'
            ? from
            : e.key === 'End'
              ? today
              : null;
    if (e.key === 'Escape' && pinned) {
      e.preventDefault();
      onUnpin();
      return;
    }
    if (next === null) return;
    e.preventDefault();
    onPin(next);
  };
  const pointer = useChartPointer(axis, today, { onHover, onToggle, onPin });

  return (
    <figure className="px-2 pb-3">
      <svg
        role="slider"
        aria-label="Tag im Diagramm"
        aria-roledescription="Diagramm"
        aria-valuemin={0}
        aria-valuemax={diffDays(from, today)}
        aria-valuenow={diffDays(from, selected)}
        aria-valuetext={`${fmtWeekdayDot(selected)}${pinned ? ', festgehalten' : ''}`}
        tabIndex={0}
        viewBox={`0 0 ${CHART_W} ${WEIGHT_H}`}
        className="block h-auto w-full cursor-crosshair touch-pan-y rounded-md select-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        data-testid="verlauf-weight"
        onKeyDown={onKey}
        {...pointer}
      >
        <defs>
          <clipPath id={`${id}-plot`}>
            <rect
              x={WEIGHT_PAD.left}
              y={WEIGHT_PAD.top - 4}
              width={axis.plotW}
              height={plotBottom - WEIGHT_PAD.top + 8}
            />
          </clipPath>
          <clipPath id={`${id}-thumb`} clipPathUnits="objectBoundingBox">
            <rect width={1} height={1} rx={0.16} ry={0.12} />
          </clipPath>
        </defs>
        {gridLines(yr, step).map((v) => (
          <g key={v}>
            <line
              x1={WEIGHT_PAD.left}
              x2={CHART_W - WEIGHT_PAD.right}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--border)"
            />
            <text
              x={WEIGHT_PAD.left - 8}
              y={y(v) + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--muted-foreground)"
            >
              {v.toLocaleString('de-DE')}
            </text>
          </g>
        ))}
        {axisTicks(from, end).map((t) => (
          <text
            key={t.date}
            x={axis.x(t.date)}
            y={WEIGHT_H - 8}
            textAnchor="middle"
            fontSize={11}
            fill="var(--muted-foreground)"
          >
            {tickLabel(t)}
          </text>
        ))}
        <g clipPath={`url(#${id}-plot)`}>
          {regions.map((r) => (
            <rect
              key={r.from}
              x={axis.x(r.from) - axis.dayW / 2}
              y={WEIGHT_PAD.top}
              width={axis.x(r.to) - axis.x(r.from) + axis.dayW}
              height={plotBottom - WEIGHT_PAD.top}
              fill={`var(${CHART_REGION.color})`}
              fillOpacity={CHART_REGION.alpha}
              data-mark="phase"
            />
          ))}
          {band && <path d={band} fill="var(--forecast)" fillOpacity={0.18} />}
          {forecast.length > 1 && (
            <path
              d={curvePath(forecast.map((p) => [axis.x(p.date), y(p.kg)] as const))}
              fill="none"
              stroke="var(--forecast)"
              strokeWidth={2}
              strokeDasharray="5 4"
            />
          )}
          {visibleWeights.map((w) => (
            <circle
              key={w.date}
              cx={axis.x(w.date)}
              cy={y(w.kg)}
              r={2.4}
              fill="var(--muted-foreground)"
              opacity={0.7}
            />
          ))}
          {trendLine.length > 1 && (
            <path
              d={curvePath(trendLine.map((p) => [axis.x(p.date), y(p.kg)] as const))}
              fill="none"
              stroke="var(--foreground)"
              strokeWidth={2}
              strokeLinejoin="round"
            />
          )}
        </g>
        <line
          x1={axis.x(today)}
          x2={axis.x(today)}
          y1={WEIGHT_PAD.top}
          y2={plotBottom}
          stroke="var(--border)"
          strokeWidth={1.5}
        />
        <text x={axis.x(today) + 4} y={WEIGHT_PAD.top + 10} fontSize={10} fill="var(--muted-foreground)">
          heute
        </text>
        {/* The photo days: a dashed line from the picture down to the trend, a point on the trend. */}
        {thumbs.map((d) => {
          const t = trendAt(d.date);
          const x = axis.x(d.date);
          return (
            <g key={d.date} data-photo-day={d.date}>
              {d.thumb && t !== undefined && (
                <line
                  x1={x}
                  x2={x}
                  y1={THUMB.top + THUMB.h + 2}
                  y2={y(t)}
                  stroke="var(--muted-foreground)"
                  strokeOpacity={0.35}
                  strokeDasharray="2 3"
                />
              )}
              {t !== undefined && (
                <circle
                  cx={x}
                  cy={y(t)}
                  r={4}
                  fill="var(--card)"
                  stroke="var(--foreground)"
                  strokeWidth={1.8}
                />
              )}
            </g>
          );
        })}
        <line
          x1={axis.x(selected)}
          x2={axis.x(selected)}
          y1={THUMB.top + THUMB.h + 4}
          y2={plotBottom}
          stroke="var(--muted-foreground)"
          strokeDasharray="3 3"
          pointerEvents="none"
        />
        {selTrend !== undefined && (
          <circle
            cx={axis.x(selected)}
            cy={y(selTrend)}
            r={5}
            fill="var(--primary)"
            stroke="var(--card)"
            strokeWidth={2}
            pointerEvents="none"
          />
        )}
        {thumbs
          .filter((d) => d.thumb)
          .map((d) => {
            const x = axis.x(d.date) - THUMB.w / 2;
            const on = d.date === selected;
            return (
              <g
                key={d.date}
                role="button"
                aria-label={`Foto vom ${fmtWeekdayDot(d.date)}`}
                className="cursor-pointer"
                data-testid="verlauf-thumb"
                onClick={(e) => {
                  e.stopPropagation();
                  onPhoto(d.photo);
                }}
              >
                <SvgThumb
                  photo={d.photo}
                  x={x}
                  y={THUMB.top}
                  width={THUMB.w}
                  height={THUMB.h}
                  clipPath={`url(#${id}-thumb)`}
                />
                {on && (
                  <rect
                    x={x - 2}
                    y={THUMB.top - 2}
                    width={THUMB.w + 4}
                    height={THUMB.h + 4}
                    rx={8}
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth={2.5}
                  />
                )}
                {d.photos.length > 1 && (
                  <g>
                    <circle
                      cx={x + THUMB.w - 6}
                      cy={THUMB.top + 7}
                      r={7.5}
                      fill="var(--foreground)"
                      fillOpacity={0.75}
                    />
                    <text
                      x={x + THUMB.w - 6}
                      y={THUMB.top + 10.5}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={700}
                      fill="var(--background)"
                    >
                      {d.photos.length}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
      </svg>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs text-muted-foreground">
        <LegendItem swatch={<Dot />}>Wiegung</LegendItem>
        <LegendItem swatch={<Line color="var(--foreground)" thick />}>Trend</LegendItem>
        {forecast.length > 1 && <LegendItem swatch={<Dash color="var(--forecast)" />}>Prognose</LegendItem>}
        {regions.some((r) => r.to >= from && r.from <= end) && (
          <LegendItem swatch={<Swatch color={`var(${CHART_REGION.color})`} opacity={0.35} />}>
            Kreatin-Phase
          </LegendItem>
        )}
        <LegendItem swatch={<Swatch color="var(--muted)" />}>Foto</LegendItem>
      </ul>
    </figure>
  );
}

interface KcalBar {
  key: string;
  from: ISODate;
  to: ISODate;
  kcal: number;
  budget: number | null;
  /** `none`: no budget (week) or an incomplete day: grey. */
  verdict: 'ok' | 'over' | 'none';
  label: string;
}

/** The bars of the kcal chart: Ø per week, or every logged day (incomplete days grey). */
function kcalBars(data: VerlaufData, mode: KcalMode): KcalBar[] {
  if (mode === 'day')
    return data.days.map((d) => ({
      key: d.date,
      from: d.date,
      to: d.date,
      kcal: d.kcal,
      budget: d.budget,
      verdict: !d.complete ? 'none' : d.kcal > d.budget ? 'over' : 'ok',
      label: fmtWeekdayDot(d.date),
    }));
  return data.weeks.flatMap((w) =>
    w.avgKcal === null
      ? []
      : [
          {
            key: w.weekStart,
            from: w.weekStart,
            to: addDays(w.weekStart, 6),
            kcal: w.avgKcal,
            budget: w.budget,
            verdict: w.budget === null ? 'none' : w.avgKcal > w.budget ? 'over' : 'ok',
            label: `Woche ab ${fmtDayDot(w.weekStart)}`,
          } satisfies KcalBar,
        ],
  );
}

const BAR_COLOR = { ok: '--good', over: '--over', none: '--bar-neutral' } as const;

function KcalChart({
  data,
  axis,
  mode,
  selected,
  onHover,
  onToggle,
  onPin,
}: {
  data: VerlaufData;
  axis: DayAxis;
  mode: KcalMode;
  selected: ISODate;
} & ChartHandlers) {
  const id = useId();
  const { from, today, regions } = data;
  const bars = kcalBars(data, mode);
  const { range, step } = kcalRange(bars.flatMap((b) => [b.kcal, ...(b.budget !== null ? [b.budget] : [])]));
  const bottom = KCAL_H - KCAL_PAD.bottom;
  const y = yScale(range, KCAL_PAD.top, bottom);
  const budgetPoints = bars.flatMap((b) => {
    const s = b.budget !== null ? daySpan(b.from, b.to, axis) : null;
    return s ? [[(s.x0 + s.x1) / 2, y(b.budget!)] as const] : [];
  });
  const pointer = useChartPointer(axis, today, { onHover, onToggle, onPin });
  return (
    <figure className="px-2 pb-3">
      <svg
        aria-hidden
        viewBox={`0 0 ${CHART_W} ${KCAL_H}`}
        className="block h-auto w-full cursor-crosshair touch-pan-y select-none"
        data-testid="verlauf-kcal"
        data-mode={mode}
        {...pointer}
      >
        <defs>
          <clipPath id={`${id}-plot`}>
            <rect x={KCAL_PAD.left} y={KCAL_PAD.top} width={axis.plotW} height={bottom - KCAL_PAD.top} />
          </clipPath>
        </defs>
        {gridLines(range, step).map((v) => (
          <g key={v}>
            <line
              x1={KCAL_PAD.left}
              x2={CHART_W - KCAL_PAD.right}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--border)"
            />
            <text
              x={KCAL_PAD.left - 8}
              y={y(v) + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--muted-foreground)"
            >
              {fmt0(v)}
            </text>
          </g>
        ))}
        {axisTicks(from, axis.to).map((t) => (
          <text
            key={t.date}
            x={axis.x(t.date)}
            y={KCAL_H - 8}
            textAnchor="middle"
            fontSize={11}
            fill="var(--muted-foreground)"
          >
            {tickLabel(t)}
          </text>
        ))}
        <g clipPath={`url(#${id}-plot)`}>
          {regions.map((r) => (
            <rect
              key={r.from}
              x={axis.x(r.from) - axis.dayW / 2}
              y={KCAL_PAD.top}
              width={axis.x(r.to) - axis.x(r.from) + axis.dayW}
              height={bottom - KCAL_PAD.top}
              fill={`var(${CHART_REGION.color})`}
              fillOpacity={CHART_REGION.alpha}
            />
          ))}
          {bars.map((b) => {
            const s = daySpan(b.from, b.to, axis);
            if (!s) return null;
            const gap = Math.min(3, (s.x1 - s.x0) * 0.12);
            const top = y(b.kcal);
            const on = selected >= b.from && selected <= b.to;
            return (
              <rect
                key={b.key}
                x={s.x0 + gap}
                y={top}
                width={Math.max(1, s.x1 - s.x0 - 2 * gap)}
                height={Math.max(0, bottom - top)}
                rx={mode === 'week' ? 2 : 1}
                fill={`var(${BAR_COLOR[b.verdict]})`}
                opacity={on ? 1 : 0.85}
                data-week={mode === 'week' ? b.key : undefined}
                data-day={mode === 'day' ? b.key : undefined}
                data-verdict={b.verdict}
              />
            );
          })}
          {budgetPoints.length > 1 && (
            <path
              d={`M${budgetPoints.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join('L')}`}
              fill="none"
              stroke="var(--foreground)"
              strokeWidth={1.5}
            />
          )}
        </g>
        <line
          x1={axis.x(selected)}
          x2={axis.x(selected)}
          y1={KCAL_PAD.top}
          y2={bottom}
          stroke="var(--muted-foreground)"
          strokeDasharray="3 3"
          pointerEvents="none"
        />
      </svg>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 px-2 text-xs text-muted-foreground">
        <LegendItem swatch={<Swatch color="var(--good)" />}>im Budget</LegendItem>
        <LegendItem swatch={<Swatch color="var(--over)" />}>darüber</LegendItem>
        {mode === 'day' && (
          <LegendItem swatch={<Swatch color="var(--bar-neutral)" />}>unvollständig</LegendItem>
        )}
        <LegendItem swatch={<Line color="var(--foreground)" />}>Budget</LegendItem>
      </ul>
      <div className="relative max-w-full overflow-hidden">
        <table className="sr-only">
          <caption>
            {mode === 'week' ? 'Kalorien pro Woche, Ø am Tag gegen Budget' : 'Kalorien pro Tag gegen Budget'}
          </caption>
          <tbody>
            {bars.map((b) => (
              <tr key={b.key}>
                <td>{b.label}</td>
                <td>{fmt0(b.kcal)} kcal</td>
                <td>{b.budget !== null ? `Budget ${fmt0(b.budget)} kcal` : NO_VALUE}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function DayPhotoPanel({
  data,
  selected,
  pinned,
  photo,
  dayPhotos,
  kcalMode,
  onPick,
}: {
  data: VerlaufData;
  selected: ISODate;
  pinned: boolean;
  photo: ProgressPhoto | null;
  dayPhotos: ProgressPhoto[];
  kcalMode: KcalMode;
  onPick: (p: ProgressPhoto) => void;
}) {
  const { trend, weights, from, weeks } = data;
  const weighed = weights.find((w) => w.date === selected)?.kg;
  const t = weightOn(trend, selected);
  const startPoint = weightOn(trend, from) ?? trend.find((p) => p.date >= from)?.kg;
  const since = t !== undefined && startPoint !== undefined ? round(t - startPoint, 2) : null;
  const week = weeks.find((w) => w.weekStart === startOfWeek(selected));
  const day = kcalMode === 'day' ? data.days.find((d) => d.date === selected) : undefined;
  const kcal =
    kcalMode === 'day'
      ? day && { kcal: day.kcal, budget: day.budget }
      : week?.avgKcal != null
        ? { kcal: week.avgKcal, budget: week.budget }
        : undefined;
  const ago = photo ? diffDays(photo.date, selected) : 0;
  const openPhoto = useOpenPhoto();
  return (
    <Section className="lg:sticky lg:top-[calc(var(--safe-top)+4.5rem)]">
      <div className="flex min-h-12 items-center justify-between gap-2 px-4 pt-2">
        <h2 className="tabular text-base font-semibold" data-testid="verlauf-panel-when">
          {photo ? fmtPhotoWhen(photo) : fmtWeekdayDot(selected)}
        </h2>
        {pinned && <Badge variant="secondary">festgehalten</Badge>}
      </div>
      <div className="px-4">
        {photo ? (
          <button
            type="button"
            aria-label={`Großansicht: Foto vom ${fmtWeekdayDot(photo.date)}`}
            onClick={() => openPhoto(photo)}
            className="block w-full cursor-zoom-in rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            data-testid="verlauf-panel-photo"
          >
            <ProgressImage
              photo={photo}
              size="full"
              alt={`Foto vom ${fmtWeekdayDot(photo.date)}`}
              className="aspect-[3/4] w-full rounded-xl"
            />
          </button>
        ) : (
          <div className="grid aspect-[3/4] w-full place-items-center rounded-xl bg-muted text-sm text-muted-foreground">
            Kein Foto
          </div>
        )}
        {ago > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Foto vor {fmt0(ago)} {ago === 1 ? 'Tag' : 'Tagen'}
          </p>
        )}
        {dayPhotos.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {dayPhotos.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Foto ${fmtPhotoWhen(p)}${p.pose ? `, ${p.pose}` : ''}`}
                aria-pressed={p.id === photo?.id}
                onClick={() => onPick(p)}
                className={cn(
                  'overflow-hidden rounded-lg outline-offset-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                  p.id === photo?.id ? 'ring-2 ring-primary' : 'opacity-80 hover:opacity-100',
                )}
              >
                <ProgressImage photo={p} size="thumb" alt="" className="h-16 w-12" />
              </button>
            ))}
          </div>
        )}
      </div>
      <dl
        className="tabular grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 p-4 text-sm"
        data-testid="verlauf-panel"
      >
        <dt className="text-muted-foreground">Tag im Diagramm</dt>
        <dd className="text-right font-semibold">{fmtWeekdayDot(selected)}</dd>
        <dt className="text-muted-foreground">Gewicht</dt>
        <dd className="text-right font-semibold">{weighed !== undefined ? kg2(weighed) : NO_VALUE}</dd>
        <dt className="text-muted-foreground">Trend</dt>
        <dd className="text-right font-semibold">{t !== undefined ? kg2(t) : NO_VALUE}</dd>
        <dt className="text-muted-foreground">seit Beginn</dt>
        <dd
          className={cn(
            'text-right font-semibold',
            since !== null && towardsGoal(since, data) && 'text-good-text',
          )}
        >
          {since !== null ? signedKg(since) : NO_VALUE}
        </dd>
        <dt className="text-muted-foreground">
          {kcalMode === 'week' ? 'Ø kcal dieser Woche' : 'kcal an diesem Tag'}
        </dt>
        <dd className="text-right">
          {kcal ? (
            <>
              <span className="font-semibold">{fmt0(kcal.kcal)}</span>
              {kcal.budget !== null && <span className="text-muted-foreground"> / {fmt0(kcal.budget)}</span>}
            </>
          ) : (
            NO_VALUE
          )}
        </dd>
        <dt className="text-muted-foreground">Pose</dt>
        <dd className="text-right font-semibold">{photo?.pose ?? NO_VALUE}</dd>
      </dl>
    </Section>
  );
}
