import { averageGoalDay, dateRange, goalForDate, weekdayIndex, type ISODate } from '@ft/shared';
import { useMemo } from 'react';
import { DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { TimeChart, type TimeSeries } from '@/components/desktop/TimeChart';
import { ofAvg } from '@/components/desktop/words';
import { EmptyState } from '@/components/Page';
import { FORECAST_COLOR } from '@/lib/weightChart';
import { useDesk } from '../data/deskData';
import { needWords } from './NeedCard';

/** The need moves slowly: over many weeks one value a week will do. */
const DAILY_UP_TO = 45;
/** Room around the goal: alone it is a flat line, and a scale of single kcal says nothing. */
const AROUND_GOAL = 150;

/** The measured need as a line with its uncertainty as a band. */
const needSeries = (
  need: readonly { date: ISODate; kcal: number; uncertaintyKcal: number }[],
): TimeSeries[] => [
  {
    key: 'band',
    label: 'Spielraum',
    color: `var(${FORECAST_COLOR})`,
    kind: 'band',
    values: new Map(need.map((e) => [e.date, e.kcal + e.uncertaintyKcal])),
    lo: new Map(need.map((e) => [e.date, e.kcal - e.uncertaintyKcal])),
  },
  {
    key: 'own',
    label: 'Bedarf',
    color: `var(${FORECAST_COLOR})`,
    kind: 'line',
    values: new Map(need.map((e) => [e.date, e.kcal])),
  },
];

/** The need and the goal over the period. */
export function NeedChart() {
  const desk = useDesk();
  const { from, to } = usePeriod();
  const { need, goal } = useMemo(() => {
    const days = dateRange(from, to);
    const points = days.filter(
      (d) => days.length <= DAILY_UP_TO || weekdayIndex(d) === 6 || d === from || d === to,
    );
    return {
      need: points.flatMap((date) => {
        const value = desk.expenditureOn(date);
        return value ? [{ date, ...value }] : [];
      }),
      goal: new Map(
        days.flatMap((d) => {
          const g = goalForDate(desk.goals, d);
          return g ? [[d, averageGoalDay(g).kcal] as const] : [];
        }),
      ),
    };
  }, [desk, from, to]);
  const domain = useMemo((): [number, number] => {
    const around = [...goal.values()].flatMap((kcal) => [kcal - AROUND_GOAL, kcal + AROUND_GOAL]);
    const measured = need.flatMap((e) => [e.kcal - e.uncertaintyKcal, e.kcal + e.uncertaintyKcal]);
    const values = [...around, ...measured];
    return [Math.min(...values), Math.max(...values)];
  }, [need, goal]);
  return (
    <DashCard span={5} title="Bedarf und Ziel im Verlauf" subtitle={needWords(desk.credit.exercise)}>
      {need.length === 0 && goal.size === 0 ? (
        <EmptyState title="Noch zu wenig Daten" />
      ) : (
        <TimeChart
          label="Bedarf und Ziel im Verlauf"
          from={from}
          to={to}
          today={desk.today}
          legend="always"
          panels={[
            {
              key: 'need',
              title: 'Kalorien',
              unit: 'kcal am Tag',
              height: 322,
              domain,
              series: [
                ...(need.length > 0 ? needSeries(need) : []),
                {
                  key: 'goal',
                  label: ofAvg('Ziel'),
                  color: 'var(--foreground)',
                  kind: 'step',
                  values: goal,
                },
              ],
            },
          ]}
        />
      )}
    </DashCard>
  );
}
