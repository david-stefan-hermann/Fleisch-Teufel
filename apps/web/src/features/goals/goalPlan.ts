import { GOALS, planFromPreset, type GoalKind, type MacroPlan, type Settings, type Sex } from '@ft/shared';

/** The plan a goal starts with; a stored plan of its own (custom, low carb) stays. */
export function initialPlan(settings: Settings, kind: GoalKind, known: boolean): MacroPlan {
  const p = settings.macroPlan;
  if (known && p && (p.preset === 'custom' || p.preset === 'low_carb')) return p;
  return planFromPreset(GOALS[kind].preset);
}

/** The two options of the sex for the BMR formula (onboarding, profile). */
export const SEX_OPTIONS = [
  { value: 'male', label: 'Männlich' },
  { value: 'female', label: 'Weiblich' },
] as const satisfies readonly { value: Sex; label: string }[];
