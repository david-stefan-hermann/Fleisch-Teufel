/** All nutrients with group, unit and target, and where the target comes from: the own goal or the DGE targets of the app. */
import {
  MICRO_DEFAULTS,
  N,
  LOSING_FROM_PERCENT,
  TARGET_FROM_PERCENT,
  TARGET_TO_PERCENT,
  type DailyRow,
  type ISODate,
  type MicroKey,
} from '@ft/shared';
import { fmt0, fmt1, fmt2 } from '@/lib/format';
import type { DeskData } from '../data/buildDeskData';

export type NutrientGroup = 'Makronährstoffe' | 'Fette' | 'Vitamine' | 'Mineralstoffe';
/** `own` the person's goal, `dge` the targets of `targetsForDate` (or an own value in their place), `none` no target. */
export type TargetSource = 'own' | 'dge' | 'none';
export interface NutrientDef {
  code: string;
  label: string;
  group: NutrientGroup;
  unit: string;
  color: string;
  bar: string;
  source: TargetSource;
  kind: 'min' | 'max' | 'goal';
}
const def = (
  code: string,
  label: string,
  group: NutrientGroup,
  unit: string,
  source: TargetSource,
  kind: NutrientDef['kind'] = 'min',
  color = 'var(--bar-neutral)',
  bar = 'bg-foreground/40',
): NutrientDef => ({ code, label, group, unit, source, kind, color, bar });
const micro = (code: string, label: string, group: NutrientGroup, unit: string) =>
  def(code, label, group, unit, 'none');

export const NUTRIENTS: readonly NutrientDef[] = [
  def(N.kcal, 'Kalorien', 'Makronährstoffe', 'kcal', 'own', 'goal'),
  def(N.protein, 'Protein', 'Makronährstoffe', 'g', 'own', 'goal', 'var(--protein)', 'bg-protein'),
  def(N.carbs, 'Kohlenhydrate', 'Makronährstoffe', 'g', 'own', 'goal', 'var(--carbs)', 'bg-carbs'),
  def(N.sugar, 'Zucker', 'Makronährstoffe', 'g', 'dge', 'max'),
  def(N.fiber, 'Ballaststoffe', 'Makronährstoffe', 'g', 'dge', 'min'),
  def(N.fat, 'Fett', 'Fette', 'g', 'own', 'goal', 'var(--fat)', 'bg-fat'),
  def(N.satFat, 'Gesättigte Fettsäuren', 'Fette', 'g', 'dge', 'max'),
  micro('VITA', 'Vitamin A', 'Vitamine', 'µg'),
  micro('VITD', 'Vitamin D', 'Vitamine', 'µg'),
  micro('VITE', 'Vitamin E', 'Vitamine', 'mg'),
  micro('VITC', 'Vitamin C', 'Vitamine', 'mg'),
  micro('THIA', 'Vitamin B1', 'Vitamine', 'mg'),
  micro('RIBF', 'Vitamin B2', 'Vitamine', 'mg'),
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
export const nutrientDef = (code: string) => NUTRIENTS.find((n) => n.code === code)!;
export const fmtNutrient = (v: number) => (v >= 100 ? fmt0(v) : v >= 10 ? fmt1(v) : fmt2(v));
export const withNutrientUnit = (d: NutrientDef, v: number) => `${fmtNutrient(v)}\u00a0${d.unit}`;

/** The target of a nutrient on a day. */
export function targetOf(desk: DeskData, d: NutrientDef, r: DailyRow): number | null {
  if (d.source === 'dge') return desk.targetsOn(r.date).micros[d.code as MicroKey].grams;
  if (d.source === 'none') return null;
  return {
    [N.kcal]: desk.budgetOf(r),
    [N.protein]: r.targetProteinG,
    [N.carbs]: r.targetCarbsG,
    [N.fat]: r.targetFatG,
  }[d.code]!;
}
/** Where the target of a nutrient on a day comes from, in words. */
export const sourceText = (desk: DeskData, d: NutrientDef, date: ISODate): string =>
  d.source === 'none'
    ? 'Kein Zielwert hinterlegt'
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
  /** Days that reached the target (or kept the limit). */
  met: number | null;
  days: number;
  before: number | null;
}
/** The days that count (`DeskData.isComplete`); a single day also while it runs. */
export const countedDays = (desk: DeskData, from: ISODate, to: ISODate) =>
  desk.rowsIn(from, to).filter((r) => (from === to ? r.logged : desk.isComplete(r)));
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
): NutrientRow[] {
  const list = countedDays(desk, from, to);
  const old = prev ? countedDays(desk, prev.from, prev.to) : [];
  return NUTRIENTS.map((d) => {
    const mean = meanOf(list, (r) => desk.nutrientOf(r, d.code));
    const target = d.source === 'none' || !list.length ? null : meanOf(list, (r) => targetOf(desk, d, r)!);
    return {
      d,
      mean,
      target,
      share: target ? mean / target : null,
      met:
        target === null
          ? null
          : list.filter((r) => sideOf(desk, d, desk.nutrientOf(r, d.code), targetOf(desk, d, r)!) === 'ok')
              .length,
      days: list.length,
      before: old.length ? meanOf(old, (r) => desk.nutrientOf(r, d.code)) : null,
    };
  });
}
/** Too little, too much or in the target; null without one. */
export const stateOf = (desk: DeskData, { d, mean, target, days }: NutrientRow): NutrientState | null =>
  target && days ? sideOf(desk, d, mean, target) : null;
export const isOff = (desk: DeskData, r: NutrientRow) => {
  const state = stateOf(desk, r);
  return state === 'low' || state === 'high';
};
export const targetWord = { min: 'mind.', max: 'max.', goal: 'Ziel' } as const;
