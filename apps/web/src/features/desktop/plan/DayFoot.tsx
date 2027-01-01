import { WeekGridFoot } from '@/components/desktop/WeekGrid';
import { useDesk } from '@/features/desktop/data/deskData';
import { fmt0 } from '@/lib/format';
import { usePreview } from './preview';
import type { PlanDay } from './week';

/** The sums of a day against its budget; while something is dragged, as they would be after it. */
export function DayFoot({
  day: { date, past, eaten, planned, wanted },
  today,
}: {
  day: PlanDay;
  today: boolean;
}) {
  const desk = useDesk();
  const preview = usePreview(date);
  const { budgetKcal, targets } = desk.dayOf(date);
  const kcal = eaten.kcal + planned.kcal + (preview?.kcal ?? 0);
  const rest = Math.round(budgetKcal - kcal);
  const note = past
    ? wanted && `geplant ${fmt0(wanted.kcal)}`
    : kcal <= 0
      ? null
      : desk.verdictOf(kcal, budgetKcal) === 'ok'
        ? 'im Ziel'
        : rest >= 0
          ? `noch ${fmt0(rest)} kcal`
          : `${fmt0(-rest)} kcal darüber`;
  return (
    <WeekGridFoot
      day={date}
      today={today}
      format={fmt0}
      note={note}
      figures={[
        {
          label: 'Kalorien',
          unit: 'kcal',
          color: 'kcal',
          eaten: eaten.kcal,
          planned: planned.kcal,
          preview: preview?.kcal,
          goal: budgetKcal,
        },
        {
          label: 'Protein',
          unit: 'g',
          color: 'protein',
          eaten: eaten.protein,
          planned: planned.protein,
          preview: preview?.protein,
          goal: targets.proteinG,
        },
      ]}
    />
  );
}
