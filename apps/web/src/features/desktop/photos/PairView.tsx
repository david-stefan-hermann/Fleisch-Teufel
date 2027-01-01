import { comparePhotoOn, nearestInSeries, trendOn, type ISODate, type ProgressPhoto } from '@ft/shared';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { useArrowKeys } from '@/components/desktop/arrowKeys';
import { PhotoArrows } from '@/components/desktop/PhotoArrows';
import { PhotoPanes } from '@/components/desktop/PhotoPanes';
import { SizeSlider } from '@/components/desktop/SizeSlider';
import { TrendStrip } from '@/components/desktop/TrendStrip';
import { PhotoBadge } from '@/components/PhotoBadge';
import { PhotoButton } from '@/components/PhotoButton';
import { PhotoCompare } from '@/components/PhotoCompare';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Stat, StatGrid } from '@/components/StatGrid';
import { ProgressImage } from '@/features/progress/photos/ProgressImage';
import { useCompareFigures } from '@/features/progress/verlauf/CompareView';
import { kg2, signedKg } from '@/features/progress/verlauf/parts';
import { towardsGoal } from '@/features/progress/verlauf/VerlaufView';
import { fmt0, fmt2, fmtPhotoWhen, NO_VALUE } from '@/lib/format';
import { useStored } from '@/lib/deskStore';
import { cn } from '@/lib/utils';
import { Outside, type PhotoData } from './parts';
import { ratioOf, stepInDay, widest } from './series';
import { photoPair, refOf, type PhotoRef } from './state';

const MODES = [
  { value: 'side', label: 'Nebeneinander' },
  { value: 'slider', label: 'Schieber' },
] as const;
type Which = 'a' | 'b';

/**
 * Two days side by side or on top of each other. All photos are equally high, the two places are fixed and fit the
 * widest picture, so nothing moves when the photos of a day are stepped through (arrows, arrow keys).
 */
export function PairView({
  data,
  list,
  from,
  to,
  onOpen,
  lead,
}: {
  data: PhotoData;
  /** The photos to choose from, old to new, at least one. */
  list: readonly ProgressPhoto[];
  from: ISODate;
  to: ISODate;
  onOpen: (p: ProgressPhoto) => void;
  /** The switches that stand before those of this view. */
  lead: ReactNode;
}) {
  const [mode, setMode] = useStored<'side' | 'slider'>('photos.mode', 'side');
  const [scale, setScale] = useStored('photos.scale', 100);
  const chosen = photoPair.use();
  const first = list[0]!;
  const last = list.at(-1)!;
  // A photo outside the days of the list makes room for the first and the last one.
  const held = (ref: PhotoRef | null) =>
    ref && ref.date >= first.date && ref.date <= last.date
      ? (list.find((p) => p.id === ref.id) ?? nearestInSeries([...list], ref.date))
      : null;
  const a = held(chosen.a) ?? first;
  const b = held(chosen.b) ?? (a.date !== last.date ? comparePhotoOn([...list], last.date, a)! : last);
  const choose = (which: Which, photo: ProgressPhoto) =>
    photoPair.set({ a: refOf(a), b: refOf(b), keep: chosen.keep, [which]: refOf(photo) }, 'step');

  /** Who has the arrow keys: the photo the mouse was on last. */
  const [active, setActive] = useState<Which>('b');
  const over = useRef(false);
  const [at, setAt] = useState(50);
  const step = (which: Which, by: 1 | -1) => {
    const now = which === 'a' ? a : b;
    const next = stepInDay(list, now, by);
    setActive(which);
    if (next.id !== now.id) choose(which, next);
  };
  useArrowKeys(over, (by) => step(active, by));

  const sides = (['a', 'b'] as const).map((which) => {
    const photo = which === 'a' ? a : b;
    const day = list.filter((p) => p.date === photo.date);
    return {
      which,
      letter: which.toUpperCase(),
      photo,
      count: day.length,
      index: day.findIndex((p) => p.id === photo.id),
      wide: widest(day),
    };
  });
  const wide = Math.max(sides[0]!.wide, sides[1]!.wide);
  const height = (box: { width: number; height: number }) =>
    Math.floor((Math.min(box.height, box.width / wide) * scale) / 100);
  const image = (i: 0 | 1) => (
    <ProgressImage
      photo={sides[i]!.photo}
      size="full"
      fit="contain"
      note
      alt={`Foto ${sides[i]!.letter}, ${fmtPhotoWhen(sides[i]!.photo)}`}
      className="absolute inset-0"
    />
  );
  const arrows = (x: (typeof sides)[number], place?: 'left' | 'right') => (
    <PhotoArrows
      index={x.index}
      count={x.count}
      what={`Foto ${x.letter}`}
      place={place}
      onStep={(by) => step(x.which, by)}
    />
  );
  const hover = (which: Which) => ({
    onPointerEnter: () => {
      over.current = true;
      setActive(which);
    },
    onPointerLeave: () => {
      over.current = false;
    },
    onFocus: () => setActive(which),
  });
  const days = [...new Set(list.map((p) => p.date))];
  const goTo = (which: Which, date: ISODate | undefined) => {
    const [current, other] = which === 'a' ? [a, b] : [b, a];
    if (!date || date === current.date) return;
    const photo = comparePhotoOn([...list], date, other);
    setActive(which);
    if (photo) choose(which, photo);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        {lead}
        <RangeSwitch label="Darstellung" options={MODES} value={mode} onChange={setMode} className="w-58" />
        <div className="ml-auto">
          <SizeSlider value={scale} min={40} max={300} fit={100} text={`${scale} %`} onChange={setScale} />
        </div>
      </div>
      <PhotoPanes
        scale={scale}
        panes={
          mode === 'side'
            ? sides.map((x) => ({
                key: x.which,
                props: hover(x.which),
                photo: (box) => {
                  const h = height(box);
                  return (
                    <PhotoButton
                      aria-label={`Großansicht: Foto ${x.letter}`}
                      zoom
                      onClick={() => onOpen(x.photo)}
                      className="rounded-none"
                      style={{ height: h, width: h * ratioOf(x.photo) }}
                    >
                      <ProgressImage
                        photo={x.photo}
                        size="full"
                        note
                        alt={`Foto ${x.letter}, ${fmtPhotoWhen(x.photo)}`}
                        className="size-full"
                      />
                    </PhotoButton>
                  );
                },
                overlay: (
                  <>
                    <Letter on={active === x.which} className="top-3 left-3">
                      {x.letter}
                    </Letter>
                    {arrows(x)}
                  </>
                ),
              }))
            : [
                {
                  key: 'ab',
                  props: {
                    onPointerEnter: () => {
                      over.current = true;
                    },
                    onPointerLeave: () => {
                      over.current = false;
                    },
                  },
                  photo: (box) => {
                    const h = height(box);
                    return (
                      <div
                        className="*:aspect-auto *:h-full *:rounded-none"
                        style={{ height: h, width: h * wide }}
                        // The divider is dragged, not the pane.
                        data-no-pan=""
                      >
                        <PhotoCompare at={at} onChange={setAt} first={image(0)} second={image(1)} />
                      </div>
                    );
                  },
                  overlay: sides.map((x) => (
                    <Fragment key={x.which}>
                      <Letter
                        on={active === x.which}
                        className={cn('top-3', x.which === 'a' ? 'left-3' : 'right-3')}
                      >
                        {x.letter}
                      </Letter>
                      {arrows(x, x.which === 'a' ? 'left' : 'right')}
                    </Fragment>
                  )),
                },
              ]
        }
      />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 pt-2">
        <Caption data={data} photo={a} letter="A" from={from} to={to} />
        <Change data={data} a={a} b={b} />
        <Caption data={data} photo={b} letter="B" from={from} to={to} end />
      </div>
      <TrendStrip
        testId="compare"
        trend={data.trend}
        days={days}
        from={first.date < from ? first.date : from}
        to={last.date > to ? last.date : to}
        maxHeight={176}
        minHeight={150}
        marks={sides.map((x) => ({
          key: x.which,
          label: `Foto ${x.letter}`,
          letter: x.letter,
          date: x.photo.date,
          valueText: fmtPhotoWhen(x.photo),
        }))}
        onPoint={(which, date) => goTo(which, nearestInSeries([...list], date)?.date)}
        onStep={(which, by) => goTo(which, days[days.indexOf((which === 'a' ? a : b).date) + by])}
      />
    </>
  );
}

/** A or B on the photo; red is the side that has the arrow keys. */
function Letter({ on, className, children }: { on: boolean; className: string; children: string }) {
  return (
    <PhotoBadge
      className={cn(
        'pointer-events-none absolute size-8 justify-center px-0',
        on && 'bg-primary text-primary-foreground',
        className,
      )}
    >
      {children}
    </PhotoBadge>
  );
}

function Caption({
  data,
  photo,
  letter,
  from,
  to,
  end,
}: {
  data: PhotoData;
  photo: ProgressPhoto;
  letter: string;
  from: ISODate;
  to: ISODate;
  end?: boolean;
}) {
  const trend = trendOn(data.trend, photo.date);
  const weighed = data.weights.find((w) => w.date === photo.date)?.kg;
  return (
    <div className={cn('tabular min-w-0', end && 'text-right')}>
      <p className="truncate text-sm">
        <span className="font-semibold">{letter}</span> · {fmtPhotoWhen(photo)}
        {photo.pose && ` · ${photo.pose}`}
        <Outside date={photo.date} from={from} to={to} />
      </p>
      <StatGrid columns={1}>
        <Stat
          align="start"
          className={end ? 'text-right' : undefined}
          label={`Trend${weighed !== undefined ? `, gewogen ${kg2(weighed)}` : ''}`}
          value={trend === undefined ? NO_VALUE : fmt2(trend)}
          unit={trend === undefined ? undefined : 'kg'}
        />
      </StatGrid>
    </div>
  );
}

/** Between the photos: the change of the trend and what belongs to it, always three lines high. */
function Change({ data, a, b }: { data: PhotoData; a: ProgressPhoto; b: ProgressPhoto }) {
  const { change, days, kcal, perWeek, phaseBetween } = useCompareFigures(data, a, b);
  const n = Math.abs(days);
  return (
    <div className="tabular w-64 text-center" data-testid="compare-between">
      <StatGrid columns={1}>
        <Stat
          label="Veränderung"
          value={change === null ? NO_VALUE : `${change > 0 ? '+' : ''}${fmt2(change)}`}
          unit={change === null ? undefined : 'kg'}
          tone={change !== null && towardsGoal(change, data) ? 'good' : undefined}
          sub={`in ${fmt0(n)} ${n === 1 ? 'Tag' : 'Tagen'}`}
        />
      </StatGrid>
      <p className="truncate text-xs text-muted-foreground">
        {kcal === null ? '\u00a0' : `Ø ${fmt0(kcal)} kcal am Tag`}
      </p>
      <p className="truncate text-xs text-muted-foreground">
        {perWeek === null
          ? '\u00a0'
          : `${signedKg(perWeek)} pro Woche${phaseBetween ? ', ohne Kreatin-Phase' : ''}`}
      </p>
    </div>
  );
}
