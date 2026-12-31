import { weekdayIndex, type ISODate } from '@ft/shared';
import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChartLegend } from '@/components/ChartLegend';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { GlucoseChart, GlucoseStrip, STRIP_AXIS, type GlucoseCurve } from '@/components/desktop/GlucoseChart';
import { RowBox } from '@/components/desktop/RowBox';
import { AVG_DAY } from '@/components/desktop/words';
import { EmptyPlace } from '@/components/EmptyPlace';
import { RangeSwitch } from '@/components/RangeSwitch';
import { RowButton } from '@/components/tappable';
import { useStored } from '@/lib/deskStore';
import { fmt0, fmtDayLong, fmtWeekdayDot, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { Figures } from './Figures';
import { askedAt, type Held } from './history';
import { carbsOf, knownSum } from './meals';
import {
  glucoseProfile,
  glucoseStats,
  RANGE_MMOL,
  thinned,
  topOf,
  wallPoints,
  type GlucoseDay,
} from './readings';
import { LEGEND, mmol, share, wallClock, wallTicks } from './words';

const PARTS = [
  { value: 'all', label: 'Alle Tage' },
  { value: 'work', label: 'Mo bis Fr' },
  { value: 'weekend', label: 'Sa und So' },
] as const;
type Part = (typeof PARTS)[number]['value'];

/** From this many days on the lines are drawn with a point per quarter of an hour. */
const MANY_DAYS = 31;

/** Many days: on each other with the typical day (9.9), below it one by one (9.8). "Mo bis Fr" applies to all of it. */
export function Overview({
  held,
  days: all,
  startHour,
  onDay,
}: {
  held: Held;
  days: readonly GlucoseDay[];
  startHour: number;
  onDay: (date: ISODate) => void;
}) {
  const [part, setPart] = useStored<Part>('glucose.days', 'all');
  const [lit, setLit] = useState<string | null>(null);
  const days = useMemo(
    () => all.filter((d) => part === 'all' || weekdayIndex(d.date) >= 5 === (part === 'weekend')),
    [all, part],
  );
  const drawn = useMemo(
    () =>
      days.map((d) => {
        const points = wallPoints(d);
        return { day: d, points: days.length > MANY_DAYS ? thinned(points, 15) : points };
      }),
    [days],
  );
  const profile = useMemo(() => glucoseProfile(days), [days]);
  const curves = useMemo(
    (): GlucoseCurve[] => [
      ...drawn
        .filter((d) => d.points.length)
        .map((d) => ({
          key: d.day.date,
          label: fmtWeekdayDot(d.day.date),
          points: d.points,
          look: 'thin' as const,
        })),
      ...(profile.length
        ? [{ key: 'median', label: 'Typischer Tag', points: profile, look: 'median' as const }]
        : []),
    ],
    [drawn, profile],
  );
  const measured = days.filter((d) => d.readings.length).length;
  // For all days, so "Mo bis Fr" does not change the scale.
  const top = useMemo(
    () => topOf(all.reduce((max, d) => d.readings.reduce((m, r) => Math.max(m, r.mmol), max), 0)),
    [all],
  );
  return (
    <>
      <Figures held={held} days={days} />
      <DashCard
        span={12}
        title={`${fmt0(measured)} ${measured === 1 ? 'Tag' : 'Tage'} übereinander`}
        subtitle={lit ? fmtDayLong(lit) : undefined}
        action={
          <RangeSwitch
            label="Tage"
            options={PARTS}
            value={part}
            onChange={setPart}
            className="w-auto [&>button]:flex-auto [&>button]:px-2.5"
          />
        }
      >
        <DashBody className="pt-0">
          <EmptyPlace note={measured ? null : 'Keine Werte in diesem Zeitraum'}>
            <GlucoseChart
              label="Blutzucker nach Uhrzeit"
              curves={curves}
              band={profile}
              range={RANGE_MMOL}
              top={top}
              to={1440}
              ticks={wallTicks(startHour, 3)}
              formatX={wallClock(startHour)}
              height={420}
              highlighted={lit}
              onHighlight={setLit}
              onPick={onDay}
            />
            <ChartLegend
              layout="inline"
              items={[
                ...(profile.length
                  ? [
                      {
                        key: 'median',
                        swatch: 'line' as const,
                        color: 'var(--foreground)',
                        label: 'Typischer Tag',
                      },
                      {
                        key: 'band',
                        swatch: 'band' as const,
                        color: 'var(--bolus)',
                        opacity: 0.25,
                        label: 'Mittlere Hälfte der Tage',
                      },
                    ]
                  : []),
                { ...LEGEND.curve, label: 'Einzelner Tag' },
                LEGEND.range,
              ]}
            />
          </EmptyPlace>
        </DashBody>
      </DashCard>
      <DayByDay held={held} days={drawn} top={top} startHour={startHour} onDay={onDay} onLit={setLit} />
    </>
  );
}

/** The height of a strip when not all days fit; when they do, they share the place. */
const STRIP = 72;
const STRIP_LEAST = 52;
/** Padding and line of a row. */
const STRIP_ROOM = 13;

/** Every day by itself, as high as the screen: scrolled to the end only this card shows. */
const DayByDay = memo(function DayByDay({
  held,
  days,
  top,
  startHour,
  onDay,
  onLit,
}: {
  held: Held;
  days: readonly { day: GlucoseDay; points: readonly { min: number; mmol: number }[] }[];
  top: number;
  startHour: number;
  onDay: (date: ISODate) => void;
  /** The day under the pointer stands out in the chart above. */
  onLit: (date: ISODate | null) => void;
}) {
  const desk = useDesk();
  const list = useRef<HTMLUListElement>(null);
  const [size, setSize] = useState<{ height: number; width: number } | null>(null);
  const count = days.length;
  useLayoutEffect(() => {
    const box = list.current!.parentElement!;
    const read = () => {
      const each = Math.floor((box.clientHeight - STRIP_AXIS) / count) - STRIP_ROOM;
      const height = each >= STRIP_LEAST ? each : STRIP;
      const width = list.current?.querySelector('[data-strip]')?.clientWidth ?? 0;
      setSize((old) => (old?.height === height && old.width === width ? old : { height, width }));
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(box);
    return () => watch.disconnect();
  }, [count]);
  const ticks = useMemo(() => wallTicks(startHour, 6), [startHour]);
  const axis = useMemo(() => wallClock(startHour), [startHour]);
  const rows = useMemo(
    () =>
      [...days].reverse().map(({ day, points }) => {
        const meals = desk.mealsOf(day.date).flatMap((m) => {
          const min = (m.eatenAt - day.start) / 60_000;
          const carbs = knownSum(m.entries, 'CHO');
          return min >= 0 && min < 1440 ? [{ id: m.id, min, carbs: carbs ?? 0 }] : [];
        });
        const known = carbsOf(desk, day.date);
        return {
          date: day.date,
          points,
          meals,
          carbs: known === null ? '\u00a0' : `${fmt0(known)}\u00a0g KH`,
          stats: glucoseStats([day], { now: askedAt(held), first: held.first }),
        };
      }),
    [days, desk, held],
  );
  return (
    <DashCard
      span={12}
      title="Tag für Tag"
      subtitle={count === 1 ? '1 Tag' : `${fmt0(count)} Tage`}
      className="h-[var(--page-fill)]"
    >
      <RowBox rows={6} fill className="border-t border-border/70">
        <ul role="list" ref={list}>
          {rows.map(({ date, points, meals, carbs, stats: s }, i) => (
            <li
              key={date}
              className="border-b border-border/70"
              onPointerEnter={() => onLit(date)}
              onPointerLeave={() => onLit(null)}
            >
              <RowButton
                onClick={() => onDay(date)}
                aria-label={`${fmtDayLong(date)} öffnen`}
                className="gap-4 py-1.5"
              >
                <span className="w-24 shrink-0 text-left">
                  <span className="block text-sm font-semibold">
                    {date === desk.today ? 'Heute' : fmtWeekdayDot(date)}
                  </span>
                  <span className="tabular block text-xs text-muted-foreground">{carbs}</span>
                </span>
                <span data-strip="" className="block min-w-0 flex-1 overflow-hidden">
                  {size && (
                    <GlucoseStrip
                      points={points}
                      meals={meals}
                      range={RANGE_MMOL}
                      top={top}
                      width={size.width}
                      height={size.height}
                      ticks={ticks}
                      axis={i === count - 1 ? axis : undefined}
                    />
                  )}
                </span>
                <Cell label={AVG_DAY} value={mmol(s?.mean)} />
                <Cell label="In Range" value={s?.range ? share(s.range.in) : NO_VALUE} />
                <Cell
                  label="Spanne"
                  value={s ? `${mmol(s.low.mmol)} bis ${mmol(s.high.mmol)}` : NO_VALUE}
                  wide
                />
              </RowButton>
            </li>
          ))}
        </ul>
      </RowBox>
      <ChartLegend
        layout="inline"
        className="px-4 pt-2 pb-4"
        items={[LEGEND.curve, LEGEND.range, LEGEND.carbs]}
      />
    </DashCard>
  );
});

function Cell({ label, value, wide }: { label: string; value: ReactNode; wide?: boolean }) {
  return (
    <span className={wide ? 'w-24 shrink-0 text-right' : 'w-16 shrink-0 text-right'}>
      <span className="block text-micro text-muted-foreground">{label}</span>
      <span className="tabular block text-sm font-medium">{value}</span>
    </span>
  );
}
