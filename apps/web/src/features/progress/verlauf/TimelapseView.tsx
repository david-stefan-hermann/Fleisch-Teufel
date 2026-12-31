import {
  ALL_POSES,
  dailyTrend,
  photoSeries,
  round,
  trendOn,
  type ISODate,
  type ProgressPhoto,
} from '@ft/shared';
import { IconPause, IconPlay } from '@/components/icons';
import { useEffect, useId, useMemo, useState } from 'react';
import { CHART_REGION } from '@/components/Chart';
import { TREND_COLOR } from '@/lib/weightChart';
import { ChartFrame } from '@/components/ChartFrame';
import { ChartLegend, type LegendEntry } from '@/components/ChartLegend';
import { Field } from '@/components/Field';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { EmptyState, Section } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Scrubber } from '@/components/Scrubber';
import { Button } from '@/components/ui/button';
import type { VerlaufSearch } from '@/app/router';
import { progressMediaPath } from '@/db/progressMedia';
import { fmt0, fmtDayDot, fmtWeekdayDot, NO_VALUE } from '@/lib/format';
import { curvePath, tickStep } from '../forecastChart';
import { ProgressImage } from '../photos/ProgressImage';
import { kg2, PoseFilterChips, signedKg, usePoseFilter } from './parts';
import type { VerlaufData } from './useVerlaufData';
import { PHASE_LEGEND, towardsGoal } from './VerlaufView';
import {
  axisTicks,
  CHART_W,
  chartHeight,
  fitTicks,
  dayAxis,
  gridLines,
  WEIGHT_H,
  weightRange,
  yScale,
  type Pad,
} from './verlaufChart';
import { useChartWidth } from '@/hooks/useChartWidth';

/** Milliseconds per photo. */
export const SPEEDS = { slow: 1200, normal: 600, fast: 250 } as const;
export type Speed = keyof typeof SPEEDS;
export const SPEED_OPTIONS: { value: Speed; label: string }[] = [
  { value: 'slow', label: 'langsam' },
  { value: 'normal', label: 'normal' },
  { value: 'fast', label: 'schnell' },
];
/** Big images loaded at the same time ahead of playing. */
const PRELOAD_PARALLEL = 4;
const PAD: Pad = { left: 44, right: 14, top: 14, bottom: 28 };
/** The chart on a phone (`chartHeight`). */
const CHART_MIN_H = 240;

/**
 * Loads the big images of a series in the background, at most four at a time, so the time lapse does not
 * wait for them (the stage shows the thumbnail until then).
 */
export function usePreload(series: readonly ProgressPhoto[]) {
  useEffect(() => {
    const queue = series.map((p) => progressMediaPath(p.mediaId));
    let alive = true;
    const images: HTMLImageElement[] = [];
    const next = () => {
      const src = queue.shift();
      if (!alive || !src) return;
      const img = new Image();
      images.push(img);
      img.onload = img.onerror = next;
      img.src = src;
    };
    for (let k = 0; k < PRELOAD_PARALLEL; k++) next();
    return () => {
      alive = false;
      for (const img of images) img.onload = img.onerror = null;
    };
  }, [series]);
}

/** Where the shown photo stands now; when it is gone, the next one (the one of its day first), else the last. */
function placeOf(series: readonly ProgressPhoto[], shown: ProgressPhoto): number {
  const same = series.findIndex((p) => p.id === shown.id);
  if (same >= 0) return same;
  const next = series.findIndex((p) => p.date >= shown.date);
  return next >= 0 ? next : Math.max(0, series.length - 1);
}

/**
 * Playing a series: the photo shown (and the one before, under it while fading), one step per tick. The place is held by
 * the photo, so it stays when the photos change (another device, a new pose of one); another `pose` chosen starts anew.
 */
export function useLapse(series: ProgressPhoto[], speed: Speed, pose: string | null) {
  const [at, setAt] = useState<{ pose: string | null; shown: ProgressPhoto | null; prev: string | null }>({
    pose,
    shown: null,
    prev: null,
  });
  if (at.pose !== pose) setAt({ pose, shown: null, prev: null });
  const shown = at.pose === pose ? at.shown : null;
  const index = shown ? placeOf(series, shown) : 0;
  const before = at.pose === pose ? series.findIndex((p) => p.id === at.prev) : -1;
  const prev = before < 0 ? null : before;
  const [playing, setPlaying] = useState(false);

  const show = (next: number) =>
    setAt({
      pose,
      shown: series[Math.max(0, Math.min(series.length - 1, next))] ?? null,
      prev: series[index]?.id ?? null,
    });

  // One step per tick; the last photo stays one tick, then playing stops.
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (index >= series.length - 1) setPlaying(false);
      else setAt({ pose, shown: series[index + 1]!, prev: series[index]!.id });
    }, SPEEDS[speed]);
    return () => clearTimeout(timer);
  }, [playing, speed, series, index, pose]);

  const toggle = () => {
    if (playing) return setPlaying(false);
    // At the end, play starts again from the first photo.
    if (index >= series.length - 1) setAt({ pose, shown: series[0] ?? null, prev: null });
    setPlaying(true);
  };
  return { index, prev, playing, show, toggle, stop: () => setPlaying(false) };
}

/**
 * C: the photos of a series one after the other, with the weight running along on the right. Play, pause,
 * scrub, speed and pose; the timer stops at the end and when the view changes (unmount).
 */
export function TimelapseView({ data, search }: { data: VerlaufData; search: VerlaufSearch }) {
  const { pose, poses, setPose } = usePoseFilter(data, search);
  const series = useMemo(() => photoSeries(data.photos, pose ?? ALL_POSES), [data.photos, pose]);
  const [speed, setSpeed] = useState<Speed>('normal');
  const {
    index,
    prev,
    playing,
    show,
    stop,
    toggle: togglePlay,
  } = useLapse(series, speed, search.pose ?? null);
  usePreload(series);

  if (series.length === 0)
    return (
      <Section>
        <EmptyState compact title="Noch keine Fotos" />
      </Section>
    );
  const photo = series[index]!;
  const under = prev !== null && prev !== index ? series[prev] : undefined;
  const first = series[0]!;
  const tFirst = trendOn(data.trend, first.date);
  const tShown = trendOn(data.trend, photo.date);
  const change = tFirst !== undefined && tShown !== undefined ? round(tShown - tFirst, 2) : null;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div>
        <div
          className="relative mx-auto aspect-[3/4] w-full max-w-[calc((100dvh-19rem)*0.75)] overflow-hidden rounded-lg bg-photo-bg"
          data-testid="timelapse-stage"
          data-index={index}
        >
          {under && (
            <ProgressImage
              key={`u-${under.id}`}
              photo={under}
              size="full"
              alt=""
              className="absolute inset-0"
            />
          )}
          <ProgressImage
            key={photo.id}
            photo={photo}
            size="full"
            alt={`Foto vom ${fmtWeekdayDot(photo.date)}`}
            className="absolute inset-0 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-350"
          />
          <Button
            variant="on-photo"
            size="icon-lg"
            className="absolute top-3 right-3"
            aria-label={playing ? 'Anhalten' : 'Abspielen'}
            onClick={togglePlay}
          >
            {playing ? (
              <IconPause className="size-5" aria-hidden />
            ) : (
              <IconPlay className="size-5" aria-hidden />
            )}
          </Button>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-scrim/55 to-transparent p-4 pt-16 text-on-photo">
            <div>
              <p className="tabular text-sm opacity-90">
                {fmtWeekdayDot(photo.date)} {photo.date.slice(0, 4)}
              </p>
              <p className="tabular text-stat-lg font-bold">
                {tShown !== undefined ? kg2(tShown) : NO_VALUE}
              </p>
            </div>
            <p className="tabular text-sm opacity-90">{change !== null ? signedKg(change) : ''}</p>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <Scrubber
            label="Foto im Zeitraffer"
            valueText={fmtWeekdayDot(photo.date)}
            min={0}
            max={Math.max(1, series.length - 1)}
            value={index}
            disabled={series.length < 2}
            onChange={(v) => {
              stop();
              show(v);
            }}
          />
          <span className="tabular shrink-0 text-sm text-muted-foreground" data-testid="timelapse-count">
            {fmt0(index + 1)} / {fmt0(series.length)}
          </span>
        </div>
        <div className="mt-4 grid gap-4">
          <Field label="Tempo">
            {(labelId) => (
              <RangeSwitch
                aria-labelledby={labelId}
                options={SPEED_OPTIONS}
                value={speed}
                onChange={setSpeed}
              />
            )}
          </Field>
          <PoseFilterChips
            poses={poses}
            value={pose}
            onChange={(p) => {
              stop();
              setPose(p);
            }}
          />
        </div>
      </div>
      <Section title="Gewicht im Zeitraffer">
        <TimelapseChart data={data} series={series} index={index} />
        <KeyValueList dense className="px-4 pb-4">
          <KeyValueRow
            label={`Start ${fmtDayDot(first.date)}`}
            value={tFirst !== undefined ? kg2(tFirst) : NO_VALUE}
          />
          <KeyValueRow
            label={`Gezeigt ${fmtDayDot(photo.date)}`}
            value={tShown !== undefined ? kg2(tShown) : NO_VALUE}
          />
          <KeyValueRow
            label="Veränderung"
            value={change !== null ? signedKg(change) : NO_VALUE}
            tone={change !== null && towardsGoal(change, data) ? 'good' : undefined}
          />
        </KeyValueList>
      </Section>
    </div>
  );
}

/** The trend from the first photo to today: strong up to the photo shown, faint after it. */
function TimelapseChart({
  data,
  series,
  index,
}: {
  data: VerlaufData;
  series: ProgressPhoto[];
  index: number;
}) {
  const id = useId();
  const { trend, today, regions } = data;
  const from: ISODate = series[0]!.date;
  const [width, measure] = useChartWidth(CHART_W);
  const height = chartHeight(width, WEIGHT_H, CHART_MIN_H);
  const axis = dayAxis(from, today, PAD, width, false);
  const line = dailyTrend(trend, from, today);
  const yr = weightRange(line.map((p) => p.kg));
  const bottom = height - PAD.bottom;
  const y = yScale(yr, PAD.top, bottom);
  const shown = series[index]!;
  const done = line.filter((p) => p.date <= shown.date);
  const rest = line.filter((p) => p.date >= shown.date);
  const path = (pts: typeof line) => curvePath(pts.map((p) => [axis.x(p.date), y(p.kg)] as const));
  const yOf = (d: ISODate) => {
    const t = trendOn(trend, d);
    return t !== undefined ? y(t) : null;
  };
  const legend: LegendEntry[] = [
    { key: 'trend', swatch: 'thickLine', color: `var(${TREND_COLOR})`, label: 'Trend' },
    ...(regions.some((r) => r.to >= from && r.from <= today) ? [PHASE_LEGEND] : []),
    { key: 'photo', swatch: 'point', color: 'var(--muted-foreground)', label: 'Foto' },
    { key: 'shown', swatch: 'point', color: 'var(--primary)', label: 'Gezeigt' },
  ];
  const svg = (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height}`}
      height={height}
      className="block w-full select-none"
      data-testid="timelapse-chart"
    >
      <defs>
        <clipPath id={`${id}-plot`}>
          <rect x={PAD.left} y={PAD.top - 6} width={axis.plotW} height={bottom - PAD.top + 12} />
        </clipPath>
      </defs>
      {gridLines(yr, tickStep(yr[1] - yr[0])).map((v) => (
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
      {fitTicks(axisTicks(from, today), axis.x, width).map((t) => (
        <text
          key={t.date}
          x={t.x}
          y={height - 8}
          textAnchor="middle"
          className="text-micro"
          fill="var(--muted-foreground)"
        >
          {t.kind === 'day'
            ? fmtDayDot(t.date)
            : new Intl.DateTimeFormat('de-DE', { month: 'short' }).format(new Date(`${t.date}T12:00:00`))}
        </text>
      ))}
      <g clipPath={`url(#${id}-plot)`}>
        {regions.map((r) => (
          <rect
            key={r.from}
            x={axis.x(r.from) - axis.dayW / 2}
            y={PAD.top}
            width={axis.x(r.to) - axis.x(r.from) + axis.dayW}
            height={bottom - PAD.top}
            fill={`var(${CHART_REGION.color})`}
            fillOpacity={CHART_REGION.alpha}
          />
        ))}
        {rest.length > 1 && (
          <path
            d={path(rest)}
            fill="none"
            stroke={`var(${TREND_COLOR})`}
            strokeOpacity={0.2}
            strokeWidth={2}
          />
        )}
        {done.length > 1 && (
          <path d={path(done)} fill="none" stroke={`var(${TREND_COLOR})`} strokeWidth={2.5} />
        )}
      </g>
      {/* Not clipped: the first photo stands on the axis. */}
      {series.map((p, k) => {
        const py = yOf(p.date);
        return py === null || k === index ? null : (
          <circle
            key={p.id}
            cx={axis.x(p.date)}
            cy={py}
            r={4}
            fill="var(--muted-foreground)"
            opacity={k < index ? 1 : 0.45}
          />
        );
      })}
      {yOf(shown.date) !== null && (
        <circle
          cx={axis.x(shown.date)}
          cy={yOf(shown.date)!}
          r={7}
          fill="var(--primary)"
          stroke="var(--card)"
          strokeWidth={2}
          data-testid="timelapse-current"
        />
      )}
    </svg>
  );
  return (
    <ChartFrame ref={measure}>
      {svg}
      <ChartLegend layout="inline" className="mt-1 px-2" items={legend} />
    </ChartFrame>
  );
}
