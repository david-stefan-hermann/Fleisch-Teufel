import { addDays, averageGoalDay, type DayTarget, type Goal, type ISODate } from '@ft/shared';
import { DashCard } from '@/components/desktop/DashGrid';
import { DataTable, type TableColumn } from '@/components/desktop/DataTable';
import { ofAvg } from '@/components/desktop/words';
import { fmt0, fmt1, fmtDate, NO_VALUE } from '@/lib/format';
import { useDesk, type DeskData } from '../data/deskData';

export interface GoalEffect {
  goal: Goal;
  /** Eaten on average per complete day while it applied, null without one. */
  eaten: number | null;
  /** "Veränderung" of the weight in that time (`weightTrend`), null with too few weigh-ins. */
  kg: number | null;
}

/** The goals so far, the latest first, with what happened while each applied. */
export function goalEffects(desk: DeskData): GoalEffect[] {
  const { goals, today } = desk;
  return goals
    .map((goal, i) => {
      const next = goals[i + 1]?.validFrom;
      const end: ISODate = next ? addDays(next, -1) : today;
      if (goal.validFrom > end) return { goal, eaten: null, kg: null };
      const stats = desk.statsIn(goal.validFrom, end);
      return { goal, eaten: stats.completeDays > 0 ? stats.avg.kcal : null, kg: stats.weightTrendKg };
    })
    .reverse();
}

const span = ({ days }: Goal) => {
  const kcal = days.map((d) => d.kcal);
  const [lo, hi] = [Math.min(...kcal), Math.max(...kcal)];
  return lo === hi ? fmt0(lo) : `${fmt0(lo)} bis ${fmt0(hi)}`;
};
const mean = (goal: Goal, key: keyof DayTarget) =>
  goal.days.reduce((sum, d) => sum + d[key], 0) / goal.days.length;

const COLUMNS: TableColumn<GoalEffect>[] = [
  {
    key: 'from',
    label: 'Gilt ab',
    width: '7rem',
    cell: (r) => fmtDate(r.goal.validFrom),
    sort: (r) => r.goal.validFrom,
  },
  {
    key: 'kcal',
    label: ofAvg('Ziel'),
    unit: 'kcal',
    align: 'right',
    cell: (r) => fmt0(averageGoalDay(r.goal).kcal),
    sort: (r) => averageGoalDay(r.goal).kcal,
  },
  {
    key: 'span',
    label: 'von bis',
    align: 'right',
    width: '9rem',
    hideBelow: '2xl',
    cell: (r) => <span className="text-muted-foreground">{span(r.goal)}</span>,
  },
  {
    key: 'macros',
    label: 'P / KH / F',
    unit: 'g',
    align: 'right',
    width: '8.5rem',
    cell: (r) => (['proteinG', 'carbsG', 'fatG'] as const).map((k) => fmt0(mean(r.goal, k))).join(' / '),
  },
  {
    key: 'eaten',
    label: 'Gegessen',
    unit: 'kcal',
    align: 'right',
    cell: (r) => (r.eaten === null ? NO_VALUE : fmt0(r.eaten)),
    sort: (r) => r.eaten,
  },
  {
    key: 'kg',
    label: 'Gewicht',
    align: 'right',
    width: '6.5rem',
    cell: (r) => (
      <span className="text-muted-foreground">
        {r.kg === null ? NO_VALUE : `${r.kg > 0 ? '+' : ''}${fmt1(r.kg)}\u00a0kg`}
      </span>
    ),
    sort: (r) => r.kg,
  },
];

export function EffectCard() {
  const desk = useDesk();
  return (
    <DashCard
      span={12}
      title="Wirkung der Ziele"
      subtitle="Gegessen und Gewicht, solange sie galten"
      className="flex-1"
    >
      <DataTable
        label="Wirkung der Ziele"
        columns={COLUMNS}
        rows={goalEffects(desk)}
        rowKey={(r) => r.goal.id}
        rowLabel={(r) => fmtDate(r.goal.validFrom)}
        // A new goal is a row more, the card stays as high.
        maxHeight="14rem"
        steady
        empty="Noch keine Ziele"
      />
    </DashCard>
  );
}
