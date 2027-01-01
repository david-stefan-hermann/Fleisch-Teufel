import type { ISODate } from '@ft/shared';
import type { ReactNode } from 'react';
import type { TableColumn } from './DataTable';

/**
 * A table that is never half empty: with few rows in the period the last ones before it stand below, grey and
 * under a subheading “Vor dem Zeitraum”. The tile stays as high at 7 days as at 365, and sums count only the
 * period. The result goes to `DataTable` (`{...}`), without `initialSort`: the rows already come newest
 * first.
 */
export function withEarlier<R>({
  rows,
  dateOf,
  from,
  least,
  columns,
}: {
  /** All rows up to the end of the period, newest first. */
  rows: readonly R[];
  dateOf: (row: R) => ISODate;
  from: ISODate;
  /** This many rows fill the tile. */
  least: number;
  columns: readonly TableColumn<R>[];
}) {
  const early = (r: R) => dateOf(r) < from;
  const count = rows.filter((r) => !early(r)).length;
  const grey = (r: R, cell: ReactNode) =>
    early(r) ? <span className="text-muted-foreground *:text-muted-foreground">{cell}</span> : cell;
  return {
    rows: rows.slice(0, Math.max(count, least)),
    columns: columns.map((c): TableColumn<R> => ({ ...c, cell: (r) => grey(r, c.cell(r)) })),
    first: (r: R) => !early(r),
    group: (r: R) => (early(r) ? 'Vor dem Zeitraum' : undefined),
  };
}
