/** Trainingsplan: the better spreadsheet with its order of units and clock, and the plan behind it. */
import type { TrainingPlan } from '@ft/shared';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { StepTabs } from '@/components/desktop/StepTabs';
import { IconTrainingPlan } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Button } from '@/components/ui/button';
import * as tp from '@/db/trainingPlan';
import { usePlanSessions, useTrainingPlans } from '@/hooks/trainingPlan';
import { useInTurn } from '@/hooks/useInTurn';
import { useStored } from '@/lib/deskStore';
import { today as appToday } from '@/lib/day';
import { notifyChanged } from '@/lib/notifyChanged';
import { ClockBar } from './ClockBar';
import { NEW_PLAN, PlanMenu } from './PlanMenu';
import { PlanContext } from './planContext';
import { PlanView } from './PlanView';
import { SheetTable } from './SheetTable';
import { buildSteps, shownTab } from './sheetModel';
import { unitTrail, viewTrail } from './state';
import type { InTurn } from './useSetWrites';

export function TrainingPlanPage() {
  const db = useDb();
  const inTurn = useInTurn();
  const plans = useTrainingPlans();
  const [active, setActive] = useStored('desk.trainingPlan.active', '');
  const [renaming, setRenaming] = useState(false);

  const addPlan = () =>
    void inTurn(async () => {
      const { change, planId } = await tp.createPlan(db, NEW_PLAN);
      setActive(planId);
      viewTrail.set('plan');
      setRenaming(true);
      notifyChanged(db, 'Plan', change, { message: 'Plan angelegt' });
    });

  if (!plans) return <DesktopPage title="Trainingsplan">{null}</DesktopPage>;
  const plan = plans.find((p) => p.id === active) ?? plans[0];
  if (!plan)
    return (
      <DesktopPage title="Trainingsplan">
        <EmptyState icon={<IconTrainingPlan />} title="Noch kein Plan">
          <Button onClick={addPlan}>Neuer Plan</Button>
        </EmptyState>
      </DesktopPage>
    );
  return (
    <PlanShown
      plans={plans}
      plan={plan}
      inTurn={inTurn}
      renaming={renaming}
      onRenaming={setRenaming}
      onActive={setActive}
      onNew={addPlan}
    />
  );
}

function PlanShown(props: {
  plans: readonly TrainingPlan[];
  plan: TrainingPlan;
  inTurn: InTurn;
  renaming: boolean;
  onRenaming: (renaming: boolean) => void;
  onActive: (planId: string) => void;
  onNew: () => void;
}) {
  const { plan, inTurn } = props;
  const view = viewTrail.use();
  const chosen = unitTrail.use();
  const today = appToday();
  const stored = usePlanSessions(plan.id);
  // While another plan is read the one before stays.
  const sessions = stored?.planId === plan.id ? stored : undefined;
  const { steps, suggested } = buildSteps(plan, sessions?.past.map((p) => p.session) ?? [], today);
  const unit = shownTab(plan, suggested, chosen, today);
  const training = view === 'training' && sessions && unit;
  const value = steps.find((s) => 'unitId' in s && s.unitId === unit?.id)?.id ?? '';
  const choose = (unitId: string, how: 'pick' | 'step' = 'pick') => unitTrail.set(`${today}:${unitId}`, how);

  return (
    <DesktopPage
      title="Trainingsplan"
      controls={
        <div className="flex items-center gap-3">
          <div className="flex w-56 items-center">
            <PlanMenu {...props} />
          </div>
          <RangeSwitch
            label="Ansicht"
            className="w-48"
            options={[
              { value: 'training', label: 'Training' },
              { value: 'plan', label: 'Plan' },
            ]}
            value={view}
            onChange={(next) => viewTrail.set(next)}
          />
        </div>
      }
      toolbar={
        training ? (
          <div className="flex h-11.5 w-full items-center justify-between gap-4">
            <StepTabs
              label="Ablauf"
              steps={steps}
              value={value}
              onChange={(id) => {
                const step = steps.find((s) => s.id === id);
                if (step && 'unitId' in step) choose(step.unitId);
              }}
            />
            <ClockBar
              key={unit.id}
              plan={plan}
              unit={unit}
              sessions={sessions}
              today={today}
              inTurn={inTurn}
              onFinished={() => choose(unit.id, 'step')}
            />
          </div>
        ) : undefined
      }
    >
      {/* A plan without units has only its view "Plan" to show. */}
      {(view === 'plan' || !plan.units.length) && <PlanView key={plan.id} plan={plan} />}
      {/* Full of ticks down to its end: the assistant puts itself aside, as on the shopping list. */}
      {training && (
        <div data-ai-avoid="">
          <PlanContext.Provider value={{ plan, past: sessions.past }}>
            <SheetTable
              key={`${plan.id}:${unit.id}`}
              plan={plan}
              unit={unit}
              sessions={sessions}
              today={today}
              inTurn={inTurn}
            />
          </PlanContext.Provider>
        </div>
      )}
    </DesktopPage>
  );
}
