/**
 * All nutrients with group, unit and target, and where the target comes from: the own goal, the targets of the app or
 * the DGE reference values for vitamins and minerals.
 */
import {
  ageOn,
  MICRO_DEFAULTS,
  referenceValue,
  REFERENCE_VALUES,
  N,
  LOSING_FROM_PERCENT,
  TARGET_FROM_PERCENT,
  TARGET_TO_PERCENT,
  type DailyRow,
  type ISODate,
  type MicroKey,
  type NutrientInfo,
} from '@ft/shared';
import catalog from '@ft/shared/nutrients-catalog.json';
import { fmt0, fmt1, fmt2 } from '@/lib/format';
import type { DeskData } from '../data/buildDeskData';

/**
 * `own` the person's goal, `dge` the targets of `targetsForDate` (or an own value in their place), `ref` a reference
 * value by sex and age (`referenceValue`), `none` no target.
 */
export type TargetSource = 'own' | 'dge' | 'ref' | 'none';
export interface NutrientDef {
  code: string;
  label: string;
  /** "Vitamine", "Mineralstoffe", or the group of the catalog. */
  group: string;
  unit: string;
  color: string;
  bar: string;
  source: TargetSource;
  kind: 'min' | 'max' | 'goal';
}
const def = (
  code: string,
  label: string,
  group: string,
  unit: string,
  source: TargetSource,
  kind: NutrientDef['kind'] = 'min',
  color = 'var(--bar-neutral)',
  bar = 'bg-foreground/40',
): NutrientDef => ({ code, label, group, unit, source, kind, color, bar });
const micro = (code: string, label: string, group: 'Vitamine' | 'Mineralstoffe', unit: string) =>
  def(code, label, group, unit, 'ref');

export const NUTRIENTS: readonly NutrientDef[] = [
  def(N.kcal, 'Kalorien', 'Makronährstoffe', 'kcal', 'own', 'goal'),
  def(N.protein, 'Protein', 'Makronährstoffe', 'g', 'own', 'goal', 'var(--protein)', 'bg-protein'),
  def(N.carbs, 'Kohlenhydrate', 'Makronährstoffe', 'g', 'own', 'goal', 'var(--carbs)', 'bg-carbs'),
  def(N.sugar, 'Zucker', 'Makronährstoffe', 'g', 'dge', 'max'),
  def(N.fiber, 'Ballaststoffe', 'Makronährstoffe', 'g', 'dge', 'min'),
  def(N.fat, 'Fett', 'Fette', 'g', 'own', 'goal', 'var(--fat)', 'bg-fat'),
  def(N.satFat, 'Gesättigte Fettsäuren', 'Fette', 'g', 'dge', 'max'),
  micro('VITAA', 'Vitamin A', 'Vitamine', 'µg'),
  micro('VITD', 'Vitamin D', 'Vitamine', 'µg'),
  micro('VITE', 'Vitamin E', 'Vitamine', 'mg'),
  micro('VITC', 'Vitamin C', 'Vitamine', 'mg'),
  micro('THIA', 'Vitamin B1', 'Vitamine', 'mg'),
  micro('RIBF', 'Vitamin B2', 'Vitamine', 'mg'),
  micro('NIAEQ', 'Niacin', 'Vitamine', 'mg'),
  micro('VITB6', 'Vitamin B6', 'Vitamine', 'µg'),
  micro('VITB12', 'Vitamin B12', 'Vitamine', 'µg'),
  micro('FOL', 'Folat', 'Vitamine', 'µg'),
  def(N.salt, 'Salz', 'Mineralstoffe', 'g', 'dge', 'max'),
  micro('K', 'Kalium', 'Mineralstoffe', 'mg'),
  micro('CA', 'Calcium', 'Mineralstoffe', 'mg'),
  micro('MG', 'Magnesium', 'Mineralstoffe', 'mg'),
  micro('FE', 'Eisen', 'Mineralstoffe', 'mg'),
  micro('ZN', 'Zink', 'Mineralstoffe', 'mg'),
  micro('ID', 'Jod', 'Mineralstoffe', 'µg'),
];
const LISTED = new Set(NUTRIENTS.map((n) => n.code));
/** Every other component of the BLS (the phone's "Alle … Nährstoffe"): the amount alone. */
export const OTHER_NUTRIENTS: readonly NutrientDef[] = (catalog as NutrientInfo[])
  .filter((c) => !LISTED.has(c.code))
  .map((c) => def(c.code, c.de, c.group ?? 'Weitere', c.unit, 'none'))
  // Equal groups stand together in the table.
  .sort((a, b) => a.group.localeCompare(b.group, 'de'));
export const nutrientDef = (code: string) =>
  (NUTRIENTS.find((n) => n.code === code) ?? OTHER_NUTRIENTS.find((n) => n.code === code))!;
export const fmtNutrient = (v: number) => (v >= 100 ? fmt0(v) : v >= 10 ? fmt1(v) : fmt2(v));
export const withNutrientUnit = (d: NutrientDef, v: number) => `${fmtNutrient(v)}\u00a0${d.unit}`;

/** Vitamins, minerals and the further components: foods often come without them. */
export const isSparse = (d: NutrientDef) => d.source === 'ref' || d.source === 'none';
/** From this share of the kcal with data on, a day or a period below the target counts as too little. */
export const KNOWN_ENOUGH = 0.8;
/**
 * The share of the eaten kcal whose entries say how much of any of `codes` they hold (by entries where no entry has
 * kcal); 0 without entries.
 */
export function knownShare(desk: DeskData, rows: readonly DailyRow[], codes: readonly string[]): number {
  let [kcal, knownKcal, count, known] = [0, 0, 0, 0];
  for (const r of rows)
    for (const e of desk.entriesOf(r.date)) {
      const has = codes.some((c) => e.nutrients[c] !== undefined);
      const own = e.nutrients[N.kcal] ?? 0;
      kcal += own;
      count++;
      if (has) {
        knownKcal += own;
        known++;
      }
    }
  return kcal ? knownKcal / kcal : count ? known / count : 0;
}

/** The target of a nutrient on a day; a reference value is null while the profile lacks sex or birth date. */
export function targetOf(desk: DeskData, d: NutrientDef, r: DailyRow): number | null {
  if (d.source === 'dge') return desk.targetsOn(r.date).micros[d.code as MicroKey].grams;
  if (d.source === 'ref') {
    const { sex, birthDate } = desk.settings;
    return referenceValue(d.code, sex, birthDate ? ageOn(birthDate, r.date) : null);
  }
  if (d.source === 'none') return null;
  return {
    [N.kcal]: desk.budgetOf(r),
    [N.protein]: r.targetProteinG,
    [N.carbs]: r.targetCarbsG,
    [N.fat]: r.targetFatG,
  }[d.code]!;
}
/** How a day stands: null where it cannot be told, for want of a target or of data. */
export function dayState(desk: DeskData, d: NutrientDef, r: DailyRow): NutrientState | null {
  const target = targetOf(desk, d, r);
  if (target === null) return null;
  return judged(desk, d, desk.nutrientOf(r, d.code), target, () => knownShare(desk, [r], [d.code]));
}
/** What is known is the least that was eaten: it can reach a minimum, but only nearly complete data fall short of one. */
function judged(
  desk: DeskData,
  d: NutrientDef,
  value: number,
  target: number,
  known: () => number,
): NutrientState | null {
  const side = sideOf(desk, d, value, target);
  return side === 'low' && isSparse(d) && known() < KNOWN_ENOUGH ? null : side;
}
/** Where the target of a nutrient on a day comes from, in words. */
export const sourceText = (desk: DeskData, d: NutrientDef, date: ISODate): string =>
  d.source === 'none'
    ? 'Kein Zielwert hinterlegt'
    : d.source === 'ref'
      ? !desk.settings.sex || !desk.settings.birthDate
        ? 'Zielwert erst mit Geschlecht und Geburtsdatum im Profil'
        : ['DGE-Referenzwert', REFERENCE_VALUES[d.code]!.note].filter(Boolean).join(', ')
      : d.source === 'own'
        ? d.code === N.kcal
          ? 'Dein Budget: Tagesziel plus Bewegung'
          : 'Dein Tagesziel, ohne Bewegung'
        : desk.targetsOn(date).micros[d.code as MicroKey].custom
          ? 'Eigener Zielwert'
          : MICRO_DEFAULTS[d.code as MicroKey].source;

export interface NutrientRow {
  d: NutrientDef;
  mean: number;
  target: number | null;
  /** Share of the target, 1 = reached. */
  share: number | null;
  /** Days that reached the target (or kept the limit), of the `judged` ones. */
  met: number | null;
  judged: number;
  days: number;
  /** False: no day of the period is complete, `days` are those with entries (`basisDays`). */
  whole: boolean;
  before: number | null;
  /** Share of the eaten kcal with data (`isSparse` only, else null). 0: nothing is known about the amount. */
  known: number | null;
}
/** The days that count (`DeskData.isComplete`); a single day also while it runs. */
export const countedDays = (desk: DeskData, from: ISODate, to: ISODate) =>
  desk.rowsIn(from, to).filter((r) => (from === to ? r.logged : desk.isComplete(r)));
/**
 * The days a mean is of, as in the reports (`periodStats`): the ones that count, and without any those with entries
 * (`whole` false then: they tell what is too much, never what is too little).
 */
export function basisDays(desk: DeskData, from: ISODate, to: ISODate): { list: DailyRow[]; whole: boolean } {
  const counted = countedDays(desk, from, to);
  const list = counted.length ? counted : desk.rowsIn(from, to).filter((r) => r.logged);
  return { list, whole: counted.length > 0 || list.length === 0 };
}
const meanOf = (list: readonly DailyRow[], v: (r: DailyRow) => number) =>
  list.reduce((s, r) => s + v(r), 0) / (list.length || 1);

export type NutrientState = 'low' | 'high' | 'ok';
/** The room around an own target, in percent of it: kcal as everywhere (`kcalVerdict`), the others 10 each way. */
export function roomOf(desk: DeskData, d: NutrientDef): { below: number; above: number } {
  if (d.kind !== 'goal') return { below: 0, above: 0 };
  if (d.code !== N.kcal) return { below: 10, above: 10 };
  const from = desk.options.losing ? LOSING_FROM_PERCENT : TARGET_FROM_PERCENT;
  return { below: 100 - from, above: TARGET_TO_PERCENT - 100 };
}
export function sideOf(desk: DeskData, d: NutrientDef, value: number, target: number): NutrientState {
  if (d.code === N.kcal)
    return ({ under: 'low', ok: 'ok', over: 'high' } as const)[desk.verdictOf(value, target) ?? 'ok'];
  const { below, above } = roomOf(desk, d);
  if (d.kind !== 'max' && value < target * (1 - below / 100)) return 'low';
  return d.kind !== 'min' && value > target * (1 + above / 100) ? 'high' : 'ok';
}

export function nutrientRows(
  desk: DeskData,
  from: ISODate,
  to: ISODate,
  prev: { from: ISODate; to: ISODate } | null,
  defs: readonly NutrientDef[] = NUTRIENTS,
): NutrientRow[] {
  const { list, whole } = basisDays(desk, from, to);
  const before = prev ? basisDays(desk, prev.from, prev.to) : null;
  // Days that are not whole say nothing beside whole ones.
  const old = before?.whole === whole ? before.list : [];
  // Without entries the targets stand all the same, but no stand-in for goals nobody set.
  const aimed = (d: NutrientDef) =>
    list.length ? list : desk.rowsIn(from, to).filter((r) => d.source !== 'own' || r.hasGoal);
  return defs.map((d) => {
    const mean = meanOf(list, (r) => desk.nutrientOf(r, d.code));
    const targets = aimed(d).flatMap((r) => targetOf(desk, d, r) ?? []);
    const target = targets.length ? targets.reduce((a, b) => a + b, 0) / targets.length : null;
    const known = isSparse(d) ? knownShare(desk, list, [d.code]) : null;
    const states = whole ? list.flatMap((r) => dayState(desk, d, r) ?? []) : [];
    return {
      d,
      mean,
      target,
      share: target && list.length && known !== 0 ? mean / target : null,
      met: target === null || !states.length ? null : states.filter((s) => s === 'ok').length,
      judged: states.length,
      days: list.length,
      whole,
      before:
        old.length && !(isSparse(d) && !knownShare(desk, old, [d.code]))
          ? meanOf(old, (r) => desk.nutrientOf(r, d.code))
          : null,
      known,
    };
  });
}
/** Too little, too much or in the target; null where it cannot be told. */
export const stateOf = (
  desk: DeskData,
  { d, mean, target, days, whole, known }: NutrientRow,
): NutrientState | null => {
  const state = target && days ? judged(desk, d, mean, target, () => known ?? 1) : null;
  return whole || state === 'high' ? state : null;
};
export const isOff = (desk: DeskData, r: NutrientRow) => {
  const state = stateOf(desk, r);
  return state === 'low' || state === 'high';
};
export const targetWord = { min: 'mind.', max: 'max.', goal: 'Ziel' } as const;
