/** The measures of the desktop pages in one place: name, unit, colour, value of a day. */
import { addDays, eatenAtOf, N, type DailyRow, type ISODate } from '@ft/shared';
import { fmt0, fmt1 } from '@/lib/format';
import {
  foodHours,
  trainingHours,
  type GrainSource,
  type HourSource,
  type SeriesValues,
} from '@/components/desktop/grain';
import type { DeskData } from '../data/buildDeskData';
import { fmtNutrient, nutrientDef, targetOf, type NutrientDef } from './nutrients';

export type MeasureGroup = 'Körper' | 'Essen' | 'Nährstoffe' | 'Bewegung';
export interface Measure {
  key: string;
  group: MeasureGroup;
  label: string;
  unit: string;
  /** Measures of the same scale share an axis in a chart. */
  scale: string;
  /** Related ones have the same colour (sugar and carbs): they always stand in panels of their own or named. */
  color: string;
  /** Stronger as a line than as columns (kcal). */
  ink?: string;
  /** `flow` columns from zero, `level` a line (weight). */
  kind: 'flow' | 'level';
  /** The value counts only on counted days (`DeskData.isComplete`). */
  intake: boolean;
  of: (desk: DeskData, r: DailyRow) => number | null;
  /**
   * Values per hour, where there is a time of day (food, training). `asEaten`: what was eaten in the night after a day
   * at its real hour; else in the last hour of the day, where the axis of the day ends.
   */
  hours?: (desk: DeskData, asEaten?: boolean) => HourSource;
  format: (v: number) => string;
}

const food =
  (code: string) =>
  (desk: DeskData, r: DailyRow): number | null =>
    r.logged ? desk.nutrientOf(r, code) : null;
/** Entries carry the meal the diary shows them in: older ones have no `diaryMealId` of their own. */
const mealHours =
  (code: string) =>
  (desk: DeskData, asEaten = false): HourSource =>
    foodHours(code, {
      entriesOf: (day) =>
        desk
          .mealsOf(day)
          .flatMap((m) => m.entries.map((e) => (e.diaryMealId === m.id ? e : { ...e, diaryMealId: m.id }))),
      mealsOf: (day) =>
        desk
          .mealsOf(day)
          .map((m) => ({ id: m.id, eatenAt: m.night && !asEaten ? eatenAtOf(day, 23, 59) : m.eatenAt })),
    });
const nutrient = (
  key: string,
  label: string,
  color: string,
  own?: { scale: string; format: (v: number) => string; unit?: string },
): Measure => ({
  key,
  group: 'Nährstoffe',
  label,
  unit: own?.unit ?? 'g',
  scale: own?.scale ?? 'g',
  color,
  kind: 'flow',
  intake: true,
  of: food(key),
  hours: mealHours(key),
  format: own?.format ?? fmt0,
});

export const MEASURES: readonly Measure[] = [
  {
    key: 'weight',
    group: 'Körper',
    label: 'Gewicht',
    unit: 'kg',
    scale: 'kg',
    color: 'var(--foreground)',
    kind: 'level',
    intake: false,
    of: (desk, r) => desk.trendOn(r.date),
    format: fmt1,
  },
  {
    key: 'kcal',
    group: 'Essen',
    label: 'Kalorien',
    unit: 'kcal',
    scale: 'kcal',
    color: 'var(--bar-neutral)',
    ink: 'var(--foreground)',
    kind: 'flow',
    intake: true,
    of: food(N.kcal),
    hours: mealHours(N.kcal),
    format: fmt0,
  },
  {
    key: 'meals',
    group: 'Essen',
    label: 'Anzahl Mahlzeiten',
    unit: '',
    scale: 'meals',
    color: 'var(--bar-neutral)',
    kind: 'flow',
    intake: true,
    of: (_, r) => (r.logged ? r.mealsLogged : null),
    format: fmt1,
  },
  nutrient(N.protein, 'Protein', 'var(--protein)'),
  nutrient(N.carbs, 'Kohlenhydrate', 'var(--carbs)'),
  nutrient(N.sugar, 'Zucker', 'var(--carbs)'),
  nutrient(N.fiber, 'Ballaststoffe', 'var(--carbs)'),
  nutrient(N.fat, 'Fett', 'var(--fat)'),
  nutrient(N.satFat, 'Gesättigte Fettsäuren', 'var(--fat)'),
  nutrient(N.salt, 'Salz', 'var(--bar-neutral)', { scale: 'salt', format: fmt1 }),
  {
    key: 'training',
    group: 'Bewegung',
    label: 'Training',
    unit: 'Min.',
    scale: 'min',
    color: 'var(--exercise)',
    kind: 'flow',
    intake: false,
    of: (_, r) => r.exerciseMinutes,
    hours: (desk) => trainingHours('minutes', null, desk),
    format: fmt0,
  },
  {
    key: 'steps',
    group: 'Bewegung',
    label: 'Schritte',
    unit: '',
    scale: 'steps',
    color: 'var(--exercise)',
    kind: 'flow',
    intake: false,
    of: (_, r) => r.steps,
    format: fmt0,
  },
];
export const measureOf = (key: string) => MEASURES.find((m) => m.key === key)!;
export const GROUPS: readonly MeasureGroup[] = ['Körper', 'Essen', 'Nährstoffe', 'Bewegung'];
/** Any nutrient as a measure (there are more than the analysis offers). */
export const nutrientMeasure = (d: NutrientDef): Measure =>
  nutrient(d.code, d.label, d.color, { scale: d.code, format: fmtNutrient, unit: d.unit });

/** The target of a measure: budget, own macro target or reference value; null without one. */
export interface Goal {
  /** `max` no more than, `min` at least, `goal` about as much. */
  kind: 'min' | 'max' | 'goal';
  of: (r: DailyRow) => number | null;
}
export function goalOf(desk: DeskData, m: Measure): Goal | null {
  if (m.key === 'kcal') return { kind: 'max', of: desk.budgetOf };
  const d = m.group === 'Nährstoffe' ? nutrientDef(m.key) : undefined;
  return d && d.source !== 'none' ? { kind: d.kind, of: (r) => targetOf(desk, d, r) } : null;
}

export const withUnit = (m: Pick<Measure, 'unit' | 'format'>, v: number) =>
  `${m.format(v)}${m.unit && `\u00a0${m.unit}`}`;
/** "+0,4 kg"; a rounded zero has no sign. */
export const signedUnit = (m: Pick<Measure, 'unit' | 'format'>, v: number) =>
  `${v > 0 && m.format(v) !== m.format(0) ? '+' : ''}${withUnit(m, v)}`;

/** Today's weight and training stand once logged; steps and food still grow. */
const DONE_TODAY = new Set(['weight', 'training']);
/** The value of a day as it goes into a mean: counted days only, never one that still grows. */
export const valueOf = (desk: DeskData, m: Measure, r: DailyRow): number | null =>
  (m.intake ? !desk.isComplete(r) : r.date === desk.today && !DONE_TODAY.has(m.key)) ? null : m.of(desk, r);

/** A measure for `grainValues` and `grainBefore`; per day also the days that do not count (to be drawn pale). */
export const sourceOf = (desk: DeskData, m: Measure): GrainSource => ({
  of: (r) => m.of(desk, r),
  hours: m.hours?.(desk),
  onlyComplete: m.intake,
});

export const sumOf = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
export const meanOf = (list: readonly number[]) => (list.length ? sumOf(list) / list.length : null);
/** The values of the days that count. `running`: a single day counts also while it runs. */
export const valuesIn = (desk: DeskData, m: Measure, from: ISODate, to: ISODate, running = false): number[] =>
  desk.rowsIn(from, to).flatMap((r) => (running && from === to ? m.of(desk, r) : valueOf(desk, m, r)) ?? []);

/** Running mean over the `size` days up to a day; from three known values on, else null. */
export function smooth(
  desk: DeskData,
  from: ISODate,
  to: ISODate,
  value: (r: DailyRow) => number | null,
  size: number,
): SeriesValues {
  const list = desk.rowsIn(addDays(from, 1 - size), to);
  const out = new Map<ISODate, number | null>();
  list.forEach((r, i) => {
    if (r.date < from) return;
    const vs = list.slice(Math.max(0, i + 1 - size), i + 1).flatMap((x) => value(x) ?? []);
    out.set(r.date, vs.length >= 3 ? meanOf(vs) : null);
  });
  return out;
}
export const smooth7 = (
  desk: DeskData,
  from: ISODate,
  to: ISODate,
  value: (r: DailyRow) => number | null,
): SeriesValues => smooth(desk, from, to, value, 7);
