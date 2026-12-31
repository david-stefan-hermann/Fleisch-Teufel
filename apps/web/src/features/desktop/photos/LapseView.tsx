import { photoSeries, ALL_POSES, round, trendOn, type ISODate, type ProgressPhoto } from '@ft/shared';
import { useMemo, useRef, type ReactNode } from 'react';
import { useArrowKeys } from '@/components/desktop/arrowKeys';
import { PhotoPanes } from '@/components/desktop/PhotoPanes';
import { SizeSlider } from '@/components/desktop/SizeSlider';
import { TrendStrip } from '@/components/desktop/TrendStrip';
import { IconPause, IconPlay } from '@/components/icons';
import { PhotoButton } from '@/components/PhotoButton';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Button } from '@/components/ui/button';
import { ProgressImage } from '@/features/progress/photos/ProgressImage';
import { SPEED_OPTIONS, useLapse, usePreload, type Speed } from '@/features/progress/verlauf/TimelapseView';
import { towardsGoal } from '@/features/progress/verlauf/VerlaufView';
import { fmt0, fmt2, fmtDate, fmtDayDot, fmtWeekdayDot, NO_VALUE } from '@/lib/format';
import { useStored } from '@/lib/deskStore';
import type { PhotoData } from './parts';
import { widest } from './series';
import { photoPose } from './state';

/** How many big images are loaded ahead of the one shown, never all of a long series. */
const AHEAD = 8;

/** The first photo of each day one after the other; the mark on the weight trend is the position as well. */
export function LapseView({
  data,
  list,
  from,
  to,
  onOpen,
  lead,
}: {
  data: PhotoData;
  list: readonly ProgressPhoto[];
  from: ISODate;
  to: ISODate;
  onOpen: (p: ProgressPhoto) => void;
  lead: ReactNode;
}) {
  const [speed, setSpeed] = useStored<Speed>('photos.speed', 'normal');
  const [scale, setScale] = useStored('photos.scale', 100);
  const series = useMemo(() => photoSeries([...list], ALL_POSES), [list]);
  const { index, prev, playing, show, toggle, stop } = useLapse(series, speed, photoPose.use());
  usePreload(useMemo(() => series.slice(index, index + AHEAD), [series, index]));
  const over = useRef(false);
  useArrowKeys(over, (by) => {
    stop();
    show(index + by);
  });
  const photo = series[index]!;
  const under = prev !== null && prev !== index ? series[prev] : undefined;
  const first = series[0]!;
  const days = series.map((p) => p.date);
  const start = trendOn(data.trend, first.date);
  const now = trendOn(data.trend, photo.date);
  const change = start === undefined || now === undefined ? null : round(now - start, 2);
  const wide = widest(series);
  const go = (day: ISODate) => {
    const at = days.indexOf(day);
    if (at < 0 || at === index) return;
    stop();
    show(at);
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        {lead}
        <RangeSwitch
          label="Tempo"
          options={SPEED_OPTIONS}
          value={speed}
          onChange={setSpeed}
          className="w-58"
        />
        <div className="ml-auto">
          <SizeSlider value={scale} min={40} max={300} fit={100} text={`${scale} %`} onChange={setScale} />
        </div>
      </div>
      <PhotoPanes
        scale={scale}
        panes={[
          {
            key: 'lapse',
            props: {
              onPointerEnter: () => {
                over.current = true;
              },
              onPointerLeave: () => {
                over.current = false;
              },
            },
            photo: (box) => {
              const h = Math.floor((Math.min(box.height, box.width / wide) * scale) / 100);
              return (
                <PhotoButton
                  aria-label="Großansicht: Foto im Zeitraffer"
                  zoom
                  onClick={() => {
                    stop();
                    onOpen(photo);
                  }}
                  className="relative rounded-lg"
                  style={{ height: h, width: h * wide }}
                  data-testid="timelapse-stage"
                  data-index={index}
                >
                  {under && (
                    <ProgressImage
                      key={`u-${under.id}`}
                      photo={under}
                      size="full"
                      fit="contain"
                      alt=""
                      className="absolute inset-0"
                    />
                  )}
                  <ProgressImage
                    key={photo.id}
                    photo={photo}
                    size="full"
                    fit="contain"
                    note
                    alt={`Foto vom ${fmtWeekdayDot(photo.date)}`}
                    className="absolute inset-0 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-350"
                  />
                </PhotoButton>
              );
            },
          },
        ]}
      />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 pt-3">
        <StatGrid columns={2} className="max-w-xs">
          <Stat align="start" label="Tag" value={fmtDate(photo.date)} />
          <Stat
            align="start"
            label="Trend"
            value={now === undefined ? NO_VALUE : fmt2(now)}
            unit={now === undefined ? undefined : 'kg'}
          />
        </StatGrid>
        <div className="flex flex-col items-center gap-1">
          <Button size="lg" disabled={series.length < 2} onClick={toggle}>
            {playing ? <IconPause aria-hidden /> : <IconPlay aria-hidden />}
            {playing ? 'Anhalten' : 'Abspielen'}
          </Button>
          <span className="tabular text-xs text-muted-foreground" data-testid="timelapse-count">
            {fmt0(index + 1)} von {fmt0(series.length)}
          </span>
        </div>
        <StatGrid columns={1}>
          <Stat
            className="text-right"
            label={`seit ${fmtDayDot(first.date)}`}
            value={change === null ? NO_VALUE : `${change > 0 ? '+' : ''}${fmt2(change)}`}
            unit={change === null ? undefined : 'kg'}
            tone={change !== null && towardsGoal(change, data) ? 'good' : undefined}
          />
        </StatGrid>
      </div>
      <TrendStrip
        testId="lapse"
        trend={data.trend}
        days={days}
        from={first.date < from ? first.date : from}
        to={days.at(-1)! > to ? days.at(-1)! : to}
        maxHeight={176}
        minHeight={150}
        marks={[{ key: 'now', label: 'Foto im Zeitraffer', date: photo.date }]}
        onPoint={(_, date) => go(days.reduce((a, b) => (distance(b, date) < distance(a, date) ? b : a)))}
        onStep={(_, by) => days[index + by] && go(days[index + by]!)}
      />
    </>
  );
}

const distance = (a: ISODate, b: ISODate) => Math.abs(Date.parse(a) - Date.parse(b));
