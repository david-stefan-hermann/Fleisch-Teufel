import { weekdayIndex, WEEKDAYS_SHORT_DE, type ExerciseEntry } from '@ft/shared';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { RankBars } from '@/components/desktop/RankBars';
import { ListHeading } from '@/components/Page';
import { fmt0 } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useDesk } from '../data/deskData';
import { sumOf } from '../shared/measures';
import { sportsOf } from './logged';

/** From no training to the weekday with the most. */
const SHADE = ['bg-muted', 'bg-exercise/10', 'bg-exercise/20', 'bg-exercise/30'];
const minText = (v: number) => `${fmt0(v)}\u00a0Min.`;

/** 8.7: which sports take the time, and on which weekdays one trains. */
export function SportsTile({ log }: { log: readonly ExerciseEntry[] }) {
  const desk = useDesk();
  const { from, to } = usePeriod();
  const sports = sportsOf(log.filter((e) => e.date >= from && e.date <= to));
  const total = sumOf(sports.map((s) => s.minutes));
  const weekday = [0, 0, 0, 0, 0, 0, 0];
  for (const r of desk.rowsIn(from, to)) weekday[weekdayIndex(r.date)]! += r.trainings;
  const most = Math.max(...weekday, 1);
  return (
    <DashCard span={4} title="Sportarten" subtitle={minText(total)} className="@max-[60rem]:col-span-12">
      <DashBody className="flex-1 content-between">
        {sports.length === 0 ? (
          <p className="text-sm text-muted-foreground">Keine Trainings</p>
        ) : (
          <RankBars
            className="-mx-2"
            color="var(--exercise)"
            rows={5}
            items={sports.slice(0, 5).map((s) => ({
              key: s.typeKey,
              label: s.name,
              value: s.minutes,
              text: minText(s.minutes),
              share: `${fmt0((s.minutes / total) * 100)}\u00a0%`,
            }))}
          />
        )}
        <div>
          <ListHeading inset className="mb-1">
            Trainings je Wochentag
          </ListHeading>
          <ul role="list" className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS_SHORT_DE.map((w, i) => (
              <li
                key={w}
                className={cn(
                  'rounded-md py-1.5',
                  SHADE[Math.ceil((weekday[i]! / most) * (SHADE.length - 1))],
                )}
              >
                <span className="block text-micro text-muted-foreground">{w}</span>
                <span className="tabular block text-sm font-semibold">{fmt0(weekday[i]!)}</span>
              </li>
            ))}
          </ul>
        </div>
      </DashBody>
    </DashCard>
  );
}
