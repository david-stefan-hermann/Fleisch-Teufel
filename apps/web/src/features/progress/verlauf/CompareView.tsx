import {
  ALL_POSES,
  diffDays,
  nearestInSeries,
  periodStats,
  photoSeries,
  round,
  weightOn,
  type ISODate,
  type ProgressPhoto,
} from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Section, EmptyState } from '@/components/Page';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { VerlaufSearch } from '@/app/router';
import { fmt0, fmtPhotoWhen, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';
import { curvePath } from '../forecastChart';
import { ProgressImage } from '../photos/ProgressImage';
import { kg2, PoseFilterChips, signedKg, useOpenPhoto, usePoseFilter } from './parts';
import { useDailyRows, type VerlaufData } from './useVerlaufData';
import { towardsGoal } from './VerlaufView';
import { CHART_W, dayAxis, gridLines, weightRange, yScale } from './verlaufChart';

/** Height of the small chart under the comparison. */
const STRIP_H = 150;
const STRIP_PAD = { left: 44, right: 14, top: 30, bottom: 24 };
/** Arrow keys move the slider by this share of the width. */
const SLIDER_STEP = 5;

/**
 * B: two photos of a series (a pose, or the first photo of each day) side by side or on top of each other
 * with a slider. First and last photo are chosen until A or B is moved on the small chart below.
 */
export function CompareView({ data, search }: { data: VerlaufData; search: VerlaufSearch }) {
  const navigate = useNavigate({ from: '/progress/verlauf' });
  const { pose, poses, setPose } = usePoseFilter(data, search);
  const series = useMemo(() => photoSeries(data.photos, pose ?? ALL_POSES), [data.photos, pose]);
  const a = series.find((p) => p.id === search.a) ?? series[0] ?? null;
  const b = series.find((p) => p.id === search.b) ?? series.at(-1) ?? null;
  const [mode, setMode] = useState<'side' | 'slider'>('side');
  const choose = (which: 'a' | 'b', photo: ProgressPhoto) =>
    void navigate({
      search: (s) => ({ ...s, [which]: photo.id }),
      replace: true,
      resetScroll: false,
    });

  return (
    <Section>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3">
        <h2 className="text-base font-semibold">Vergleich</h2>
        <div className="flex flex-wrap items-center gap-3">
          <PoseFilterChips poses={poses} value={pose} onChange={setPose} />
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={mode}
            onValueChange={(v) => v && setMode(v as 'side' | 'slider')}
            aria-label="Darstellung"
          >
            <ToggleGroupItem value="side" className="px-3">
              Nebeneinander
            </ToggleGroupItem>
            <ToggleGroupItem value="slider" className="px-3">
              Schieber
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>
      {!a || !b ? (
        <EmptyState title="Keine Fotos mit dieser Pose" />
      ) : (
        <div className="p-4">
          {mode === 'side' ? (
            <SideBySide data={data} a={a} b={b} />
          ) : (
            <SliderCompare data={data} a={a} b={b} />
          )}
          <CompareStrip data={data} series={series} a={a} b={b} onChoose={choose} />
        </div>
      )}
    </Section>
  );
}

/** The images stay on the screen with the strip below them: their height follows the window. */
const imageBox = 'mx-auto w-full max-w-[calc((100dvh-21rem)*0.75)] min-w-48';

function Caption({
  data,
  photo,
  label,
  compact = false,
}: {
  data: VerlaufData;
  photo: ProgressPhoto;
  label: 'A' | 'B';
  /** Under the slider, two captions share the width of one image: stacked lines. */
  compact?: boolean;
}) {
  const t = weightOn(data.trend, photo.date);
  const weighed = data.weights.find((w) => w.date === photo.date)?.kg;
  const trendText = `Trend${weighed !== undefined ? `, gewogen ${kg2(weighed)}` : ''}`;
  if (compact)
    return (
      <div className={cn('tabular mt-2 text-sm', label === 'B' && 'text-right')}>
        <p>
          <span className="font-semibold">{label}</span> · {fmtPhotoWhen(photo)}
        </p>
        <p className="text-base font-bold">{t !== undefined ? kg2(t) : NO_VALUE}</p>
        <p className="text-xs text-muted-foreground">{trendText}</p>
      </div>
    );
  return (
    <div className="tabular mt-2 flex items-start justify-between gap-2 text-sm">
      <span>
        <span className="font-semibold">{label}</span> · {fmtPhotoWhen(photo)}
      </span>
      <span className="text-right">
        <span className="block text-base font-bold">{t !== undefined ? kg2(t) : NO_VALUE}</span>
        <span className="block text-xs text-muted-foreground">{trendText}</span>
      </span>
    </div>
  );
}

function SideBySide({ data, a, b }: { data: VerlaufData; a: ProgressPhoto; b: ProgressPhoto }) {
  const openPhoto = useOpenPhoto();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
      <div className={imageBox}>
        <button
          type="button"
          aria-label={`Großansicht: Foto A`}
          onClick={() => openPhoto(a)}
          className="block w-full cursor-zoom-in rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <ProgressImage
            photo={a}
            size="full"
            alt={`Foto A, ${fmtPhotoWhen(a)}`}
            className="aspect-[3/4] w-full rounded-xl"
          />
        </button>
        <Caption data={data} photo={a} label="A" />
      </div>
      <Between data={data} a={a} b={b} />
      <div className={imageBox}>
        <button
          type="button"
          aria-label={`Großansicht: Foto B`}
          onClick={() => openPhoto(b)}
          className="block w-full cursor-zoom-in rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <ProgressImage
            photo={b}
            size="full"
            alt={`Foto B, ${fmtPhotoWhen(b)}`}
            className="aspect-[3/4] w-full rounded-xl"
          />
        </button>
        <Caption data={data} photo={b} label="B" />
      </div>
    </div>
  );
}

/** Between the photos: the change of the trend, the days, the average kcal and the rate per week. */
function Between({ data, a, b }: { data: VerlaufData; a: ProgressPhoto; b: ProgressPhoto }) {
  const [first, last] = a.date <= b.date ? [a, b] : [b, a];
  const rows = useDailyRows(first.date, last.date > data.today ? data.today : last.date);
  const ta = weightOn(data.trend, a.date);
  const tb = weightOn(data.trend, b.date);
  const change = ta !== undefined && tb !== undefined ? round(tb - ta, 2) : null;
  const days = diffDays(a.date, b.date);
  const stats = rows?.length
    ? periodStats(rows, {
        creditExercise: data.settings.addExerciseCalories ?? true,
        creditSteps: data.settings.addStepsCalories !== false,
        today: data.today,
      })
    : null;
  const perWeek = change !== null && days !== 0 ? round((change / days) * 7, 2) : null;
  return (
    <div className="tabular w-36 shrink-0 text-center" data-testid="compare-between">
      <p
        className={cn('text-3xl font-bold', change !== null && towardsGoal(change, data) && 'text-good-text')}
      >
        {change !== null ? signedKg(change) : NO_VALUE}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        in {fmt0(Math.abs(days))} {Math.abs(days) === 1 ? 'Tag' : 'Tagen'}
      </p>
      {stats && stats.loggedDays > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">Ø {fmt0(stats.avg.kcal)} kcal am Tag</p>
      )}
      {perWeek !== null && <p className="text-xs text-muted-foreground">{signedKg(perWeek)} / Woche</p>}
    </div>
  );
}

function SliderCompare({ data, a, b }: { data: VerlaufData; a: ProgressPhoto; b: ProgressPhoto }) {
  const [at, setAt] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const follow = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setAt(Math.max(0, Math.min(100, ((e.clientX - r.left) / (r.width || 1)) * 100)));
  };
  const onKey = (e: KeyboardEvent) => {
    const next =
      e.key === 'ArrowLeft'
        ? at - SLIDER_STEP
        : e.key === 'ArrowRight'
          ? at + SLIDER_STEP
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? 100
              : null;
    if (next === null) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(100, next)));
  };
  return (
    <div className="flex items-center justify-center gap-10">
      <div className={cn(imageBox, 'mx-0')}>
        <div
          ref={box}
          className="relative aspect-[3/4] w-full cursor-ew-resize touch-none overflow-hidden rounded-xl select-none"
          data-testid="compare-slider"
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            follow(e);
          }}
          onPointerMove={(e) => dragging.current && follow(e)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        >
          <ProgressImage
            photo={a}
            size="full"
            alt={`Foto A, ${fmtPhotoWhen(a)}`}
            className="absolute inset-0"
          />
          <div
            className="absolute inset-0"
            style={{ clipPath: `inset(0 0 0 ${at}%)` }}
            data-testid="compare-top"
          >
            <ProgressImage photo={b} size="full" alt={`Foto B, ${fmtPhotoWhen(b)}`} className="size-full" />
          </div>
          <span className="absolute top-2 left-2 rounded-full bg-black/55 px-2 py-0.5 text-xs font-semibold text-white">
            A
          </span>
          <span className="absolute top-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-xs font-semibold text-white">
            B
          </span>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Schieber"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(at)}
            aria-valuetext={`${Math.round(at)} %`}
            onKeyDown={onKey}
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.25)] focus-visible:outline-none [&:focus-visible>span]:ring-[3px] [&:focus-visible>span]:ring-ring/60"
            style={{ left: `${at}%` }}
          >
            <span className="absolute top-1/2 left-1/2 grid size-9 -translate-1/2 place-items-center rounded-full bg-white text-sm font-bold text-black shadow">
              ⇔
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Caption data={data} photo={a} label="A" compact />
          <Caption data={data} photo={b} label="B" compact />
        </div>
      </div>
      <Between data={data} a={a} b={b} />
    </div>
  );
}

/**
 * The trend over the whole history, the photos of the series as points, A and B as marks that are dragged
 * (they snap to the nearest photo of the series) or moved with the arrow keys; the area between them shaded.
 */
function CompareStrip({
  data,
  series,
  a,
  b,
  onChoose,
}: {
  data: VerlaufData;
  series: ProgressPhoto[];
  a: ProgressPhoto;
  b: ProgressPhoto;
  onChoose: (which: 'a' | 'b', photo: ProgressPhoto) => void;
}) {
  const id = useId();
  const { trend, today } = data;
  const first = [trend[0]?.date, series[0]?.date].filter((d): d is ISODate => !!d).sort()[0] ?? today;
  const axis = dayAxis(first, today, STRIP_PAD);
  const line = trend.filter((p) => p.date >= first && p.date <= today);
  const yr = weightRange(line.map((p) => p.kg));
  const bottom = STRIP_H - STRIP_PAD.bottom;
  const y = yScale(yr, STRIP_PAD.top, bottom);
  const yOf = (d: ISODate) => {
    const t = weightOn(trend, d);
    return t !== undefined ? y(t) : bottom;
  };
  const dragging = useRef<'a' | 'b' | null>(null);
  const svgX = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - r.left) / (r.width || 1)) * CHART_W;
  };
  const snap = (which: 'a' | 'b', x: number) => {
    const p = nearestInSeries(series, axis.dayAt(x));
    if (p && p.id !== (which === 'a' ? a.id : b.id)) onChoose(which, p);
  };
  const step = (which: 'a' | 'b', by: number) => {
    const current = which === 'a' ? a : b;
    const k = series.findIndex((p) => p.id === current.id);
    const next = series[Math.max(0, Math.min(series.length - 1, k + by))];
    if (next && next.id !== current.id) onChoose(which, next);
  };
  const [x0, x1] = [axis.x(a.date), axis.x(b.date)].sort((m, n) => m - n) as [number, number];
  const mark = (which: 'a' | 'b', photo: ProgressPhoto) => {
    const x = axis.x(photo.date);
    return (
      <g
        key={which}
        role="slider"
        tabIndex={0}
        aria-label={`Foto ${which.toUpperCase()}`}
        aria-valuemin={0}
        aria-valuemax={series.length - 1}
        aria-valuenow={series.findIndex((p) => p.id === photo.id)}
        aria-valuetext={fmtPhotoWhen(photo)}
        className="cursor-ew-resize outline-none [&:focus-visible>circle]:stroke-ring [&:focus-visible>circle]:stroke-[4]"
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
        <line x1={x} x2={x} y1={14} y2={bottom} stroke="var(--primary)" strokeWidth={2} />
        <circle cx={x} cy={13} r={11} fill="var(--primary)" stroke="var(--card)" strokeWidth={1.5} />
        <text
          x={x}
          y={17.5}
          textAnchor="middle"
          fontSize={12}
          fontWeight={700}
          fill="var(--primary-foreground)"
        >
          {which.toUpperCase()}
        </text>
      </g>
    );
  };
  return (
    <svg
      viewBox={`0 0 ${CHART_W} ${STRIP_H}`}
      className="mt-4 block h-auto w-full touch-none select-none"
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
          <line
            x1={STRIP_PAD.left}
            x2={CHART_W - STRIP_PAD.right}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--border)"
          />
          <text
            x={STRIP_PAD.left - 8}
            y={y(v) + 4}
            textAnchor="end"
            fontSize={11}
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
            stroke="var(--foreground)"
            strokeWidth={2}
          />
        )}
        {series.map((p) => (
          <circle key={p.id} cx={axis.x(p.date)} cy={yOf(p.date)} r={3.5} fill="var(--muted-foreground)" />
        ))}
      </g>
      {mark('a', a)}
      {mark('b', b)}
    </svg>
  );
}
