import { FooterRow } from '@/components/tappable';
import {
  averageGoalDay,
  bodyProfile,
  calorieGoal,
  goalForDate,
  goalKindOf,
  macrosForPlan,
  weeklyRateForGoal,
  type ISODate,
  type Settings,
} from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconClose } from '@/components/icons';
import { useDb } from '@/app/session';
import { Footnote } from '@/components/Footnote';
import { Section, SectionBody } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Button } from '@/components/ui/button';
import { useCurrentWeight, useGoals, useSettings } from '@/hooks/data';
import { useExpenditure } from '@/hooks/useExpenditure';
import { fmt0, NO_VALUE } from '@/lib/format';
import { holdFooter } from '@/features/more/creatine';
import { initialPlan } from './goalPlan';
import { suggestionWait } from './suggestionWait';

const DISMISS_KEY = 'goalRecalc.dismissed';

/**
 * "Neue Bedarfsrechnung" once in today's diary for people who set up their goal before the four
 * goals existed (`goalKind` null): the current target next to the one the new calculation gives,
 * and a link to run it. While "Bedarf am Tag" may suggest no target (`suggestionWait`), this card names no
 * new one either and says when it comes. X hides it on this device; finishing the onboarding sets
 * `goalKind`, which hides it on every device. Nothing changes by itself.
 */
export function RecalcGoalCard({ today }: { today: ISODate }) {
  const db = useDb();
  const settings = useSettings();
  const dismissed = useLiveQuery(async () => (await db.kv.get(DISMISS_KEY))?.value === true, [db]);
  if (!settings || dismissed !== false) return null;
  if (settings.onboardedAt === null || settings.goalKind !== null) return null;
  // Only now: the measured expenditure reads the whole diary since the first weigh-in.
  return <RecalcGoal today={today} settings={settings} />;
}

function RecalcGoal({ today, settings }: { today: ISODate; settings: Settings }) {
  const db = useDb();
  const goals = useGoals();
  const weight = useCurrentWeight(today);
  const expenditure = useExpenditure(today);
  if (!goals || expenditure === undefined) return null;

  const goal = goalForDate(goals, today);
  const current = goal ? averageGoalDay(goal) : null;
  const profile = bodyProfile(settings, weight, today);
  const kind = goalKindOf(settings);
  const wait = profile ? suggestionWait(expenditure, today) : null;
  const next =
    profile && weight !== undefined && !wait
      ? (() => {
          const g = calorieGoal(profile, settings.activityLevel, weeklyRateForGoal(kind, weight), {
            expenditureKcal: expenditure.estimate?.kcal ?? null,
          });
          return macrosForPlan(g.kcal, weight, initialPlan(settings, kind, true));
        })()
      : null;
  // A creatine phase that has not settled yet is named under the line.
  const held = wait ? expenditure.hold : null;

  return (
    <Section
      title="Neue Bedarfsrechnung"
      action={
        <Button
          variant="ghost"
          size="icon"
          aria-label="Neue Bedarfsrechnung ausblenden"
          onClick={() => void db.kv.put({ key: DISMISS_KEY, value: true })}
        >
          <IconClose aria-hidden />
        </Button>
      }
    >
      {(current || next || wait) && (
        <SectionBody>
          {(current || next) && (
            <StatGrid columns={2}>
              <GoalStat label="Bisher" goal={current} />
              <GoalStat label="Neu" goal={next} tone="primary" />
            </StatGrid>
          )}
          {wait && <Footnote>{wait}</Footnote>}
          {held && <Footnote>{holdFooter(held, today)}</Footnote>}
        </SectionBody>
      )}
      <FooterRow asChild icon="right">
        <Link to="/onboarding">
          <span>Ziel neu berechnen</span>
        </Link>
      </FooterRow>
    </Section>
  );
}

/** One goal: kcal as the figure, protein under it. */
function GoalStat({
  label,
  goal,
  tone,
}: {
  label: string;
  goal: { kcal: number; proteinG: number } | null;
  tone?: 'primary';
}) {
  return (
    <Stat
      align="start"
      label={label}
      value={goal ? fmt0(goal.kcal) : NO_VALUE}
      unit={goal ? 'kcal' : undefined}
      sub={goal ? `${fmt0(goal.proteinG)} g Eiweiß` : undefined}
      tone={goal ? tone : undefined}
    />
  );
}
