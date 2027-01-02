import {
  bmi,
  bodyProfile,
  goalSinceOf,
  SETTINGS_ID,
  targetFromExpenditure,
  tdee,
  weeklyRateForGoal,
  weightForDay,
  type GoalKind,
  type ISODate,
} from '@ft/shared';
import { changing } from '@/db/change';
import type { Change, UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS, saveSettings } from '@/db/settings';
import { applyTargetKcal } from '@/features/goals/applyTargetKcal';

/**
 * The goal chosen on the desktop page applies from today on: its kind, its weekly rate and the kcal target in one
 * transaction, so one "Rückgängig" takes all back. The target is that of the onboarding (the measured expenditure, before
 * there is one the formula of the profile; `kcalTarget` with its limits), written like the suggestion of "Bedarf am Tag"
 * (`applyTargetKcal`: weekdays keep their pattern, macros follow the plan). Without goals so far, or without the weight or
 * profile the target needs, only the kind is saved, as on the page "Profil"; `kcal` is null then.
 */
export async function chooseGoal(
  db: UserDb,
  {
    goalKind,
    today,
    expenditureKcal,
  }: { goalKind: GoalKind; today: ISODate; expenditureKcal: number | null },
): Promise<{ change: Change; kcal: number | null }> {
  let kcal: number | null = null;
  const change = await changing(db, [db.settings, db.goals, db.weightEntries], async () => {
    const settings = { ...DEFAULT_SETTINGS, ...(await db.settings.get(SETTINGS_ID)) };
    const goals = await db.goals.filter((g) => !g.deleted).toArray();
    const weights = await db.weightEntries.filter((w) => !w.deleted).toArray();
    const weightKg = weightForDay(weights, today) ?? null;
    const weeklyRateKg = weightKg === null ? settings.weeklyRateKg : weeklyRateForGoal(goalKind, weightKg);
    await saveSettings(db, { goalKind, weeklyRateKg, ...goalSinceOf(settings, goalKind, today) });
    const profile = bodyProfile(settings, weightKg, today);
    const need = expenditureKcal ?? (profile && tdee(profile, settings.activityLevel));
    if (goals.length === 0 || weightKg === null || need === null) return;
    kcal = targetFromExpenditure(need, weeklyRateKg, {
      sex: settings.sex,
      bmi: settings.heightCm === null ? null : bmi(weightKg, settings.heightCm),
    });
    await applyTargetKcal(db, { kcal, weightKg, settings, goals, today });
  });
  return { change, kcal };
}
