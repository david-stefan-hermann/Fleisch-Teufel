import { N, type DailyRow, type ISODate } from '@ft/shared';
import { fmt0, fmt1, fmtKcal, NO_VALUE } from '@/lib/format';
import type { DeskData } from '../data/deskData';
import { meanOf, sumOf } from '../shared/measures';
import { countedDays } from '../shared/nutrients';
import { STEP_GOAL } from './steps';

export const SHOW = [
  { value: 'all', label: 'Alles' },
  { value: 'budget', label: 'Kalorien' },
  { value: 'protein', label: 'Protein' },
  { value: 'training', label: 'Training' },
  { value: 'steps', label: 'Schritte' },
] as const;
export type Show = (typeof SHOW)[number]['value'];

/** The four goals of a day; `hit` null: nothing is logged for it. */
export const goalsOf = (
  desk: DeskData,
): readonly { label: string; hit: (r: DailyRow) => boolean | null; text: (r: DailyRow) => string }[] => [
  {
    label: 'Kalorien im Ziel',
    hit: (r) => (r.logged ? desk.dayVerdictOf(r.date) === 'ok' : null),
    text: (r) => `${fmt0(desk.nutrientOf(r, N.kcal))} von ${fmtKcal(desk.budgetOf(r))}`,
  },
  {
    label: 'Protein',
    hit: (r) => (r.logged ? desk.nutrientOf(r, N.protein) >= r.targetProteinG : null),
    text: (r) => `${fmt0(desk.nutrientOf(r, N.protein))} von ${fmt0(r.targetProteinG)}\u00a0g`,
  },
  {
    label: 'Training',
    hit: (r) => r.exerciseMinutes > 0,
    text: (r) => (r.exerciseMinutes ? `${fmt0(r.exerciseMinutes)}\u00a0Min.` : NO_VALUE),
  },
  {
    label: 'Schritte',
    hit: (r) => (r.steps === null ? null : r.steps >= STEP_GOAL),
    text: (r) => (r.steps === null ? NO_VALUE : `${fmt0(r.steps)} von ${fmt0(STEP_GOAL)}`),
  },
];
export const hitsOf = (desk: DeskData, r: DailyRow) => goalsOf(desk).filter((g) => g.hit(r)).length;

export interface Fact {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
}
export const factText = (f: Fact) => `${f.value}${f.unit ? ` ${f.unit}` : ''}`;

/** The two answers of "Wie läuft es?" for a period. */
export function factsOf(desk: DeskData, show: Show, from: ISODate, to: ISODate): [Fact, Fact] {
  const food = countedDays(desk, from, to);
  const one = from === to;
  const all = desk.rowsIn(from, to);
  const running = one && to === desk.today ? 'bis jetzt' : undefined;
  /** "4 von 6" days; with a single day "Ja" or "Nein". */
  const count = (label: string, days: readonly DailyRow[], hit: (r: DailyRow) => boolean): Fact =>
    !days.length
      ? { label, value: NO_VALUE }
      : days.length === 1
        ? {
            label,
            value: hit(days[0]!) ? 'Ja' : 'Nein',
            sub: desk.isComplete(days[0]!) ? undefined : 'bis jetzt',
          }
        : { label, value: `${fmt0(days.filter(hit).length)} von ${fmt0(days.length)}`, unit: 'Tagen' };

  if (show === 'all') {
    const days = all.filter((r) => r.logged && (one || r.date !== desk.today));
    const mean = meanOf(days.map((r) => hitsOf(desk, r)));
    return [
      {
        label: one ? 'Ziele erreicht' : 'Ziele am Tag',
        value: mean === null ? NO_VALUE : one ? fmt0(mean) : fmt1(mean),
        unit: mean === null ? undefined : 'von 4',
        sub: running,
      },
      one
        ? { label: 'Offen', value: mean === null ? NO_VALUE : fmt0(4 - mean) }
        : {
            label: 'Mindestens drei',
            value: days.length
              ? `${fmt0(days.filter((r) => hitsOf(desk, r) >= 3).length)} von ${fmt0(days.length)}`
              : NO_VALUE,
            unit: days.length ? 'Tagen' : undefined,
          },
    ];
  }
  if (show === 'budget') {
    const diff = meanOf(food.map((r) => desk.nutrientOf(r, N.kcal) - desk.budgetOf(r)));
    return [
      count('Im Ziel', food, (r) => desk.dayVerdictOf(r.date) === 'ok'),
      {
        label: one ? 'Kalorien' : 'Ø am Tag',
        value: diff === null ? NO_VALUE : fmt0(Math.abs(diff)),
        unit: diff === null ? undefined : `kcal ${diff > 0 ? 'drüber' : 'übrig'}`,
      },
    ];
  }
  if (show === 'protein') {
    const is = meanOf(food.map((r) => desk.nutrientOf(r, N.protein)));
    const goal = meanOf(food.map((r) => r.targetProteinG));
    return [
      count('Ziel erreicht', food, (r) => desk.nutrientOf(r, N.protein) >= r.targetProteinG),
      {
        label: one ? 'Protein' : 'Ø am Tag',
        value: is === null ? NO_VALUE : fmt0(is),
        unit: goal === null ? undefined : `von ${fmt0(goal)} g`,
      },
    ];
  }
  if (show === 'training')
    return [
      { ...count('Trainiert', all, (r) => r.exerciseMinutes > 0), sub: undefined },
      { label: 'Zusammen', value: fmt0(sumOf(all.map((r) => r.exerciseMinutes))), unit: 'Min.' },
    ];
  const known = all.filter((r) => r.steps !== null && (one || r.date !== desk.today));
  const mean = meanOf(known.map((r) => r.steps!));
  return [
    { ...count(`Mindestens ${fmt0(STEP_GOAL)} Schritte`, known, (r) => r.steps! >= STEP_GOAL), sub: running },
    { label: one ? 'Gegangen' : 'Ø am Tag', value: mean === null ? NO_VALUE : fmt0(mean), unit: 'Schritte' },
  ];
}
