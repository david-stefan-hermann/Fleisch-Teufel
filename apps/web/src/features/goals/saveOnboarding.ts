import {
  dayId,
  goalForDate,
  goalSinceOf,
  SETTINGS_ID,
  uniformWeek,
  weeklyRateForGoal,
  type DayTarget,
  type GoalKind,
  type Settings,
} from '@ft/shared';
import type { Change, UserDb } from '@/db/dexie';
import { saveSettings } from '@/db/settings';
import { writeWeight, type WeightWrite } from '@/db/weights';
import { saveRecord, trackChange } from '@/db/write';

/**
 * Persists the onboarding result in one transaction: profile (the goal with its weekly rate at this
 * weight), weight and a goal valid from today. The settings get only the fields the calculator asked
 * about (`saveSettings`), so what another device changed meanwhile (meal names, poses, creatine
 * phases, start of the day) stays. Running the calculator again keeps what it did not ask about: a
 * weight that is only the prefilled last entry is not written as today's measurement, and the
 * micronutrient targets of the goal valid so far carry over. Returns the weight it wrote (null: none) and,
 * when the calculator ran before, everything it wrote for the way back (`undoChange`): the first run has none, it
 * would lead back into the calculator.
 */
export async function saveOnboarding(
  db: UserDb,
  input: {
    profile: Pick<
      Settings,
      'sex' | 'birthDate' | 'heightCm' | 'activityLevel' | 'targetWeightKg' | 'macroPlan'
    > & {
      goalKind: GoalKind;
    };
    weightKg: number;
    target: DayTarget;
    today: string;
  },
): Promise<{ weight: WeightWrite | null; change: Change | null }> {
  const { profile, weightKg, target, today } = input;
  return db.transaction('rw', [db.settings, db.weightEntries, db.goals, db.outbox], async () => {
    const change = trackChange();
    const prev = await db.settings.get(SETTINGS_ID);
    await saveSettings(db, {
      ...profile,
      ...goalSinceOf(prev, profile.goalKind, today),
      weeklyRateKg: weeklyRateForGoal(profile.goalKind, weightKg),
      onboardedAt: prev?.onboardedAt ?? Date.now(),
    });
    const todays = await db.weightEntries.get(dayId.weight(today));
    const latest = (await db.weightEntries.filter((w) => !w.deleted).sortBy('date')).at(-1);
    const known = todays && !todays.deleted ? todays.kg : latest?.kg;
    const weight = known !== weightKg ? await writeWeight(db, today, weightKg) : null;
    const current = goalForDate(await db.goals.toArray(), today);
    await saveRecord(db, 'goals', {
      id: dayId.goal(today),
      validFrom: today,
      days: uniformWeek(target),
      micros: current?.micros ?? {},
    });
    return { weight, change: prev?.onboardedAt ? change : null };
  });
}
