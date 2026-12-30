import type { DayTarget } from '@ft/shared';
import { LIMITS, rangeError } from '@/lib/limits';

/** A day as its fields hold it: an empty field is null and never saved. */
export type DayTargetInput = { [K in keyof DayTarget]: number | null };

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

export function isDayTarget(day: DayTargetInput): day is DayTarget {
  return Object.values(day).every((v) => v !== null);
}

/**
 * The first field that keeps a day from being saved, with its error ("Protein zwischen 0 und 2.000 g") or as
 * missing ("Protein fehlt"), null for a day that can be saved.
 */
export function firstDayTargetError(day: DayTargetInput): string | null {
  const errors = dayTargetErrors(day);
  const key = (Object.keys(LABELS) as (keyof DayTarget)[]).find((k) => day[k] === null || errors[k] !== null);
  return key ? `${LABELS[key]} ${errors[key]?.replace('Zwischen', 'zwischen') ?? 'fehlt'}` : null;
}
