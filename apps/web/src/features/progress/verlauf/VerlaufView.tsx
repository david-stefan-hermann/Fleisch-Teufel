import {
  addDays,
  dailyTrend,
  dateRange,
  diffDays,
  goalKindOf,
  isBlocked,
  round,
  weeklyTrend,
  trendOn,
  type ISODate,
  type WeightPoint,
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
import { FORECAST_BAND_ALPHA, FORECAST_COLOR, FORECAST_DASH, TREND_COLOR } from '@/lib/weightChart';
import { ChartButton, ChartSlider } from '@/components/ChartControls';
import { ChartFrame } from '@/components/ChartFrame';
import { ChartLegend, type LegendEntry } from '@/components/ChartLegend';
import { Footnote } from '@/components/Footnote';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { EmptyState, Section, SectionBody } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Badge } from '@/components/ui/badge';
import {
  BUDGET_LEGEND,
  BUDGET_LINE,
  KCAL_COLOR,
  KCAL_OPACITY,
  kcalLegend,
  kcalRange,
  kcalWord,
  stepPath,
  type KcalBarVerdict,
} from '@/lib/kcalChart';
import {
  fmt0,
  fmt2,
  fmtDayDot,
  fmtDayDotYear,
  fmtDaySpan,
  fmtPhotoWhen,
  fmtWeekdayDot,
  NO_VALUE,
} from '@/lib/format';
import { curvePath, tickStep } from '../forecastChart';
import { ProgressImage } from '../photos/ProgressImage';
import {
  kg2,
  NO_PICK,
  photosByDay,
  pickOfDay,
  signedKg,
  SvgThumb,
  type PhotoPick,
  useOpenPhoto,
} from './parts';
import { useKcalMode, type KcalMode } from './kcalPref';
import { RANGE_TITLES, type VerlaufData } from './useVerlaufData';
import {
  AHEAD_DAYS,
  axisTicks,
  blockTicks,
  CHART_W,
  chartHeight,
  fitTicks,
  dayAxis,
  gridLines,
  KCAL_H,
  KCAL_PAD,
  THUMB,
  thinThumbs,
  WEIGHT_H,
  WEIGHT_PAD,
  daySpan,
  weightRange,
  yScale,
  type DayAxis,
} from './verlaufChart';
import { useChartWidth } from '@/hooks/useChartWidth';
import { PhotoButton } from '@/components/PhotoButton';

const monthShort = new Intl.DateTimeFormat('de-DE', { month: 'short' });
function tickLabel(t: { date: ISODate; kind: 'month' | 'day' }): string {
  if (t.kind === 'day') return fmtDayDot(t.date);
  const name = monthShort.format(new Date(`${t.date}T12:00:00`));
  return t.date.slice(5, 7) === '01' ? `${name} ${t.date.slice(0, 4)}` : name;
}

/** The legend entry of the days a creatine phase leaves out, also under the time lapse. */
export const PHASE_LEGEND: LegendEntry = {
  key: 'phase',
  swatch: 'region',
  color: `var(${CHART_REGION.color})`,
  opacity: CHART_REGION.alpha * 2,
  label: 'Kreatin-Phase',
};

/** Whether a change of the trend goes the way of the goal (losing or gaining); maintaining has no direction. */
export function towardsGoal(change: number, data: Pick<VerlaufData, 'settings'>): boolean {
  const kind = goalKindOf(data.settings);
  return kind === 'lose' ? change < 0 : kind === 'maintain' ? false : change > 0;
}

/**
 * A: the weight with the photos on their days, the kcal per week or per day (switch, per device) below it,
 * and the chosen day's photo on the right. The mouse over a chart chooses the day, a click holds it
 * ("festgehalten"), a second click lets it go, pressing and moving drags the held day; the arrow keys move it.
 */
export function VerlaufView({ data }: { data: VerlaufData }) {
  const { from, today } = data;
  const [hover, setHover] = useState<ISODate | null>(null);
  const [pinned, setPinned] = useState<ISODate | null>(null);
  const [pick, setPick] = useState<PhotoPick>(NO_PICK);
  const [kcalMode, setKcalMode] = useKcalMode();
  const clamp = (d: ISODate) => (d < from ? from : d > today ? today : d);
  // A held day stays held in every range it lies in.
  const held = pinned && pinned === clamp(pinned) ? pinned : null;
  const selected = clamp(held ?? hover ?? today);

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
        <Section title="Gewicht" subtitle={`${RANGE_TITLES[data.range]}, ${AHEAD_DAYS} Tage voraus`}>
          <WeightChart
            data={data}
            byDay={byDay}
            pick={pick}
            selected={selected}
            pinned={held}
            onHover={setHover}
            onToggle={toggleAt}
            onPin={(d) => setPinned(clamp(d))}
            onUnpin={() => setPinned(null)}
            onPhoto={choosePhoto}
          />
        </Section>
        <Section
          title={kcalMode === 'week' ? 'Kalorien pro Woche' : 'Kalorien pro Tag'}
          subtitle={kcalMode === 'week' ? 'Ø am Tag gegen Budget' : 'gegen Budget'}
        >
          <SectionBody>
            <RangeSwitch label="Kalorien pro" options={KCAL_MODES} value={kcalMode} onChange={setKcalMode} />
          </SectionBody>
          <KcalChart
            data={data}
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
        pinned={held !== null}
        photo={photo}
        dayPhotos={photoDay ? byDay.get(photoDay)! : []}
        kcalMode={kcalMode}
        onPick={(p) => setPick({ id: p.id, pose: p.pose ?? null })}
      />
    </div>
  );
}

/** The days the bars stand for: the weekly ones begin with the first whole block, not with the range. */
function barsSpan({ weeks, rows, from, today }: VerlaufData, mode: KcalMode): string {
  const [n, one, many, since] =
    mode === 'week'
      ? [weeks.length, 'Woche', 'Wochen', weeks[0]?.from ?? from]
      : [rows.length, 'Tag', 'Tage', from];
  return `${fmt0(n)} ${n === 1 ? one : many} ab ${fmtDayDotYear(since, today)}`;
}

const KCAL_MODES: { value: KcalMode; label: string }[] = [
  { value: 'week', label: 'Woche' },
  { value: 'day', label: 'Tag' },
];

/** A signed figure without its unit ("+1,20"); the `Stat` shows "kg" behind it. */
const signed = (v: number) => `${v > 0 ? '+' : ''}${fmt2(v)}`;

/** Where "Veränderung" counts from: the trend on the first day of the range, or its first value inside it. */
function startOf(trend: readonly WeightPoint[], from: ISODate): WeightPoint | undefined {
  const kg = trendOn(trend, from);
  return kg !== undefined ? { date: from, kg } : trend.find((p) => p.date >= from);
}

function Figures({ data }: { data: VerlaufData }) {
  const { from, today, trend, weights, photos, settings } = data;
  const latest = weights.at(-1);
  const last = trend.at(-1);
  const start = startOf(trend, from);
  const change = last && start ? round(last.kg - start.kg, 2) : null;
  const phases = settings.waterPhases ?? [];
  const weekly = weeklyTrend(weights, today, phases);
  const trend30Phase = dateRange(addDays(today, -29), today).some((d) => isBlocked(phases, d));
  const inRange = photos.filter((p) => p.date >= from && p.date <= today);
  const photoDayCount = new Set(inRange.map((p) => p.date)).size;
  return (
    <Section>
      <SectionBody>
        <StatGrid columns={4}>
          <Stat
            label="Trend"
            value={last ? fmt2(last.kg) : NO_VALUE}
            unit={last ? 'kg' : undefined}
            sub={[latest && `${kg2(latest.kg)} am ${fmtDayDotYear(latest.date, today)}`]}
          />
          <Stat
            label="Veränderung"
            value={change === null ? NO_VALUE : signed(change)}
            unit={change === null ? undefined : 'kg'}
            sub={[start && `seit ${fmtDayDotYear(start.date, today)}`]}
            tone={change !== null && towardsGoal(change, data) ? 'good' : undefined}
          />
          <Stat
            label="Pro Woche"
            value={weekly === null ? NO_VALUE : signed(weekly)}
            unit={weekly === null ? undefined : 'kg'}
            sub={trend30Phase ? ['letzte 30 Tage', 'ohne Kreatin-Phase'] : ['letzte 30 Tage']}
          />
          <Stat
            label="Fotos"
            value={fmt0(inRange.length)}
            sub={`an ${fmt0(photoDayCount)} ${photoDayCount === 1 ? 'Tag' : 'Tagen'}`}
          />
        </StatGrid>
      </SectionBody>
    </Section>
  );
}

/** Shared pointer handling of both charts: the x position in chart units. */
function chartX(e: { clientX: number; currentTarget: Element }, width: number): number {
  const r = e.currentTarget.getBoundingClientRect();
  return ((e.clientX - r.left) / (r.width || 1)) * width;
}

/** The charts on a phone (`chartHeight`). */
const WEIGHT_MIN_H = 280;
const KCAL_MIN_H = 160;

/** Movement in px after which a pressed pointer drags the chosen day instead of clicking. */
const DRAG_PX = 4;

/**
 * Pointer handling of both charts: hovering (mouse) shows a day, a click holds or releases it, and a
 * press that moves drags the held day along (pointer capture, so it may leave the chart); the day stays
 * held after letting go. A finger only drags sideways (`touch-pan-y` keeps the page scrolling).
 */
function useChartPointer(
  axis: DayAxis,
  width: number,
  today: ISODate,
  { onHover, onToggle, onPin }: Pick<ChartHandlers, 'onHover' | 'onToggle' | 'onPin'>,
) {
  const press = useRef<{ id: number; x: number; dragging: boolean } | null>(null);
  // A click that ends a drag is no click.
  const dragged = useRef(false);
  const dayOf = (e: { clientX: number; currentTarget: Element }) => axis.dayAt(chartX(e, width), today);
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
  const end = addDays(today, AHEAD_DAYS);
  const [width, measure] = useChartWidth(CHART_W);
  const height = chartHeight(width, WEIGHT_H, WEIGHT_MIN_H);
  const axis = dayAxis(from, end, WEIGHT_PAD, width);
  const visibleWeights = weights.filter((w) => w.date >= from && w.date <= today);
  // Every day at the value the figures give it; the day before the range leads the line in from the axis.
  const trendLine = dailyTrend(trend, addDays(from, -1), today);
  const yr = weightRange([
    ...visibleWeights.map((w) => w.kg),
    ...trendLine.map((p) => p.kg),
    ...forecast.flatMap((p) => [p.lo, p.hi]),
  ]);
  const plotBottom = height - WEIGHT_PAD.bottom;
  const y = yScale(yr, WEIGHT_PAD.top, plotBottom);
  const step = tickStep(yr[1] - yr[0]);
  const days = [...byDay.entries()]
    .filter(([d]) => d >= from && d <= today)
    .map(([date, photos]) => ({ date, photos, photo: pickOfDay(photos, pick)! }));
  const thumbs = thinThumbs(days, axis.x);
  const trendAt = (d: ISODate) => trendOn(trend, d);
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
  const pointer = useChartPointer(axis, width, today, { onHover, onToggle, onPin });

  return (
    <ChartFrame as="figure" ref={measure}>
      <ChartSlider
        label="Tag im Diagramm"
        min={0}
        max={diffDays(from, today)}
        now={diffDays(from, selected)}
        valueText={`${fmtWeekdayDot(selected)}${pinned ? ', festgehalten' : ''}`}
        viewBox={`0 0 ${width} ${height}`}
        height={height}
        className="w-full cursor-crosshair"
        data-testid="verlauf-weight"
        onKeyDown={onKey}
        {...pointer}
        controls={thumbs
          .filter((d) => d.thumb)
          .map((d) => {
            // At the edge of a narrow chart the picture stays inside; its line stays on the day.
            const x = Math.min(axis.x(d.date) - THUMB.w / 2, width - THUMB.w - 3);
            const on = d.date === selected;
            return (
              <ChartButton
                key={d.date}
                label={`Foto vom ${fmtWeekdayDot(d.date)}`}
                className="group/thumb"
                data-testid="verlauf-thumb"
                onPress={() => onPhoto(d.photo)}
              >
                <SvgThumb
                  photo={d.photo}
                  x={x}
                  y={THUMB.top}
                  width={THUMB.w}
                  height={THUMB.h}
                  clipPath={`url(#${id}-thumb)`}
                />
                <rect
                  x={x - 3}
                  y={THUMB.top - 3}
                  width={THUMB.w + 6}
                  height={THUMB.h + 6}
                  rx={9}
                  fill="none"
                  stroke="var(--focus-ring)"
                  strokeWidth={3}
                  className="opacity-0 group-focus-visible/thumb:opacity-100"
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
                      className="text-micro"
                      fontWeight={700}
                      fill="var(--background)"
                    >
                      {d.photos.length}
                    </text>
                  </g>
                )}
              </ChartButton>
            );
          })}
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
              x2={width - WEIGHT_PAD.right}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--border)"
            />
            <text
              x={WEIGHT_PAD.left - 8}
              y={y(v) + 4}
              textAnchor="end"
              className="text-micro"
              fill="var(--muted-foreground)"
            >
              {v.toLocaleString('de-DE')}
            </text>
          </g>
        ))}
        {fitTicks(axisTicks(from, end), axis.x, width).map((t) => (
          <text
            key={t.date}
            x={t.x}
            y={height - 8}
            textAnchor="middle"
            className="text-micro"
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
          {band && <path d={band} fill={`var(${FORECAST_COLOR})`} fillOpacity={FORECAST_BAND_ALPHA} />}
          {forecast.length > 1 && (
            <path
              d={curvePath(forecast.map((p) => [axis.x(p.date), y(p.kg)] as const))}
              fill="none"
              stroke={`var(${FORECAST_COLOR})`}
              strokeWidth={2}
              strokeDasharray={FORECAST_DASH}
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
              stroke={`var(${TREND_COLOR})`}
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
        <text
          // Left of the line where the word would leave the chart.
          textAnchor={axis.x(today) + 36 > width ? 'end' : 'start'}
          x={axis.x(today) + (axis.x(today) + 36 > width ? -4 : 4)}
          y={WEIGHT_PAD.top + 10}
          className="text-micro"
          fill="var(--muted-foreground)"
        >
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
      </ChartSlider>
      <ChartLegend
        layout="inline"
        className="mt-1 px-2"
        items={
          [
            { key: 'weighed', swatch: 'dot', color: 'var(--muted-foreground)', label: 'Gewicht' },
            { key: 'trend', swatch: 'thickLine', color: `var(${TREND_COLOR})`, label: 'Trend' },
            ...(forecast.length > 1
              ? [
                  {
                    key: 'forecast',
                    swatch: 'dash',
                    color: `var(${FORECAST_COLOR})`,
                    label: 'Prognose',
                  } as const,
                  {
                    key: 'band',
                    swatch: 'band',
                    color: `var(${FORECAST_COLOR})`,
                    opacity: FORECAST_BAND_ALPHA,
                    label: 'Spanne',
                  } as const,
                ]
              : []),
            ...(regions.some((r) => r.to >= from && r.from <= end) ? [PHASE_LEGEND] : []),
            // The mark a photo day leaves on the trend: a ring in the ink colour.
            { key: 'photo', swatch: 'dot', color: 'var(--foreground)', label: 'Foto' },
          ] satisfies LegendEntry[]
        }
      />
    </ChartFrame>
  );
}

interface KcalBar {
  from: ISODate;
  to: ISODate;
  /** Null: nothing logged. */
  kcal: number | null;
  budget: number;
  verdict: KcalBarVerdict;
  label: string;
}

/** The bars of the kcal chart: every day, or blocks of seven days (an incomplete day pale until it is over). */
function kcalBars(data: VerlaufData, mode: KcalMode): KcalBar[] {
  if (mode === 'week')
    return data.weeks.map((w) => ({
      from: w.from,
      to: w.to,
      kcal: w.avgKcal,
      budget: w.budget,
      verdict: w.verdict ?? 'none',
      label: fmtDaySpan(w.from, w.to),
    }));
  const logged = new Map(data.kcal.days.map((d) => [d.date, d]));
  return data.kcal.budgets.map(({ date, budget }) => ({
    from: date,
    to: date,
    kcal: logged.get(date)?.kcal ?? null,
    budget,
    verdict: logged.get(date)?.verdict ?? 'none',
    label: fmtWeekdayDot(date),
  }));
}

function KcalChart({
  data,
  mode,
  selected,
  onHover,
  onToggle,
  onPin,
}: {
  data: VerlaufData;
  mode: KcalMode;
  selected: ISODate;
} & ChartHandlers) {
  const id = useId();
  const { from, today, regions } = data;
  const blocks = kcalBars(data, mode);
  const bars = blocks.flatMap((b) => (b.kcal === null ? [] : [{ ...b, kcal: b.kcal }]));
  const hasGoal = data.goals.length > 0;
  const { range, step } = kcalRange([...bars.map((b) => b.kcal), ...blocks.map((b) => b.budget)]);
  const [width, measure] = useChartWidth(CHART_W);
  const height = chartHeight(width, KCAL_H, KCAL_MIN_H);
  const axis = dayAxis(from, addDays(today, AHEAD_DAYS), KCAL_PAD, width);
  const bottom = height - KCAL_PAD.bottom;
  const y = yScale(range, KCAL_PAD.top, bottom);
  const budget = blocks.flatMap((b) => {
    const s = daySpan(b.from, b.to, axis);
    return s ? [{ ...s, y: y(b.budget) }] : [];
  });
  const ticks =
    mode === 'week'
      ? blockTicks(blocks, axis, KCAL_PAD.left, width).map((b) => ({ key: b.from, x: b.x, label: b.label }))
      : fitTicks(axisTicks(from, axis.to), axis.x, width).map((t) => ({
          key: t.date,
          x: t.x,
          label: tickLabel(t),
        }));
  const pointer = useChartPointer(axis, width, today, { onHover, onToggle, onPin });
  return (
    <ChartFrame as="figure" ref={measure}>
      <svg
        aria-hidden
        viewBox={`0 0 ${width} ${height}`}
        height={height}
        className="block w-full cursor-crosshair touch-pan-y select-none"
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
            <line x1={KCAL_PAD.left} x2={width - KCAL_PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
            <text
              x={KCAL_PAD.left - 8}
              y={y(v) + 4}
              textAnchor="end"
              className="text-micro"
              fill="var(--muted-foreground)"
            >
              {fmt0(v)}
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <text
            key={t.key}
            x={t.x}
            y={height - 8}
            textAnchor="middle"
            className="text-micro"
            fill="var(--muted-foreground)"
          >
            {t.label}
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
                key={b.from}
                x={s.x0 + gap}
                y={top}
                width={Math.max(1, s.x1 - s.x0 - 2 * gap)}
                height={Math.max(0, bottom - top)}
                rx={mode === 'week' ? 2 : 1}
                fill={`var(${KCAL_COLOR[b.verdict]})`}
                opacity={(on ? 1 : 0.85) * KCAL_OPACITY[b.verdict]}
                data-week={mode === 'week' ? b.from : undefined}
                data-day={mode === 'day' ? b.from : undefined}
                data-verdict={b.verdict}
              />
            );
          })}
          <path
            d={stepPath(budget)}
            fill="none"
            stroke={`var(${BUDGET_LINE.color})`}
            strokeWidth={BUDGET_LINE.width}
            data-testid="budget-line"
          />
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
      <ChartLegend layout="inline" className="mt-1 px-2" items={[...kcalLegend(hasGoal), BUDGET_LEGEND]} />
      <Footnote className="mt-1 px-2">{barsSpan(data, mode)}</Footnote>
      <div className="relative max-w-full overflow-hidden">
        <table className="sr-only">
          <caption>
            {mode === 'week' ? 'Kalorien pro Woche, Ø am Tag gegen Budget' : 'Kalorien pro Tag gegen Budget'}
          </caption>
          <tbody>
            {bars.map((b) => (
              <tr key={b.from}>
                <td>{b.label}</td>
                <td>{fmt0(b.kcal)} kcal</td>
                <td>Budget {fmt0(b.budget)} kcal</td>
                <td>{kcalWord(b.verdict, hasGoal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartFrame>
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
  const t = trendOn(trend, selected);
  const start = startOf(trend, from);
  const since = t !== undefined && start && start.date <= selected ? round(t - start.kg, 2) : null;
  const week = weeks.find((w) => selected >= w.from && selected <= w.to);
  const day = kcalMode === 'day' ? data.kcal.days.find((d) => d.date === selected) : undefined;
  const kcal =
    kcalMode === 'day'
      ? day && { kcal: day.kcal, budget: day.budget }
      : week?.avgKcal != null
        ? { kcal: week.avgKcal, budget: week.budget }
        : undefined;
  const ago = photo ? diffDays(photo.date, selected) : 0;
  const openPhoto = useOpenPhoto();
  return (
    <Section
      className="lg:sticky lg:top-[calc(var(--safe-top)+8rem)]"
      title={
        <span className="tabular" data-testid="verlauf-panel-when">
          {photo ? fmtPhotoWhen(photo) : fmtWeekdayDot(selected)}
        </span>
      }
      action={pinned && <Badge variant="secondary">festgehalten</Badge>}
    >
      <div className="px-4">
        {photo ? (
          <PhotoButton
            aria-label={`Großansicht: Foto vom ${fmtWeekdayDot(photo.date)}`}
            zoom
            onClick={() => openPhoto(photo)}
            className="w-full rounded-lg"
            data-testid="verlauf-panel-photo"
          >
            <ProgressImage
              photo={photo}
              size="full"
              alt={`Foto vom ${fmtWeekdayDot(photo.date)}`}
              className="aspect-[3/4] w-full rounded-lg"
            />
          </PhotoButton>
        ) : (
          <EmptyState
            compact
            title="Kein Foto"
            className="aspect-[3/4] w-full place-content-center justify-items-center rounded-lg border border-dashed"
          />
        )}
        {ago > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Foto vor {fmt0(ago)} {ago === 1 ? 'Tag' : 'Tagen'}
          </p>
        )}
        {dayPhotos.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {dayPhotos.map((p) => (
              <PhotoButton
                key={p.id}
                aria-label={`Foto ${fmtPhotoWhen(p)}${p.pose ? `, ${p.pose}` : ''}`}
                state="pressed"
                selected={p.id === photo?.id}
                onClick={() => onPick(p)}
              >
                <ProgressImage photo={p} size="thumb" alt="" className="h-16 w-12" />
              </PhotoButton>
            ))}
          </div>
        )}
      </div>
      <KeyValueList dense className="p-4" data-testid="verlauf-panel">
        <KeyValueRow label="Tag im Diagramm" value={fmtWeekdayDot(selected)} />
        <KeyValueRow label="Gewicht" value={weighed !== undefined ? kg2(weighed) : NO_VALUE} />
        <KeyValueRow label="Trend" value={t !== undefined ? kg2(t) : NO_VALUE} />
        <KeyValueRow
          label={start ? `Veränderung seit ${fmtDayDotYear(start.date, data.today)}` : 'Veränderung'}
          value={since !== null ? signedKg(since) : NO_VALUE}
          tone={since !== null && towardsGoal(since, data) ? 'good' : undefined}
        />
        <KeyValueRow
          label={
            kcalMode === 'day'
              ? 'kcal an diesem Tag'
              : week
                ? `Ø kcal ${fmtDaySpan(week.from, week.to)}`
                : 'Ø kcal der Woche'
          }
          value={
            kcal ? (
              <>
                {fmt0(kcal.kcal)}
                <span className="font-normal text-muted-foreground"> / {fmt0(kcal.budget)}</span>
              </>
            ) : (
              NO_VALUE
            )
          }
        />
        <KeyValueRow label="Pose" value={photo?.pose ?? NO_VALUE} />
      </KeyValueList>
    </Section>
  );
}
