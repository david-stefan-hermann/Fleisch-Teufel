/**
 * Daily reference values of the DGE for vitamins and minerals, for healthy people from 15 years on who are neither
 * pregnant nor breastfeeding. Every row was read on https://www.dge.de/wissenschaft/referenzwerte/ (retrieved
 * 2026-12-31; the address of each page is that plus the name after "DGE:"). Keys are BLS component codes and every
 * value is in the unit of that component, which is also the equivalent the DGE uses.
 */
import type { Sex } from './tdee.js';

/** `[from this age, male, female]`, ascending. */
type Bands = readonly (readonly [number, number, number])[];
export interface ReferenceValue {
  bands: Bands;
  /** What the value assumes, where it assumes something. */
  note?: string;
}

const same = (from: number, value: number) => [from, value, value] as const;

export const REFERENCE_VALUES: Readonly<Record<string, ReferenceValue>> = {
  // DGE: vitamin-a/ (2020), µg retinol activity equivalents = BLS VITAA (not VITA, which is RE).
  VITAA: {
    bands: [
      [15, 950, 800],
      [19, 850, 700],
      [65, 800, 700],
    ],
  },
  // DGE: vitamin-d/ (2012), µg.
  VITD: { bands: [same(15, 20)], note: 'ohne körpereigene Bildung' },
  // DGE: vitamin-e/ (2024), mg RRR-alpha-tocopherol = BLS VITE (alpha-tocopherol).
  VITE: { bands: [same(15, 8)] },
  // DGE: vitamin-c/ (2015), mg.
  VITC: {
    bands: [
      [15, 105, 90],
      [19, 110, 95],
    ],
    note: 'Nichtraucher',
  },
  // DGE: thiamin/ (2015), mg.
  THIA: {
    bands: [
      [15, 1.4, 1.1],
      [19, 1.3, 1],
      [25, 1.2, 1],
      [65, 1.1, 1],
    ],
  },
  // DGE: riboflavin/ (2015), mg.
  RIBF: {
    bands: [
      [15, 1.6, 1.2],
      [19, 1.4, 1.1],
      [51, 1.3, 1],
    ],
  },
  // DGE: niacin/ (2015), mg niacin equivalents = BLS NIAEQ.
  NIAEQ: {
    bands: [
      [15, 17, 13],
      [19, 16, 13],
      [25, 15, 12],
      [51, 15, 11],
      [65, 14, 11],
    ],
  },
  // DGE: vitamin-b6/ (2019), 1.6 and 1.4 mg; BLS VITB6 is in µg.
  VITB6: { bands: [[15, 1600, 1400]] },
  // DGE: vitamin-b12/ (2018), µg.
  VITB12: { bands: [same(15, 4)] },
  // DGE: folat/ (2015), µg folate equivalents = BLS FOL.
  FOL: { bands: [same(15, 300)] },
  // DGE: kalium/ (2016), mg.
  K: { bands: [same(15, 4000)] },
  // DGE: calcium/ (2013), mg.
  CA: { bands: [same(15, 1200), same(19, 1000)] },
  // DGE: magnesium/ (2021), mg.
  MG: {
    bands: [
      [15, 330, 260],
      [19, 350, 300],
    ],
  },
  // DGE: eisen/ (2023), mg. Women: 16 before and 14 after the menopause, taken to be at 51.
  FE: {
    bands: [
      [15, 11, 16],
      [51, 11, 14],
    ],
    note: 'Frauen: bis 50 mit, ab 51 ohne Menstruation',
  },
  // DGE: zink/ (2019), mg; from 19 on for a medium phytate intake (660 mg/day).
  ZN: {
    bands: [
      [15, 14, 11],
      [19, 14, 8],
    ],
    note: 'mittlere Phytatzufuhr',
  },
  // DGE: jod/ (2025), µg.
  ID: { bands: [same(15, 150)] },
};

/** The reference value of a component; null without one, under 15, or while sex or age are unknown. */
export function referenceValue(code: string, sex: Sex | null, ageYears: number | null): number | null {
  if (!sex || ageYears === null || !Object.hasOwn(REFERENCE_VALUES, code)) return null;
  const band = REFERENCE_VALUES[code]!.bands.findLast(([from]) => ageYears >= from);
  return band ? band[sex === 'male' ? 1 : 2] : null;
}
