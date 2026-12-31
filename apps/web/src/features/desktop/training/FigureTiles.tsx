import type { DailyRow } from '@ft/shared';
import { sparkValues } from '@/components/desktop/grain';
import { usePeriod } from '@/components/desktop/period';
import { StatTile } from '@/components/desktop/StatTile';
import { AVG_DAY } from '@/components/desktop/words';
import { fmt0, fmt1, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { signed } from '../overview/values';
import { figuresOf } from './logged';

/** 8.1 to 8.5: training time, training days, burned, steps and walking distance, each with its change. */
export function FigureTiles() {
  const desk = useDesk();
  const { from, to, prev, days } = usePeriod();
  const now = figuresOf(desk.rowsIn(from, to), desk.today);
  const before = prev && figuresOf(desk.rowsIn(prev.from, prev.to), desk.today);
  // From two weeks on per week, as the overview: 40 minutes on one day are not 280 in a week.
  const weekly = days >= 14;
  const per = weekly ? 7 / days : 1;
  const spark = (of: (r: DailyRow) => number | null, sum = true) => sparkValues(from, to, { of, sum }, desk);
  const change = (value: (f: typeof now) => number | null, unit: string) => {
    const a = value(now);
    const b = before && value(before);
    return a === null || b === null ? null : signed(Math.round(a) - Math.round(b), unit);
  };
  const sumSub = weekly ? 'Ø je Woche' : days === 1 ? undefined : 'Summe';
  const dayDiff = before && now.trainingDays - before.trainingDays;
  return (
    <div className="col-span-12 grid grid-cols-3 gap-[var(--page-gap)] @min-[60rem]:grid-cols-5">
      <StatTile
        label="Training"
        value={fmt0(now.minutes * per)}
        unit="Min."
        sub={weekly ? `Ø je Woche, Summe ${fmt0(now.minutes)}\u00a0Min.` : sumSub}
        delta={change((f) => f.minutes * per, 'Min.')}
        spark={spark((r) => r.exerciseMinutes)}
        sparkBars
        sparkColor="var(--exercise)"
      />
      <StatTile
        label="Trainingstage"
        value={fmt0(now.trainingDays)}
        unit={`von ${fmt0(days)}`}
        sub={`${fmt0(now.trainings)} ${now.trainings === 1 ? 'Training' : 'Trainings'}`}
        delta={dayDiff === null ? null : signed(dayDiff, Math.abs(dayDiff) === 1 ? 'Tag' : 'Tage')}
        spark={spark((r) => (r.exerciseMinutes > 0 ? 1 : 0))}
        sparkBars
        sparkColor="var(--exercise)"
      />
      <StatTile
        label="Verbrauch im Training"
        value={fmt0(now.kcal * per)}
        unit="kcal"
        sub={sumSub}
        delta={change((f) => f.kcal * per, 'kcal')}
        spark={spark((r) => r.exerciseKcal - r.stepsKcal)}
        sparkBars
        sparkColor="var(--exercise)"
      />
      <StatTile
        label="Schritte"
        value={now.steps === null ? NO_VALUE : fmt0(now.steps)}
        sub={days === 1 ? undefined : AVG_DAY}
        delta={change((f) => f.steps, 'Schritte')}
        spark={spark((r) => r.steps, false)}
        sparkColor="var(--exercise)"
      />
      <StatTile
        label="Strecke zu Fuß"
        value={now.km === null ? NO_VALUE : fmt0(now.km)}
        unit={now.km === null ? undefined : 'km'}
        sub={days === 1 || now.kmPerDay === null ? undefined : `Ø ${fmt1(now.kmPerDay)}\u00a0km am Tag`}
        delta={change((f) => f.km, 'km')}
        spark={spark((r) => (r.distanceM === null ? null : r.distanceM / 1000))}
        sparkBars
        sparkColor="var(--exercise)"
      />
    </div>
  );
}
