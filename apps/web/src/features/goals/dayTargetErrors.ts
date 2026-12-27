import type { DayTarget } from '@ft/shared';
import { LIMITS, rangeError } from '@/lib/limits';

type DayTargetInput = { [K in keyof DayTarget]: number | null };

const LABELS: Record<keyof DayTarget, string> = {
  kcal: 'Kalorien',
  proteinG: 'Protein',
  carbsG: 'Kohlenh.',
  fatG: 'Fett',
};

/** The error line of every calorie and macro field of a day, null where the value is fine or empty. */
export function dayTargetErrors(day: DayTargetInput): Record<keyof DayTarget, string | null> {
  return {
    kcal: rangeError(day.kcal, LIMITS.kcal, 'kcal'),
    proteinG: rangeError(day.proteinG, LIMITS.proteinG, 'g'),
    carbsG: rangeError(day.carbsG, LIMITS.carbsG, 'g'),
    fatG: rangeError(day.fatG, LIMITS.fatG, 'g'),
  };
}

/** The first of these errors with its field ("Protein zwischen 0 und 2.000 g"), null for a valid day. */
export function firstDayTargetError(day: DayTargetInput): string | null {
  const errors = dayTargetErrors(day);
  const key = (Object.keys(LABELS) as (keyof DayTarget)[]).find((k) => errors[k] !== null);
  return key ? `${LABELS[key]} ${errors[key]!.replace('Zwischen', 'zwischen')}` : null;
}
