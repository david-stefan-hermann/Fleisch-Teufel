import type { DailyRow } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { sparkValues, type GrainSource } from '@/components/desktop/grain';
import { usePeriod } from '@/components/desktop/period';
import { StatTile } from '@/components/desktop/StatTile';
import { fmt0 } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { sumOf } from '../shared/measures';
import { signed } from './values';

export function TrainingTile() {
  const desk = useDesk();
  const { from, to, prev, days, compare } = usePeriod();
  const navigate = useNavigate();
  const list = desk.rowsIn(from, to);
  const minutes = (l: readonly DailyRow[]) => sumOf(l.map((r) => r.exerciseMinutes));
  // From two weeks on per week, below that the sum: 40 minutes on one day are not 280 in a week.
  const perWeek = days >= 14 ? 7 / days : 1;
  const trained = list.filter((r) => r.exerciseMinutes > 0).length;
  const old = compare ? prev : null;
  const before = prev ? minutes(desk.rowsIn(prev.from, prev.to)) * perWeek : 0;
  const source: GrainSource = { of: (r) => r.exerciseMinutes, sum: true };
  return (
    <StatTile
      label="Training"
      value={fmt0(minutes(list) * perWeek)}
      unit="Min."
      sub={
        days === 1
          ? undefined
          : `${days >= 14 ? 'Ø je Woche, ' : ''}an ${fmt0(trained)} von ${fmt0(days)} Tagen`
      }
      delta={old && signed(Math.round(minutes(list) * perWeek) - Math.round(before), 'Min.')}
      before={old && fmt0(before)}
      spark={sparkValues(from, to, source, desk)}
      // The bars before always count for the scale: the period's bars stand the same with and without comparison.
      sparkBefore={prev ? sparkValues(prev.from, prev.to, source, desk) : undefined}
      sparkColor="var(--exercise)"
      sparkBars
      onOpen={() => void navigate({ to: '/trainings' })}
    />
  );
}
