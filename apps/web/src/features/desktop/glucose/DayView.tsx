import { isStepsEntry } from '@ft/shared';
import { useMemo } from 'react';
import { ChartLegend } from '@/components/ChartLegend';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { DataTable } from '@/components/desktop/DataTable';
import { GlucoseChart } from '@/components/desktop/GlucoseChart';
import { EmptyPlace } from '@/components/EmptyPlace';
import { useTrainingNames } from '@/features/exercise/training';
import { fmt0, fmtDayLong, fmtTime } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { loggedTrainings } from '../training/logged';
import { Figures } from './Figures';
import type { Held } from './history';
import type { MealCurve } from './meals';
import { AFTER, topOf, type GlucoseDay } from './readings';
import { useGlucoseRange } from './useGlucoseRange';
import { LEGEND, mealColumns } from './words';

const HOUR_MS = 3_600_000;
const COLUMNS = mealColumns('day');

/** One day: its curve with the meals and trainings on the same axis (9.6), below it the meals (9.7). */
export function DayView({
  held,
  day,
  meals,
  picked,
  onMeal,
}: {
  held: Held;
  day: GlucoseDay;
  meals: readonly MealCurve[];
  picked: string | null;
  onMeal: (m: MealCurve) => void;
}) {
  const desk = useDesk();
  const range = useGlucoseRange();
  const names = useTrainingNames();
  const inDay = (at: number) => at >= day.start && at < day.end;
  const minute = (at: number) => (at - day.start) / 60_000;
  // A training knows when it was logged, not when it began: a mark, no stretch of time.
  const events = loggedTrainings(
    desk.exercisesOf(day.date).filter((e) => !isStepsEntry(e)),
    names,
  )
    .filter((t) => inDay(t.at))
    .map((t) => ({ key: t.key, name: t.name, detail: `${fmt0(t.minutes)}\u00a0Min.`, min: minute(t.at) }));
  const curves = useMemo(
    () => [{ key: day.date, label: 'Blutzucker', points: day.readings, look: 'main' as const }],
    [day],
  );
  const length = (day.end - day.start) / 60_000;
  const clock = (min: number) => fmtTime(day.start + min * 60_000);
  // Every three hours on the clock, also on the day it is changed.
  const ticks = Array.from({ length: Math.ceil(length / 60) }, (_, h) => h * 60).filter(
    (min) => new Date(day.start + (min / 60) * HOUR_MS).getHours() % 3 === 0,
  );
  const highest = Math.max(0, ...day.readings.map((r) => r.mmol));
  return (
    <>
      <Figures held={held} days={[day]} />
      <DashCard
        span={12}
        title={fmtDayLong(day.date)}
        subtitle={day.date === desk.today ? 'heute, bis jetzt' : undefined}
      >
        <DashBody className="pt-0">
          <EmptyPlace note={day.readings.length ? null : 'Keine Werte an diesem Tag'}>
            <GlucoseChart
              label={`Blutzucker am ${fmtDayLong(day.date)}`}
              curves={curves}
              range={range.mmol}
              top={topOf(highest, range)}
              to={length}
              ticks={ticks}
              formatX={clock}
              meals={meals.flatMap((m) =>
                inDay(m.at) ? [{ id: m.id, name: m.name, min: minute(m.at), carbs: m.carbs }] : [],
              )}
              events={events}
              selectedMeal={picked}
              onMeal={(id) => onMeal(meals.find((m) => m.id === id)!)}
            />
            <ChartLegend
              layout="inline"
              items={[
                LEGEND.curve,
                LEGEND.range(range),
                LEGEND.carbs,
                ...(events.length ? [LEGEND.training] : []),
              ]}
            />
          </EmptyPlace>
        </DashBody>
      </DashCard>
      <DashCard span={12} title="Mahlzeiten" subtitle={`und die ${AFTER / 60} Stunden danach`}>
        <DataTable
          label="Mahlzeiten des Tages"
          columns={COLUMNS}
          rows={meals}
          rowKey={(m) => m.id}
          rowLabel={(m) => `${m.name}, ${fmtTime(m.at)}`}
          selected={picked}
          onOpen={onMeal}
          empty="An diesem Tag nichts eingetragen"
        />
      </DashCard>
    </>
  );
}
