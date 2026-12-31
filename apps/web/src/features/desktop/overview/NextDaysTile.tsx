import { addDays, DEFAULT_MEAL_NAMES, get, N, samePlanMeal, sumNutrients, type ISODate } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { DayStrip, type DayStripDay } from '@/components/desktop/DayStrip';
import { FooterRow } from '@/components/tappable';
import type { PlannedEntry } from '@/db/plan';
import { useSettings } from '@/hooks/data';
import { usePlan } from '@/hooks/plan';
import { fmt0, fmtDayDot, fmtKcal, fmtWeekdayShort, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';

/** The plan of the seven days after today, whatever the period: what is planned per meal, its kcal and the goal. */
export function NextDaysTile() {
  const desk = useDesk();
  const navigate = useNavigate();
  const standard = useSettings()?.mealNames ?? DEFAULT_MEAL_NAMES;
  const from = addDays(desk.today, 1);
  const plan = usePlan(from, addDays(from, 6));
  const open = (week?: ISODate) => void navigate({ to: '/plan', search: week ? { week } : {} });
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i);
    const own = plan?.filter((p) => p.entry.date === date && !p.logged) ?? [];
    return dayOf(date, own, standard, desk.dayOf(date).targets.kcal);
  });
  return (
    <DashCard span={12} title="Nächste Tage" subtitle="aus dem Wochenplan">
      <DashBody className="flex-1">
        <DayStrip days={days} onOpen={open} />
      </DashBody>
      <FooterRow icon="right" onClick={() => open()}>
        Wochenplan
      </FooterRow>
    </DashCard>
  );
}

const names = (list: readonly PlannedEntry[]) => list.map((p) => p.name).join(', ');

/** A line per standard meal, then one per own meal the day has. */
function dayOf(
  date: ISODate,
  plan: readonly PlannedEntry[],
  standard: readonly string[],
  goal: number,
): DayStripDay {
  const kcal = get(sumNutrients(plan.map((p) => p.nutrients)), N.kcal);
  const meals = standard.map((name, slot) => ({
    name,
    list: plan.filter((p) => samePlanMeal(p.entry, { slot, mealName: null }, standard)),
  }));
  const own = plan.filter((p) => !meals.some((m) => m.list.includes(p)));
  const [weekday, day] = [fmtWeekdayShort(date), fmtDayDot(date)];
  return {
    key: date,
    weekday,
    date: day,
    label: [
      `${weekday} ${day}`,
      ...meals.flatMap((m) => (m.list.length > 0 ? [`${m.name}: ${names(m.list)}`] : [])),
      ...own.map((p) => `${p.mealName}: ${p.name}`),
      `${fmtKcal(kcal)} geplant`,
    ].join(', '),
    lines: [
      ...meals.map((m) => ({ key: m.name, text: m.list.length > 0 ? names(m.list) : null })),
      ...own.map((p) => ({ key: p.entry.id, name: p.mealName, text: p.name })),
    ],
    value: kcal ? fmt0(kcal) : NO_VALUE,
    of: fmt0(goal),
  };
}
