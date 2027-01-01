import type { ISODate } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { Callout } from '@/components/Callout';
import { IconGoal } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { RecalcGoalCard } from '@/features/goals/RecalcGoalCard';
import { useGoals } from '@/hooks/data';
import { showsWeekReview, WeekReviewCard } from './WeekReviewCard';

/** Without a goal the diary says so, with the way to set one up. */
export function NoGoalsNotice() {
  const goals = useGoals();
  if (!goals || goals.length > 0) return null;
  return (
    <Callout
      className="mb-4"
      icon={<IconGoal className="text-primary" />}
      actions={
        <Button asChild>
          <Link to="/onboarding">Ziele einrichten</Link>
        </Button>
      }
    >
      Noch keine Ziele
    </Callout>
  );
}

/** What the diary offers at the top of a day, each hidden with its X. */
export function DiaryOffers({ date, today }: { date: ISODate; today: ISODate }) {
  return (
    <>
      {/* Monday only: last week in three numbers, hidden with X until the next Monday. */}
      {showsWeekReview(date, today) && <WeekReviewCard today={today} />}
      {/* Set up before the four goals: offer the new calculation once (X hides it). */}
      {date === today && <RecalcGoalCard today={today} />}
    </>
  );
}
