import { N, type NutrientMap } from '@ft/shared';
import { fmt0, fmt1 } from '@/lib/format';

/** The figures of the diary's table. */
export const COLUMNS = [
  { code: N.kcal, label: 'kcal', format: fmt0 },
  { code: N.protein, label: 'Protein', format: fmt1 },
  { code: N.carbs, label: 'KH', format: fmt1 },
  { code: N.fat, label: 'Fett', format: fmt1 },
] as const;

/** Name, amount, the figures, actions. */
export const COLUMN_COUNT = COLUMNS.length + 3;
/** The same widths as the table's `colgroup`, for a row whose one cell is a grid (`PickRow`). */
export const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_5rem_repeat(4,3.25rem)_2.75rem]';

/** `a` with the figures of the table moved by `plus` minus `minus`. */
export function shifted(a: NutrientMap, plus: NutrientMap, minus: NutrientMap): NutrientMap {
  const out: NutrientMap = { ...a };
  for (const { code } of COLUMNS) out[code] = (a[code] ?? 0) + (plus[code] ?? 0) - (minus[code] ?? 0);
  return out;
}
