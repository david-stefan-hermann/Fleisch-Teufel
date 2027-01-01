import { N } from '@ft/shared';
import catalog from '@ft/shared/nutrients-catalog.json';

export interface CompareRow {
  code: string;
  label: string;
  unit: string;
  color?: string;
}

const MAIN: CompareRow[] = [
  { code: N.kcal, label: 'Kalorien', unit: 'kcal' },
  { code: N.protein, label: 'Protein', unit: 'g', color: 'var(--protein)' },
  { code: N.carbs, label: 'Kohlenhydrate', unit: 'g', color: 'var(--carbs)' },
  { code: N.sugar, label: 'Zucker', unit: 'g' },
  { code: N.fat, label: 'Fett', unit: 'g', color: 'var(--fat)' },
  { code: N.satFat, label: 'Gesättigte Fettsäuren', unit: 'g' },
  { code: N.fiber, label: 'Ballaststoffe', unit: 'g' },
  { code: N.salt, label: 'Salz', unit: 'g' },
];
const MORE = ['CA', 'FE', 'MG', 'K', 'ZN', 'ID', 'VITD', 'VITC', 'VITB12', 'FOL'];

/** What two to four foods are compared by; a row no food has a value for is left out. */
export const COMPARE_ROWS: readonly CompareRow[] = [
  ...MAIN,
  ...MORE.flatMap((code) => {
    const c = catalog.find((x) => x.code === code);
    return c ? [{ code, label: c.de.replace(/ \(.*\)$/, ''), unit: c.unit }] : [];
  }),
];
