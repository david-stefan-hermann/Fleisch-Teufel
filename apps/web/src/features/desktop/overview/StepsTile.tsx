import type { DailyRow } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { sparkValues, type GrainSource } from '@/components/desktop/grain';
import { usePeriod } from '@/components/desktop/period';
import { StatTile } from '@/components/desktop/StatTile';
import { AVG_DAY } from '@/components/desktop/words';
import { fmt0, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { meanOf } from '../shared/measures';
import { signed } from './values';

export function StepsTile() {
  const desk = useDesk();
  const { from, to, prev, days, compare } = usePeriod();
  const navigate = useNavigate();
  const list = desk.rowsIn(from, to);
  // The running day does not count in a mean.
  const mean = (l: readonly DailyRow[]) =>
    meanOf(l.flatMap((r) => (r.steps !== null && (days === 1 || r.date !== desk.today) ? [r.steps] : [])));
  const now = mean(list);
  const before = prev ? mean(desk.rowsIn(prev.from, prev.to)) : null;
  const old = compare ? prev : null;
  const source: GrainSource = { of: (r) => r.steps };
  // As from the diary's steps row: the steps page of the newest day that has steps.
  const latest = list.findLast((r) => r.steps !== null)?.date;
  return (
    <StatTile
      label="Schritte"
      value={now === null ? NO_VALUE : fmt0(now)}
      sub={days === 1 ? undefined : AVG_DAY}
      delta={
        old && now !== null && before !== null
          ? signed(Math.round(now) - Math.round(before), 'Schritte')
          : null
      }
      before={old && before !== null ? fmt0(before) : null}
      spark={sparkValues(from, to, source, desk)}
      sparkBefore={prev ? sparkValues(prev.from, prev.to, source, desk) : undefined}
      sparkColor="var(--exercise)"
      sparkBars
      onOpen={() =>
        void (latest
          ? navigate({ to: '/steps/$date', params: { date: latest } })
          : navigate({ to: '/trainings' }))
      }
    />
  );
}
