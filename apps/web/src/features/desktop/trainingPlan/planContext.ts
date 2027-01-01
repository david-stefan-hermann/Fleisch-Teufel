/** The plan shown and its finished sessions, for the names and windows of exercises inside the sheet. */
import type { TrainingPlan } from '@ft/shared';
import { createContext, useContext } from 'react';
import type { PlanSessions } from '@/hooks/trainingPlan';

export interface PlanContextValue {
  plan: TrainingPlan;
  past: PlanSessions['past'];
}

export const PlanContext = createContext<PlanContextValue | null>(null);
export const usePlanContext = () => useContext(PlanContext);

/** The first exercise of that name in the plan. */
export const exerciseNamed = (plan: TrainingPlan | undefined, name: string) =>
  plan?.units.flatMap((u) => u.exercises).find((e) => e.name === name);
