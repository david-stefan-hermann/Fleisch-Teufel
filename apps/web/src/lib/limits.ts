import { dayTargetSchema, microTargetsSchema, settingsSchema, weightEntrySchema } from '@ft/shared';
import { fmt1 } from '@/lib/format';

export interface Limits {
  min: number;
  max: number;
}

const limitsOf = (schema: { minValue: number | null; maxValue: number | null }): Limits => ({
  min: schema.minValue ?? -Infinity,
  max: schema.maxValue ?? Infinity,
});

/**
 * What the stored records accept, read from their schemas: a form that checks against these never
 * runs into a refused save, whose toast cannot name the field.
 */
export const LIMITS = {
  heightCm: limitsOf(settingsSchema.shape.heightCm.unwrap()),
  targetWeightKg: limitsOf(settingsSchema.shape.targetWeightKg.unwrap()),
  glucoseLowMmol: limitsOf(settingsSchema.shape.glucoseLowMmol.unwrap().unwrap()),
  glucoseHighMmol: limitsOf(settingsSchema.shape.glucoseHighMmol.unwrap().unwrap()),
  /** A measured body weight (weight entry, onboarding). */
  weightKg: limitsOf(weightEntrySchema.shape.kg),
  kcal: limitsOf(dayTargetSchema.shape.kcal),
  proteinG: limitsOf(dayTargetSchema.shape.proteinG),
  carbsG: limitsOf(dayTargetSchema.shape.carbsG),
  fatG: limitsOf(dayTargetSchema.shape.fatG),
  /** Every nutrient target of a goal. */
  micro: limitsOf(microTargetsSchema.valueType.unwrap()),
} as const;

/** The line under a field whose value is out of range ("Zwischen 50 und 272 cm"); null for a good or empty one. */
export function rangeError(value: number | null, { min, max }: Limits, unit: string): string | null {
  return value !== null && (value < min || value > max)
    ? `Zwischen ${fmt1(min)} und ${fmt1(max)} ${unit}`
    : null;
}
