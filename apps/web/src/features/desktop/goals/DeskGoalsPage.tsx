import { averageGoalDay, goalForDate, weightForDay } from '@ft/shared';
import { useCallback, useRef } from 'react';
import { Callout } from '@/components/Callout';
import { DashGrid } from '@/components/desktop/DashGrid';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { IconGoal } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { DeskGate, useDesk } from '../data/deskData';
import { PhoneCard, type PhoneCardApi } from '../frame/PhoneCard';
import { useShell } from '../frame/shellContext';
import { BodyCard } from './BodyCard';
import { EffectCard } from './EffectCard';
import { NeedCard } from './NeedCard';
import { NeedChart } from './NeedChart';
import { SimulationCard } from './SimulationCard';

/** The form of the app in two columns: the days with their calories and nutrients, beside them the macro split. */
const GOALS_FORM =
  '@min-[60rem]:grid-cols-2! @min-[60rem]:grid-rows-[auto_auto_1fr] @min-[60rem]:[&>section:nth-of-type(3)]:col-start-2 @min-[60rem]:[&>section:nth-of-type(3)]:row-span-3 @min-[60rem]:[&>section:nth-of-type(3)]:row-start-1 @min-[60rem]:[&>section:nth-of-type(3)]:self-stretch @min-[60rem]:[&>section:nth-of-type(3)]:border-t-0! @min-[60rem]:[&>section:nth-of-type(3)]:border-l!';

/**
 * Body and goal (applies at once, with the calories) beside what a rate would mean; calories and macros in the app's own
 * form; the need with its course and what the goals did so far.
 */
export function DeskGoalsPage() {
  return (
    <DesktopPage title="Bedarf und Ziele" period="single">
      <DeskGate>
        <Content />
      </DeskGate>
    </DesktopPage>
  );
}

function Content() {
  const desk = useDesk();
  const { openPhone } = useShell();
  const form = useRef<PhoneCardApi>(null);
  const settle = useCallback(async () => (await form.current?.settle()) ?? true, []);
  const kg = weightForDay(desk.weights, desk.today) ?? null;
  const goal = goalForDate(desk.goals, desk.today);
  const goalKcal = goal ? averageGoalDay(goal).kcal : null;
  return (
    <DashGrid>
      {!goal && (
        <Callout
          className="col-span-12"
          icon={<IconGoal className="text-primary" />}
          actions={<Button onClick={() => openPhone({ to: '/onboarding' })}>Ziele einrichten</Button>}
        >
          Noch keine Ziele
        </Callout>
      )}
      <BodyCard kg={kg} settle={settle} />
      <SimulationCard kg={kg} goalKcal={goalKcal} />
      <PhoneCard ref={form} title="Ziele setzen" target={{ to: '/goals' }} span={12} layout={GOALS_FORM} />
      <div className="col-span-12 flex flex-col gap-[var(--page-gap)] @min-[60rem]:col-span-7">
        <NeedCard kg={kg} goalKcal={goalKcal} settle={settle} />
        <EffectCard />
      </div>
      <NeedChart />
    </DashGrid>
  );
}
