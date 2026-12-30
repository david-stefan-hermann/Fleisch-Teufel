import {
  ALL_POSES,
  comparePhotoOn,
  dailyTrend,
  dateRange,
  diffDays,
  isBlocked,
  isLosing,
  nearestInSeries,
  periodStats,
  posePhotos,
  round,
  trendChange,
  trendOn,
  type ISODate,
  type ProgressPhoto,
} from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { ChartFrame } from '@/components/ChartFrame';
import { ChartLegend } from '@/components/ChartLegend';
import { Field } from '@/components/Field';
import { Section, SectionBody, EmptyState } from '@/components/Page';
import { PhotoBadge } from '@/components/PhotoBadge';
import { Stat, StatGrid } from '@/components/StatGrid';
import { RangeSwitch } from '@/components/RangeSwitch';
import type { VerlaufSearch } from '@/app/router';
import { cn } from '@/lib/utils';
import { TREND_COLOR } from '@/lib/weightChart';
import { fmt0, fmt2, fmtPhotoWhen, NO_VALUE } from '@/lib/format';
import { curvePath } from '../forecastChart';
import { ProgressImage } from '../photos/ProgressImage';
import { kg2, PoseFilterChips, signedKg, useOpenPhoto, usePoseFilter } from './parts';
import { useDailyRows, type VerlaufData } from './useVerlaufData';
import { towardsGoal } from './VerlaufView';
import { CHART_W, chartHeight, dayAxis, gridLines, weightRange, yScale } from './verlaufChart';
import { useChartWidth } from '@/hooks/useChartWidth';
import { PhotoButton } from '@/components/PhotoButton';
import { ChartMark } from '@/components/ChartControls';
import { PhotoCompare } from '@/components/PhotoCompare';

/** Height of the small chart under the comparison, at most and at least (`chartHeight`). */
const STRIP_H = 150;
const STRIP_MIN_H = 130;
const STRIP_PAD = { left: 44, right: 14, top: 30, bottom: 24 };
const COMPARE_MODES = [
  { value: 'side', label: 'Nebeneinander' },
  { value: 'slider', label: 'Schieber' },
] as const;

/**
 * B: two photos of a pose (or of all) side by side or on top of each other with a slider. The small chart
 * below moves A and B from day to day (`comparePhotoOn` says which photo of the day), the thumbnails under a
 * photo choose another one of its day. First and last day are compared until something is chosen.
 */
export function CompareView({ data, search }: { data: VerlaufData; search: VerlaufSearch }) {
  const navigate = useNavigate({ from: '/progress/verlauf' });
  const { pose, poses, setPose } = usePoseFilter(data, search);
  const series = useMemo(() => posePhotos(data.photos, pose ?? ALL_POSES), [data.photos, pose]);
  const a = series.find((p) => p.id === search.a) ?? series[0] ?? null;
  const end = series.at(-1);
  const b =
    series.find((p) => p.id === search.b) ??
    // Photos of one day only: its first and its last.
    (a && end && end.date !== a.date ? comparePhotoOn(series, end.date, a) : end) ??
    null;
  const several = useMemo(() => series.some((p, i) => p.date === series[i - 1]?.date), [series]);
  const [mode, setMode] = useState<'side' | 'slider'>('side');
  const [width, measure] = useChartWidth(CHART_W);
  // Both are kept: the photo that was not touched stays the one shown.
  const choose = (which: 'a' | 'b', photo: ProgressPhoto) =>
    void navigate({
      search: (s) => ({ ...s, a: a?.id, b: b?.id, [which]: photo.id }),
      replace: true,
      resetScroll: false,
    });

  return (
    <Section title="Vergleich">
      <SectionBody>
        <div className="flex flex-wrap items-end gap-4">
          <PoseFilterChips poses={poses} value={pose} onChange={setPose} />
          <Field label="Darstellung" className="w-full sm:w-72">
            {(labelId) => (
              <RangeSwitch
                aria-labelledby={labelId}
                options={COMPARE_MODES}
                value={mode}
                onChange={setMode}
              />
            )}
          </Field>
        </div>
        {!a || !b ? (
          <EmptyState compact title="Noch keine Fotos" />
        ) : (
          <div>
            {mode === 'side' ? (
              <SideBySide data={data} series={series} several={several} a={a} b={b} onChoose={choose} />
            ) : (
              <SliderCompare data={data} series={series} several={several} a={a} b={b} onChoose={choose} />
            )}
          </div>
        )}
      </SectionBody>
      {a && b && (
        <ChartFrame ref={measure}>
          <CompareStrip width={width} data={data} series={series} a={a} b={b} onChoose={choose} />
          <ChartLegend
            layout="inline"
            className="mt-1 px-2"
            items={[
              { key: 'trend', swatch: 'thickLine', color: `var(${TREND_COLOR})`, label: 'Trend' },
              { key: 'photo', swatch: 'point', color: 'var(--muted-foreground)', label: 'Foto' },
            ]}
          />
        </ChartFrame>
      )}
    </Section>
  );
}

/**
 * The images stay on the screen with the strip below them: their height follows the window. On a computer
 * 34rem are left for what stands around them (header, the two filters, captions, strip and legend), with a
 * row of thumbnails (`DayPhotos`) 4.75rem more.
 */
const imageBox = (several: boolean) =>
  cn(
    'mx-auto w-full sm:min-w-48',
    several
      ? 'max-w-[calc((100dvh-31.75rem)*0.75)] lg:max-w-[calc((100dvh-38.75rem)*0.75)]'
      : 'max-w-[calc((100dvh-27rem)*0.75)] lg:max-w-[calc((100dvh-34rem)*0.75)]',
  );

interface PairProps {
  data: VerlaufData;
  series: ProgressPhoto[];
  /** A day of the series has several photos: every day keeps the place of the thumbnails. */
  several: boolean;
  a: ProgressPhoto;
  b: ProgressPhoto;
  onChoose: (which: 'a' | 'b', photo: ProgressPhoto) => void;
}

/**
 * The photos of the day of A or B to choose from. A day with one photo leaves the place empty, so nothing
 * moves from day to day. A row that is too long scrolls, with the chosen one in its middle: the next ones can
 * always be clicked.
 */
function DayPhotos({
  series,
  photo,
  label,
  onChoose,
}: {
  series: ProgressPhoto[];
  photo: ProgressPhoto;
  label: 'A' | 'B';
  onChoose: (photo: ProgressPhoto) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const day = series.filter((p) => p.date === photo.date);
  useLayoutEffect(() => {
    const el = row.current;
    const chosen = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !chosen) return;
    const [r, c] = [el.getBoundingClientRect(), chosen.getBoundingClientRect()];
    el.scrollLeft += c.left + c.width / 2 - (r.left + r.width / 2);
  }, [photo.id]);
  if (day.length < 2) return <div className="mt-2 h-17" />;
  return (
    // Centred while the thumbnails fit; `p-1` keeps the rings whole.
    <div
      ref={row}
      role="group"
      aria-label={`Fotos dieses Tages, ${label}`}
      className="mt-2 flex h-17 gap-2 overflow-x-auto overscroll-x-contain p-1 [&>:first-child]:ms-auto [&>:last-child]:me-auto"
    >
      {day.map((p) => (
        <PhotoButton
          key={p.id}
          aria-label={`Foto ${fmtPhotoWhen(p)}${p.pose ? `, ${p.pose}` : ''}`}
          state="pressed"
          selected={p.id === photo.id}
          onClick={() => onChoose(p)}
          className="shrink-0"
        >
          <ProgressImage photo={p} size="thumb" alt="" className="h-15 w-11" />
        </PhotoButton>
      ))}
    </div>
  );
}

/** Under a photo: its letter and time, then the trend of its day as a figure. */
function Caption({ data, photo, label }: { data: VerlaufData; photo: ProgressPhoto; label: 'A' | 'B' }) {
  const t = trendOn(data.trend, photo.date);
  const weighed = data.weights.find((w) => w.date === photo.date)?.kg;
  return (
    <div className="mt-2 grid gap-1">
      <p className="tabular text-sm">
        <span className="font-semibold">{label}</span> · {fmtPhotoWhen(photo)}
      </p>
      <StatGrid columns={1}>
        <Stat
          align="start"
          label={`Trend${weighed !== undefined ? `, gewogen ${kg2(weighed)}` : ''}`}
          value={t !== undefined ? fmt2(t) : NO_VALUE}
          unit={t !== undefined ? 'kg' : undefined}
        />
      </StatGrid>
    </div>
  );
}

function SideBySide({ data, series, several, a, b, onChoose }: PairProps) {
  const openPhoto = useOpenPhoto();
  const side = (which: 'a' | 'b', photo: ProgressPhoto) => {
    const label = which === 'a' ? 'A' : 'B';
    return (
      <div className="min-w-0">
        <div className={imageBox(several)}>
          <PhotoButton
            aria-label={`Großansicht: Foto ${label}`}
            zoom
            onClick={() => openPhoto(photo)}
            className="w-full rounded-lg"
          >
            <ProgressImage
              photo={photo}
              size="full"
              alt={`Foto ${label}, ${fmtPhotoWhen(photo)}`}
              className="aspect-[3/4] w-full rounded-lg"
            />
          </PhotoButton>
          <Caption data={data} photo={photo} label={label} />
        </div>
        {several && (
          <DayPhotos series={series} photo={photo} label={label} onChoose={(p) => onChoose(which, p)} />
        )}
      </div>
    );
  };
  return (
    // On a narrow window the two photos stand side by side and the change under them.
    <div className="grid grid-cols-2 items-center gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      {side('a', a)}
      <Between data={data} a={a} b={b} />
      {side('b', b)}
    </div>
  );
}

/** Between the photos: the change of the trend, the days, the average kcal and the rate per week. */
function Between({ data, a, b }: { data: VerlaufData; a: ProgressPhoto; b: ProgressPhoto }) {
  const [first, last] = a.date <= b.date ? [a, b] : [b, a];
  const rows = useDailyRows(first.date, last.date > data.today ? data.today : last.date);
  const ta = trendOn(data.trend, a.date);
  const tb = trendOn(data.trend, b.date);
  const change = ta !== undefined && tb !== undefined ? round(tb - ta, 2) : null;
  const days = diffDays(a.date, b.date);
  const stats = rows?.length
    ? periodStats(rows, {
        creditExercise: data.settings.addExerciseCalories ?? true,
        creditSteps: data.settings.addStepsCalories !== false,
        losing: isLosing(data.settings),
        today: data.today,
      })
    : null;
  // The same rate as "Pro Woche" elsewhere: from the trend, without the water of a creatine phase in between.
  const phases = data.settings.waterPhases ?? [];
  const perWeek =
    trendChange({ weights: data.weights, from: first.date, to: last.date, phases })?.weeklyKg ?? null;
  const phaseBetween = dateRange(first.date, last.date).some((d) => isBlocked(phases, d));
  return (
    <div
      className="tabular order-last col-span-2 text-center sm:order-none sm:col-span-1 sm:w-36 sm:shrink-0"
      data-testid="compare-between"
    >
      <StatGrid columns={1}>
        <Stat
          size="lg"
          label="Veränderung"
          value={change !== null ? `${change > 0 ? '+' : ''}${fmt2(change)}` : NO_VALUE}
          unit={change !== null ? 'kg' : undefined}
          tone={change !== null && towardsGoal(change, data) ? 'good' : undefined}
          sub={`in ${fmt0(Math.abs(days))} ${Math.abs(days) === 1 ? 'Tag' : 'Tagen'}`}
        />
      </StatGrid>
      {stats && stats.loggedDays > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">Ø {fmt0(stats.avg.kcal)} kcal am Tag</p>
      )}
      {perWeek !== null && (
        <p className="text-xs text-muted-foreground">
          {signedKg(perWeek)} pro Woche
          {phaseBetween && <span className="block">ohne Kreatin-Phase</span>}
        </p>
      )}
    </div>
  );
}

function SliderCompare({ data, series, several, a, b, onChoose }: PairProps) {
  const [at, setAt] = useState(50);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4">
      {/* The captions may be wider than the photo above them, so that their lines do not break. */}
      <div className="w-full max-w-sm">
        <div className={imageBox(several)}>
          <PhotoCompare
            at={at}
            onChange={setAt}
            first={
              <ProgressImage
                photo={a}
                size="full"
                alt={`Foto A, ${fmtPhotoWhen(a)}`}
                className="absolute inset-0"
              />
            }
            second={
              <ProgressImage photo={b} size="full" alt={`Foto B, ${fmtPhotoWhen(b)}`} className="size-full" />
            }
          >
            <PhotoBadge className="absolute top-2 left-2">A</PhotoBadge>
            <PhotoBadge className="absolute top-2 right-2">B</PhotoBadge>
          </PhotoCompare>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="min-w-0">
            <Caption data={data} photo={a} label="A" />
            {several && <DayPhotos series={series} photo={a} label="A" onChoose={(p) => onChoose('a', p)} />}
          </div>
          <div className="min-w-0">
            <Caption data={data} photo={b} label="B" />
            {several && <DayPhotos series={series} photo={b} label="B" onChoose={(p) => onChoose('b', p)} />}
          </div>
        </div>
      </div>
      <Between data={data} a={a} b={b} />
    </div>
  );
}

/**
 * The trend over the whole history, the days with photos as points, A and B as marks that are dragged (they
 * snap to the nearest of these days) or moved from day to day with the arrow keys; the area between them shaded.
 */
function CompareStrip({
  data,
  series,
  a,
  b,
  onChoose,
  width,
}: {
  width: number;
  data: VerlaufData;
  series: ProgressPhoto[];
  a: ProgressPhoto;
  b: ProgressPhoto;
  onChoose: (which: 'a' | 'b', photo: ProgressPhoto) => void;
}) {
  const id = useId();
  const { trend, today } = data;
  const first = [trend[0]?.date, series[0]?.date].filter((d): d is ISODate => !!d).sort()[0] ?? today;
  const axis = dayAxis(first, today, STRIP_PAD, width, false);
  const height = chartHeight(width, STRIP_H, STRIP_MIN_H);
  const line = dailyTrend(trend, first, today);
  const yr = weightRange(line.map((p) => p.kg));
  const bottom = height - STRIP_PAD.bottom;
  const y = yScale(yr, STRIP_PAD.top, bottom);
  const yOf = (d: ISODate) => {
    const t = trendOn(trend, d);
    return t !== undefined ? y(t) : bottom;
  };
  const dragging = useRef<'a' | 'b' | null>(null);
  const days = [...new Set(series.map((p) => p.date))];
  /** Moves a mark to a day; on its own day the chosen photo stays. */
  const goTo = (which: 'a' | 'b', date: ISODate | undefined) => {
    const [current, other] = which === 'a' ? [a, b] : [b, a];
    if (!date || date === current.date) return;
    const p = comparePhotoOn(series, date, other);
    if (p) onChoose(which, p);
  };
  const svgX = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - r.left) / (r.width || 1)) * width;
  };
  const snap = (which: 'a' | 'b', x: number) => goTo(which, nearestInSeries(series, axis.dayAt(x))?.date);
  const step = (which: 'a' | 'b', by: number) =>
    goTo(which, days[days.indexOf((which === 'a' ? a : b).date) + by]);
  const [x0, x1] = [axis.x(a.date), axis.x(b.date)].sort((m, n) => m - n) as [number, number];
  const mark = (which: 'a' | 'b', photo: ProgressPhoto) => {
    const x = axis.x(photo.date);
    return (
      <ChartMark
        key={which}
        label={`Foto ${which.toUpperCase()}`}
        min={0}
        max={days.length - 1}
        now={days.indexOf(photo.date)}
        valueText={fmtPhotoWhen(photo)}
        className="[&:focus-visible>circle]:stroke-focus-ring [&:focus-visible>circle]:stroke-4"
        data-testid={`compare-mark-${which}`}
        onKeyDown={(e) => {
          const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
          if (!by) return;
          e.preventDefault();
          step(which, by);
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          dragging.current = which;
          (e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(e.pointerId);
        }}
      >
        {/* The area to grab: 44 across along the whole mark, invisible (a circle around the knob would
            reach above the strip). */}
        <rect x={x - 22} y={0} width={44} height={bottom} fill="transparent" />
        <line x1={x} x2={x} y1={14} y2={bottom} stroke="var(--primary)" strokeWidth={2} />
        <circle cx={x} cy={13} r={11} fill="var(--primary)" stroke="var(--card)" strokeWidth={1.5} />
        <text
          x={x}
          y={17.5}
          textAnchor="middle"
          className="text-xs"
          fontWeight={700}
          fill="var(--primary-foreground)"
        >
          {which.toUpperCase()}
        </text>
      </ChartMark>
    );
  };
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      height={height}
      className="block w-full touch-none select-none"
      data-testid="compare-strip"
      onPointerDown={(e) => {
        // A press beside the marks takes the nearer one.
        const x = svgX(e);
        const which = Math.abs(x - axis.x(a.date)) <= Math.abs(x - axis.x(b.date)) ? 'a' : 'b';
        dragging.current = which;
        e.currentTarget.setPointerCapture(e.pointerId);
        snap(which, x);
      }}
      onPointerMove={(e) => dragging.current && snap(dragging.current, svgX(e))}
      onPointerUp={() => (dragging.current = null)}
      onPointerCancel={() => (dragging.current = null)}
    >
      <defs>
        <clipPath id={`${id}-plot`}>
          <rect
            x={STRIP_PAD.left}
            y={STRIP_PAD.top - 6}
            width={axis.plotW}
            height={bottom - STRIP_PAD.top + 12}
          />
        </clipPath>
      </defs>
      <rect
        x={x0}
        y={STRIP_PAD.top - 6}
        width={x1 - x0}
        height={bottom - STRIP_PAD.top + 6}
        fill="var(--primary)"
        fillOpacity={0.07}
      />
      {gridLines(yr, Math.max(1, Math.round((yr[1] - yr[0]) / 3))).map((v) => (
        <g key={v}>
          <line x1={STRIP_PAD.left} x2={width - STRIP_PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
          <text
            x={STRIP_PAD.left - 8}
            y={y(v) + 4}
            textAnchor="end"
            className="text-micro"
            fill="var(--muted-foreground)"
          >
            {v.toLocaleString('de-DE')}
          </text>
        </g>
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
      {mark('a', a)}
      {mark('b', b)}
    </svg>
  );
}
