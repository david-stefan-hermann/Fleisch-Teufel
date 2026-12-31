import { diffDays, type ISODate } from '@ft/shared';
import { Stat, StatGrid } from '@/components/StatGrid';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { towardsGoal } from '@/features/progress/verlauf/VerlaufView';
import { fmt1, fmt2, fmtDayDot, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { weightChange } from '../shared/weighIns';
import type { TrendPoint } from './useForecast';

const signed = (v: number) => `${v > 0 && fmt2(v) !== '0' ? '+' : ''}${fmt2(v)}`;

export function FiguresTile({ from, to, end }: { from: ISODate; to: ISODate; end: TrendPoint | null }) {
  const desk = useDesk();
  const now = desk.trendOn(to);
  const moved = weightChange(desk, from, to);
  const change = moved?.kg ?? null;
  const days = diffDays(from, to) + 1;
  // Null in `weeklyKg`: the last weigh-in lies before the last day.
  const weekly = moved === null || days < 7 ? null : (moved.weeklyKg ?? (moved.kg / days) * 7);
  const last = desk.weights.findLast((w) => w.date <= to);
  const kg = (v: number | null, f: (n: number) => string) => ({
    value: v === null ? NO_VALUE : f(v),
    unit: v === null ? undefined : 'kg',
  });
  const tone = (v: number | null) => (v !== null && towardsGoal(v, desk) ? ('good' as const) : undefined);
  return (
    <DashCard span={12}>
      <DashBody>
        <StatGrid columns={4}>
          <Stat
            label="Gewicht geglättet"
            {...kg(now, fmt2)}
            sub={last ? `${fmt2(last.kg)}\u00a0kg gewogen am ${fmtDayDot(last.date)}` : NO_VALUE}
          />
          <Stat
            label="Veränderung"
            {...kg(change, signed)}
            sub={`seit ${fmtDayDot(from)}`}
            tone={tone(change)}
          />
          <Stat
            label="Veränderung je Woche"
            {...kg(weekly, signed)}
            sub="Ø im Zeitraum"
            tone={tone(weekly)}
          />
          <Stat
            label={end ? `Prognose ${fmtDayDot(end.date)}` : 'Prognose'}
            {...kg(end?.kg ?? null, fmt1)}
            sub={end ? `${fmt1(end.lo)} bis ${fmt1(end.hi)}\u00a0kg` : NO_VALUE}
          />
        </StatGrid>
      </DashBody>
    </DashCard>
  );
}
