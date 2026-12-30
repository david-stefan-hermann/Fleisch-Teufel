import {
  addDays,
  dailyRows,
  isBlocked,
  isLosing,
  startOfWeek,
  weekdayIndex,
  weekSummary,
  type ISODate,
} from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconClose } from '@/components/icons';
import { FooterRow } from '@/components/tappable';
import { useDb } from '@/app/session';
import { Section, SectionBody } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { mealRecordsFor } from '@/db/diaryMeals';
import { Button } from '@/components/ui/button';
import { useSettings } from '@/hooks/data';
import { fmt0, fmt2, NO_VALUE } from '@/lib/format';

const DISMISS_KEY = 'weekReview.dismissed';

/** Whether the card belongs on this diary day: today, and today is a Monday. */
export function showsWeekReview(date: ISODate, today: ISODate): boolean {
  return date === today && weekdayIndex(today) === 0;
}

/**
 * "Letzte Woche" at the top of Monday's diary: average kcal against the budget, average protein,
 * weight trend and how many days were complete, one line each, without a verdict. Tapping opens the
 * week in the reports; X hides it until next Monday. The diary stays the start page.
 */
export function WeekReviewCard({ today }: { today: ISODate }) {
  const db = useDb();
  const settings = useSettings();
  const monday = startOfWeek(addDays(today, -7));
  const sunday = addDays(monday, 6);
  const data = useLiveQuery(async () => {
    const dismissed = (await db.kv.get(DISMISS_KEY))?.value;
    if (dismissed === startOfWeek(today)) return { dismissed: true as const };
    const [entries, exercises, notes, weights, goals] = await Promise.all([
      db.foodEntries
        .where('date')
        .between(monday, sunday, true, true)
        .filter((e) => !e.deleted)
        .toArray(),
      db.exerciseEntries
        .where('date')
        .between(monday, sunday, true, true)
        .filter((e) => !e.deleted)
        .toArray(),
      db.dayNotes
        .where('date')
        .between(monday, sunday, true, true)
        .filter((n) => !n.deleted)
        .toArray(),
      db.weightEntries.filter((w) => !w.deleted).toArray(),
      db.goals.filter((g) => !g.deleted).toArray(),
    ]);
    const diaryMeals = await mealRecordsFor(db, monday, sunday, entries);
    const rows = dailyRows({
      from: monday,
      to: sunday,
      entries,
      diaryMeals,
      exercises,
      weights,
      goals,
      notes,
    });
    return { dismissed: false as const, rows, weights };
  }, [db, monday, sunday, today]);
  if (!data || data.dismissed || !settings) return null;
  const s = weekSummary(data.rows, data.weights, {
    creditExercise: settings.addExerciseCalories,
    creditSteps: settings.addStepsCalories !== false,
    losing: isLosing(settings),
    today,
    phases: settings.waterPhases ?? [],
  });
  if (s.loggedDays === 0) return null;
  const phaseLeftOut = data.rows.some((r) => isBlocked(settings.waterPhases ?? [], r.date));
  return (
    <Section
      title="Letzte Woche"
      action={
        <Button
          variant="ghost"
          size="icon"
          aria-label="Wochenrückblick ausblenden"
          onClick={() => void db.kv.put({ key: DISMISS_KEY, value: startOfWeek(today) })}
        >
          <IconClose aria-hidden />
        </Button>
      }
    >
      <SectionBody>
        <StatGrid columns={3}>
          <Stat
            label="Ø kcal"
            value={s.avgKcal === null ? NO_VALUE : fmt0(s.avgKcal)}
            sub={`Budget Ø ${s.avgBudgetKcal === null ? NO_VALUE : fmt0(s.avgBudgetKcal)}`}
          />
          <Stat
            label="Ø Protein"
            value={s.avgProteinG === null ? NO_VALUE : fmt0(s.avgProteinG)}
            unit={s.avgProteinG === null ? undefined : 'g'}
            sub={`Ziel ${s.avgProteinTargetG === null ? NO_VALUE : `${fmt0(s.avgProteinTargetG)} g`}`}
          />
          <Stat
            label="Veränderung"
            value={
              s.weightDeltaKg === null
                ? NO_VALUE
                : `${s.weightDeltaKg > 0 ? '+' : ''}${fmt2(s.weightDeltaKg)}`
            }
            unit={s.weightDeltaKg === null ? undefined : 'kg'}
            sub={[
              s.weighIns === 0 ? 'nicht gewogen' : `${fmt0(s.weighIns)}× gewogen`,
              phaseLeftOut && 'ohne Kreatin',
            ]}
          />
        </StatGrid>
      </SectionBody>
      <FooterRow icon="right" asChild>
        <Link to="/reports" search={{ range: 'week', end: sunday }}>
          <span>
            {fmt0(s.completeDays)} von 7 Tagen vollständig erfasst
            {s.loggedDays > s.completeDays ? `, ${fmt0(s.loggedDays - s.completeDays)} nur zum Teil` : ''}
          </span>
        </Link>
      </FooterRow>
    </Section>
  );
}
