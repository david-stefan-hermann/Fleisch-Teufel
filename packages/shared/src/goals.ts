import { weekdayIndex, type ISODate } from './dates.js';
import { KCAL_PER_G, MICRO_NUTRIENTS, N, type MicroKey } from './nutrients.js';
import { gramsForEnergyShare, round } from './nutrition.js';
import type { Goal, DayTarget } from './schemas.js';

/**
 * Micronutrient guidance shown on the nutrient card (feature #7). Defaults follow the
 * Deutsche Gesellschaft für Ernährung (DGE):
 * - Fibre: at least 30 g/day (DGE reference value for adults, 2015/2021).
 * - Salt: at most 6 g/day (DGE position 2016, "Speisesalzzufuhr in Deutschland").
 * - Sugar: the DGE/WHO limit (free sugars < 10 % of energy) is about added sugars, which the data
 *   does not separate from the sugar of milk and fruit (BLS and labels list total sugar). The
 *   default is therefore an orientation for total sugar, with the limit as its source; the UI
 *   shows it as a soft maximum.
 * - Saturated fatty acids: at most 10 % of energy (DGE reference values for fat, 2015).
 * `kind` tells the UI whether the value is a minimum to reach or a maximum to stay below.
 */
export const MICRO_DEFAULTS: Record<
  MicroKey,
  { kind: 'min' | 'max'; grams?: number; energyPct?: number; source: string }
> = {
  [N.fiber]: { kind: 'min', grams: 30, source: 'DGE-Referenzwert: mind. 30 g/Tag' },
  [N.salt]: { kind: 'max', grams: 6, source: 'DGE: max. 6 g Speisesalz/Tag' },
  [N.sugar]: {
    kind: 'max',
    energyPct: 10,
    source:
      'Orientierung Gesamtzucker; DGE/WHO: freie Zucker < 10 % der Energie (Milch- und Fruchtzucker zählen dort nicht)',
  },
  [N.satFat]: { kind: 'max', energyPct: 10, source: 'DGE: gesättigte Fettsäuren max. 10 % der Energie' },
};

export interface ResolvedTargets extends DayTarget {
  goalId: string | null;
  micros: Record<MicroKey, { grams: number; kind: 'min' | 'max'; custom: boolean }>;
}

export const FALLBACK_TARGET: DayTarget = { kcal: 2000, proteinG: 120, fatG: 67, carbsG: 225 };

/** Goal valid on `date`: the one with the latest `validFrom` ≤ date (history keeps old days correct). */
export function goalForDate(goals: readonly Goal[], date: ISODate): Goal | undefined {
  let best: Goal | undefined;
  for (const g of goals) {
    if (g.deleted || g.validFrom > date) continue;
    if (!best || g.validFrom > best.validFrom) best = g;
  }
  // Before the first goal ever: use the earliest one rather than nothing.
  if (!best) {
    for (const g of goals) {
      if (g.deleted) continue;
      if (!best || g.validFrom < best.validFrom) best = g;
    }
  }
  return best;
}

export function microTarget(key: MicroKey, kcal: number, custom?: number | null): number {
  if (custom !== undefined && custom !== null) return custom;
  const d = MICRO_DEFAULTS[key];
  if (d.grams !== undefined) return d.grams;
  const kcalPerGram = key === N.satFat ? KCAL_PER_G.fat : KCAL_PER_G.carbs;
  return Math.round(gramsForEnergyShare(kcal, d.energyPct ?? 0, kcalPerGram));
}

/** The kcal goal of a day alone (`targetsForDate` without the micronutrients: for many days at once). */
export function kcalGoalForDate(
  goals: readonly Goal[],
  date: ISODate,
): { kcal: number; goalId: string | null } {
  const goal = goalForDate(goals, date);
  return { kcal: (goal?.days[weekdayIndex(date)] ?? FALLBACK_TARGET).kcal, goalId: goal?.id ?? null };
}

/** Targets for a date: weekday-specific macro grams plus micronutrient targets. */
export function targetsForDate(goals: readonly Goal[], date: ISODate): ResolvedTargets {
  const goal = goalForDate(goals, date);
  const day = goal?.days[weekdayIndex(date)] ?? FALLBACK_TARGET;
  const micros = {} as ResolvedTargets['micros'];
  for (const key of MICRO_NUTRIENTS) {
    const custom = goal?.micros?.[key] ?? null;
    micros[key] = {
      grams: microTarget(key, day.kcal, custom),
      kind: MICRO_DEFAULTS[key].kind,
      custom: custom !== null,
    };
  }
  return { ...day, goalId: goal?.id ?? null, micros };
}

/** The micronutrient targets averaged over `dates`, which must not be empty: an average day is measured at them. */
export function averageMicroTargets(
  goals: readonly Goal[],
  dates: readonly ISODate[],
): ResolvedTargets['micros'] {
  const days = dates.map((date) => targetsForDate(goals, date).micros);
  const micros = {} as ResolvedTargets['micros'];
  for (const key of MICRO_NUTRIENTS)
    micros[key] = {
      grams: round(days.reduce((s, m) => s + m[key].grams, 0) / days.length, 2),
      kind: MICRO_DEFAULTS[key].kind,
      custom: days.some((m) => m[key].custom),
    };
  return micros;
}

/** The average day of a goal: with targets per weekday no single day stands for it. */
export function averageGoalDay(goal: Pick<Goal, 'days'>): Pick<DayTarget, 'kcal' | 'proteinG'> {
  const mean = (key: 'kcal' | 'proteinG') =>
    Math.round(goal.days.reduce((s, d) => s + d[key], 0) / goal.days.length);
  return { kcal: mean('kcal'), proteinG: mean('proteinG') };
}

/** Same target for all seven weekdays. Also takes a day a form is still editing (empty fields are null). */
export function uniformWeek<T extends Record<keyof DayTarget, number | null>>(target: T): T[] {
  return Array.from({ length: 7 }, () => ({ ...target }));
}
