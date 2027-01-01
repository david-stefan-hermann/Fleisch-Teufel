import { addDays, type ISODate } from '@ft/shared';
import { DashCard } from '@/components/desktop/DashGrid';
import { grainNote, grainValues, isPartial } from '@/components/desktop/grain';
import { GrainSwitch } from '@/components/desktop/GrainSwitch';
import { usePeriod } from '@/components/desktop/period';
import { TimeChart } from '@/components/desktop/TimeChart';
import { avgDays } from '@/components/desktop/words';
import { IconSteps } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { fmt0 } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { useShell } from '../frame/shellContext';
import { STEP_GOAL } from '../overview/steps';
import { meanOf } from '../shared/measures';
import { HAIR_DAYS } from '../shared/panels';
import { regionsIn } from '../shared/regions';
import { useDayFirst } from './SportChartTile';

/** 8.8: the steps against the goal, per day with the mean of seven days. */
export function StepsChartTile({ day, onDay }: { day: ISODate | null; onDay: (date: ISODate) => void }) {
  const desk = useDesk();
  const { openPhone } = useShell();
  const { from, to, days } = usePeriod();
  const grain = useDayFirst();
  // Steps have no time of day.
  const step = grain === 'hour' ? 'day' : grain;
  const daily = step === 'day';
  // So many columns would be hairs: a line.
  const far = daily && days > HAIR_DAYS;
  const list = desk.rowsIn(from, to);
  // The running day does not count, as everywhere.
  const known = list.filter((r) => r.steps !== null && (days === 1 || r.date !== desk.today));
  const reached = known.filter((r) => r.steps! >= STEP_GOAL).length;
  const means = new Map(
    daily
      ? list.map((r) => [
          r.date,
          meanOf(
            desk
              .rowsIn(addDays(r.date, -6), r.date)
              .flatMap((x) => (x.steps !== null && x.date !== desk.today ? [x.steps] : [])),
          ),
        ])
      : [],
  );
  const never = !desk.rows.some((r) => r.steps !== null);
  return (
    <DashCard
      span={12}
      title="Schritte"
      subtitle={grainNote(step)}
      action={never ? undefined : <GrainSwitch value={step} />}
    >
      {never ? (
        <EmptyState icon={<IconSteps />} title="Noch keine Schritte">
          <Button variant="outline" onClick={() => openPhone({ to: '/settings/steps' })}>
            Schritte einrichten
          </Button>
        </EmptyState>
      ) : (
        <TimeChart
          label="Schritte"
          legend="always"
          from={from}
          to={to}
          today={desk.today}
          regions={regionsIn(desk, from, to)}
          selected={day}
          onSelect={onDay}
          panels={[
            {
              key: 'steps',
              title: 'Schritte',
              unit: '',
              height: 150,
              note: known.length ? `Ziel an ${fmt0(reached)} von ${fmt0(known.length)} Tagen` : undefined,
              series: [
                {
                  key: 'steps',
                  label: 'Schritte',
                  color: 'color-mix(in oklab, var(--exercise) 45%, var(--card))',
                  kind: far ? 'line' : 'bars',
                  quiet: far,
                  ...grainValues(step, from, to, { of: (r) => r.steps }, desk),
                  faint: daily ? (d) => d === desk.today : (k) => isPartial(k, step, from, to),
                },
                ...(daily
                  ? [
                      {
                        key: 'mean',
                        label: avgDays(7),
                        color: 'var(--exercise)',
                        kind: 'line' as const,
                        values: means,
                      },
                    ]
                  : []),
                {
                  key: 'goal',
                  label: `Ziel ${fmt0(STEP_GOAL)}`,
                  color: 'var(--muted-foreground)',
                  kind: 'dash',
                  ...grainValues(step, from, to, { of: () => STEP_GOAL }, desk),
                },
              ],
            },
          ]}
        />
      )}
    </DashCard>
  );
}
