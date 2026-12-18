import { ALL_POSES, photoSeries, round, weightOn, type ISODate, type ProgressPhoto } from '@ft/shared';
import { Pause, Play } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { CHART_REGION } from '@/components/Chart';
import { EmptyState, Section } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import type { VerlaufSearch } from '@/app/router';
import { progressMediaPath } from '@/db/progressMedia';
import { fmt0, fmtDayDot, fmtWeekdayDot, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';
import { curvePath, tickStep } from '../forecastChart';
import { ProgressImage } from '../photos/ProgressImage';
import { kg2, signedKg, usePoseFilter } from './parts';
import type { VerlaufData } from './useVerlaufData';
import { towardsGoal } from './VerlaufView';
import {
  axisTicks,
  CHART_W,
  dayAxis,
  gridLines,
  WEIGHT_H,
  weightRange,
  yScale,
  type Pad,
} from './verlaufChart';

/** Milliseconds per photo. */
const SPEEDS = { slow: 1200, normal: 600, fast: 250 } as const;
type Speed = keyof typeof SPEEDS;
const SPEED_LABELS: Record<Speed, string> = { slow: 'langsam', normal: 'normal', fast: 'schnell' };
/** Big images loaded at the same time ahead of playing. */
const PRELOAD_PARALLEL = 4;
const PAD: Pad = { left: 44, right: 14, top: 14, bottom: 28 };

/**
 * Loads the big images of a series in the background, at most four at a time, so the time lapse does not
 * wait for them (the stage shows the thumbnail until then).
 */
function usePreload(series: readonly ProgressPhoto[]) {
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

/**
 * C: the photos of a series one after the other, with the weight running along on the right. Play, pause,
 * scrub, speed and pose; the timer stops at the end and when the view changes (unmount).
 */
export function TimelapseView({ data, search }: { data: VerlaufData; search: VerlaufSearch }) {
  const { pose, poses, setPose } = usePoseFilter(data, search);
  const series = useMemo(() => photoSeries(data.photos, pose ?? ALL_POSES), [data.photos, pose]);
  // The position belongs to the series it was set in: another pose starts at its first photo.
  const [at, setAt] = useState<{ series: ProgressPhoto[]; index: number; prev: number | null }>({
    series,
    index: 0,
    prev: null,
  });
  const index = at.series === series ? Math.min(at.index, series.length - 1) : 0;
  const prev = at.series === series ? at.prev : null;
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>('normal');
  usePreload(series);

  const show = (next: number) =>
    setAt({ series, index: Math.max(0, Math.min(series.length - 1, next)), prev: index });

  // One step per tick; the last photo stays one tick, then playing stops.
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (index >= series.length - 1) setPlaying(false);
      else setAt({ series, index: index + 1, prev: index });
    }, SPEEDS[speed]);
    return () => clearTimeout(timer);
  }, [playing, speed, series, index]);

  if (series.length === 0)
    return (
      <Section>
        <EmptyState title="Keine Fotos mit dieser Pose" />
      </Section>
    );
  const photo = series[index]!;
  const under = prev !== null && prev !== index ? series[prev] : undefined;
  const first = series[0]!;
  const tFirst = weightOn(data.trend, first.date);
  const tShown = weightOn(data.trend, photo.date);
  const change = tFirst !== undefined && tShown !== undefined ? round(tShown - tFirst, 2) : null;
  const togglePlay = () => {
    if (playing) return setPlaying(false);
    // At the end, play starts again from the first photo.
    if (index >= series.length - 1) setAt({ series, index: 0, prev: null });
    setPlaying(true);
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div>
        <div
          className="relative mx-auto aspect-[3/4] w-full max-w-[calc((100dvh-15rem)*0.75)] overflow-hidden rounded-2xl bg-muted"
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
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/55 to-transparent p-3 pt-16 text-white">
            <div>
              <p className="tabular text-sm opacity-90">
                {fmtWeekdayDot(photo.date)} {photo.date.slice(0, 4)}
              </p>
              <p className="tabular text-3xl font-bold">{tShown !== undefined ? kg2(tShown) : NO_VALUE}</p>
            </div>
            <p className="tabular text-sm opacity-90">{change !== null ? signedKg(change) : ''}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Button
            size="icon"
            className="size-11 shrink-0 rounded-full"
            aria-label={playing ? 'Anhalten' : 'Abspielen'}
            onClick={togglePlay}
          >
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </Button>
          <Slider
            aria-label="Foto im Zeitraffer"
            aria-valuetext={fmtWeekdayDot(photo.date)}
            min={0}
            max={Math.max(1, series.length - 1)}
            step={1}
            value={[index]}
            disabled={series.length < 2}
            onValueChange={([v]) => {
              if (v === undefined) return;
              setPlaying(false);
              show(v);
            }}
          />
          <span className="tabular shrink-0 text-sm text-muted-foreground" data-testid="timelapse-count">
            {fmt0(index + 1)} / {fmt0(series.length)}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Select value={speed} onValueChange={(v) => setSpeed(v as Speed)}>
            <SelectTrigger className="w-32" aria-label="Tempo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SPEEDS) as Speed[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {SPEED_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={pose ?? ALL_POSES}
            onValueChange={(v) => {
              setPlaying(false);
              setPose(v === ALL_POSES ? null : v);
            }}
          >
            <SelectTrigger className="w-40" aria-label="Pose">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_POSES}>Alle</SelectItem>
              {poses.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <Section title="Gewicht im Zeitraffer">
        <TimelapseChart data={data} series={series} index={index} />
        <dl className="tabular grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-4 pb-4 text-sm">
          <dt className="text-muted-foreground">Start {fmtDayDot(first.date)}</dt>
          <dd className="text-right font-semibold">{tFirst !== undefined ? kg2(tFirst) : NO_VALUE}</dd>
          <dt className="text-muted-foreground">Gezeigt {fmtDayDot(photo.date)}</dt>
          <dd className="text-right font-semibold">{tShown !== undefined ? kg2(tShown) : NO_VALUE}</dd>
          <dt className="text-muted-foreground">Veränderung</dt>
          <dd
            className={cn(
              'text-right font-semibold',
              change !== null && towardsGoal(change, data) && 'text-good-text',
            )}
          >
            {change !== null ? signedKg(change) : NO_VALUE}
          </dd>
        </dl>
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
  const axis = dayAxis(from, today, PAD);
  const before = weightOn(trend, from);
  const inside = trend.filter((p) => p.date >= from && p.date <= today);
  const line =
    before !== undefined && inside[0]?.date !== from ? [{ date: from, kg: before }, ...inside] : inside;
  const yr = weightRange(line.map((p) => p.kg));
  const bottom = WEIGHT_H - PAD.bottom;
  const y = yScale(yr, PAD.top, bottom);
  const shown = series[index]!;
  const done = line.filter((p) => p.date <= shown.date);
  const rest = line.filter((p) => p.date >= shown.date);
  const path = (pts: typeof line) => curvePath(pts.map((p) => [axis.x(p.date), y(p.kg)] as const));
  const yOf = (d: ISODate) => {
    const t = weightOn(trend, d);
    return t !== undefined ? y(t) : null;
  };
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${CHART_W} ${WEIGHT_H}`}
      className="block h-auto w-full px-2 select-none"
      data-testid="timelapse-chart"
    >
      <defs>
        <clipPath id={`${id}-plot`}>
          <rect x={PAD.left} y={PAD.top - 6} width={axis.plotW} height={bottom - PAD.top + 12} />
        </clipPath>
      </defs>
      {gridLines(yr, tickStep(yr[1] - yr[0])).map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={CHART_W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
          <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" fontSize={12} fill="var(--muted-foreground)">
            {v.toLocaleString('de-DE')}
          </text>
        </g>
      ))}
      {axisTicks(from, today).map((t) => (
        <text
          key={t.date}
          x={axis.x(t.date)}
          y={WEIGHT_H - 8}
          textAnchor="middle"
          fontSize={12}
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
          <path d={path(rest)} fill="none" stroke="var(--foreground)" strokeOpacity={0.2} strokeWidth={2} />
        )}
        {done.length > 1 && <path d={path(done)} fill="none" stroke="var(--foreground)" strokeWidth={2.5} />}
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
      </g>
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
}
