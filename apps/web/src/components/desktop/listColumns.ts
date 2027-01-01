import { N } from '@ft/shared';
import type { TableColumn } from './DataTable';
import { fmt0, NO_VALUE } from '@/lib/format';

/** A column of `ListTile` with its width in rem. Without `rank` it always shows, else the highest rank goes first. */
export type ListColumn<R> = Omit<TableColumn<R>, 'width' | 'hideBelow'> & { rem: number; rank?: number };

export function numberColumn<R>(
  key: string,
  label: string,
  unit: string | undefined,
  rem: number,
  of: (row: R) => number | null,
  {
    rank,
    format = fmt0,
    even,
  }: { rank?: number; format?: (n: number) => string; even?: TableColumn<R>['even'] } = {},
): ListColumn<R> {
  return {
    key,
    label,
    unit,
    align: 'right',
    rem,
    rank,
    sort: of,
    even,
    cell: (r) => {
      const v = of(r);
      return v === null ? NO_VALUE : format(v);
    },
  };
}

/** The columns that find room, the name not counted: `room` rem, the low ranks first. */
export function fittingColumns<R>(columns: readonly ListColumn<R>[], room: number): ListColumn<R>[] {
  let left = room;
  const fit = new Set<string>();
  for (const c of [...columns].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))) {
    if (c.rank && left < c.rem) break;
    left -= c.rem;
    fit.add(c.key);
  }
  return columns.filter((c) => fit.has(c.key));
}

/** The limits both lists filter by: "ab" for what one looks for more of, "bis" for the rest. */
export const LIST_LIMITS = [
  { key: 'kcal', label: 'kcal bis', unit: 'kcal', code: N.kcal, kind: 'max' },
  { key: 'protein', label: 'Protein ab', unit: 'g', code: N.protein, kind: 'min' },
  { key: 'fiber', label: 'Ballaststoffe ab', unit: 'g', code: N.fiber, kind: 'min' },
  { key: 'sugar', label: 'Zucker bis', unit: 'g', code: N.sugar, kind: 'max' },
  { key: 'fat', label: 'Fett bis', unit: 'g', code: N.fat, kind: 'max' },
] as const;
export type ListLimits = Partial<Record<(typeof LIST_LIMITS)[number]['key'], number | null>>;

/** Whether something keeps every limit that is set; a missing value keeps none. */
export const withinLimits = (limits: ListLimits, valueOf: (code: string) => number | null): boolean =>
  LIST_LIMITS.every((l) => {
    const limit = limits[l.key];
    if (limit === null || limit === undefined) return true;
    const v = valueOf(l.code);
    return v !== null && (l.kind === 'max' ? v <= limit : v >= limit);
  });
