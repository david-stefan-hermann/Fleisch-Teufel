import type { ExerciseEntry, ISODate } from '@ft/shared';
import { ChartFrame } from '@/components/ChartFrame';
import { ChartLegend } from '@/components/ChartLegend';
import { CalendarHeatmap } from '@/components/desktop/CalendarHeatmap';
import { DashCard } from '@/components/desktop/DashGrid';
import { grainNote, grainValues, isPartial, trainingHours, type Grain } from '@/components/desktop/grain';
import { GrainSwitch } from '@/components/desktop/GrainSwitch';
import { usePeriod } from '@/components/desktop/period';
import { TimeChart } from '@/components/desktop/TimeChart';
import { trailed } from '@/components/desktop/trail';
import { RangeSwitch } from '@/components/RangeSwitch';
import { fmt0, fmtKcal, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { HAIR_DAYS } from '../shared/panels';
import { sumOf } from '../shared/measures';
import { regionsIn } from '../shared/regions';
import { sportSeries, type SportSeries } from './logged';

type Unit = 'minutes' | 'kcal';
const UNITS = [
  { value: 'minutes', label: 'Minuten' },
  { value: 'kcal', label: 'kcal' },
] as const;
const shownUnit = trailed<Unit>('training.unit', 'minutes', {
  path: '/trainings',
  fits: (v) => v === 'minutes' || v === 'kcal',
});
const minText = (v: number) => `${fmt0(v)}\u00a0Min.`;

/** Trainings are counted per day: the page begins so at every period, until another step is chosen. */
export function useDayFirst(): Grain {
  const { grain, grainChosen } = usePeriod();
  return grainChosen ? grain : 'day';
}

/** 8.6: the training of the period, a colour per sport; over many months day by day a calendar. */
export function SportChartTile({
  log,
  day,
  onDay,
}: {
  log: readonly ExerciseEntry[];
  day: ISODate | null;
  onDay: (date: ISODate) => void;
}) {
  const desk = useDesk();
  const { from, to, days } = usePeriod();
  const grain = useDayFirst();
  const unit = shownUnit.use();
  const list = log.filter((e) => e.date >= from && e.date <= to);
  const series = sportSeries(log, list);
  const valueOn = (date: ISODate, keys: readonly string[]) =>
    sumOf(
      desk
        .exercisesOf(date)
        .filter((e) => keys.includes(e.typeKey))
        .map((e) => e[unit]),
    );
  return (
    <DashCard
      span={8}
      title="Training nach Sportart"
      subtitle={grainNote(grain, true)}
      action={
        <>
          <RangeSwitch
            label="Messgröße"
            options={UNITS}
            value={unit}
            onChange={(u) => shownUnit.set(u)}
            className="w-auto [&>button]:flex-auto [&>button]:px-2.5"
          />
          <GrainSwitch value={grain} />
        </>
      }
      className="@max-[60rem]:col-span-12"
    >
      {grain === 'day' && days > HAIR_DAYS ? (
        <SportCalendar list={list} series={series} unit={unit} valueOn={valueOn} day={day} onDay={onDay} />
      ) : (
        <TimeChart
          label="Training nach Sportart"
          legend="always"
          from={from}
          to={to}
          today={desk.today}
          regions={regionsIn(desk, from, to)}
          selected={day}
          onSelect={onDay}
          panels={[
            {
              key: 'sports',
              title: unit === 'kcal' ? 'Verbrauch' : 'Dauer',
              unit: unit === 'kcal' ? 'kcal' : 'Min.',
              height: 190,
              series: series.map((s) => ({
                key: s.key,
                label: s.label,
                color: s.color,
                kind: 'bars' as const,
                stack: 'sport',
                faint: (k: string) => isPartial(k, grain, from, to),
                ...grainValues(
                  grain,
                  from,
                  to,
                  {
                    sum: true,
                    hours: trainingHours(unit, s.keys, desk),
                    of: (r) => valueOn(r.date, s.keys) || null,
                  },
                  desk,
                ),
              })),
            },
          ]}
        />
      )}
    </DashCard>
  );
}

/**
 * A field per day in the colour of the sport that took longest: columns would be two pixels wide here.
 */
function SportCalendar({
  list,
  series,
  unit,
  valueOn,
  day,
  onDay,
}: {
  list: readonly ExerciseEntry[];
  series: readonly SportSeries[];
  unit: Unit;
  valueOn: (date: ISODate, keys: readonly string[]) => number;
  day: ISODate | null;
  onDay: (date: ISODate) => void;
}) {
  const { from, to, days } = usePeriod();
  const desk = useDesk();
  const text = (v: number) => (unit === 'kcal' ? fmtKcal(v) : minText(v));
  const partsOf = (d: ISODate) =>
    series.map((s) => ({ ...s, value: valueOn(d, s.keys) })).filter((s) => s.value > 0);
  const total = (d: ISODate) => sumOf(partsOf(d).map((s) => s.value)) || null;
  return (
    <ChartFrame>
      <div className="tabular flex h-6 items-center justify-between px-1 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">{unit === 'kcal' ? 'Verbrauch' : 'Dauer'}</span>
        <span>Ø {text((sumOf(list.map((e) => e[unit])) / days) * 7)} je Woche</span>
      </div>
      <div className="pr-1 pl-4">
        <CalendarHeatmap
          label="Training nach Sportart, je Tag"
          from={from}
          to={to}
          today={desk.today}
          value={total}
          format={text}
          color="var(--exercise)"
          fillOf={(d) => partsOf(d).sort((a, b) => b.value - a.value)[0]?.color ?? null}
          rowsOf={(d) => {
            const parts = partsOf(d);
            const rows = parts.map((s) => ({ color: s.color, label: s.label, value: text(s.value) }));
            if (parts.length === 1) return rows;
            return [...rows, { label: 'Summe', value: parts.length ? text(total(d)!) : NO_VALUE }];
          }}
          rowHeight={28}
          selected={day}
          onSelect={onDay}
        />
      </div>
      <ChartLegend
        layout="inline"
        className="mt-2 px-2"
        items={series.map((s) => ({
          key: s.key,
          swatch: 'region' as const,
          color: s.color,
          opacity: 1,
          label: s.label,
        }))}
      />
    </ChartFrame>
  );
}
