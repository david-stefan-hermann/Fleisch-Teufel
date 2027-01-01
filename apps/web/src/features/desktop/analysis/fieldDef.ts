import type { ReactNode } from 'react';
import type { LegendEntry } from '@/components/ChartLegend';
import type { Column } from '@/components/desktop/ColumnChart';
import type { Measure } from '../shared/measures';

/** The answer of a field in words: what it is about, the result, the figure to it. */
export interface Fact {
  label: string;
  value: ReactNode;
  sub?: string;
}
export interface FieldDef {
  key: string;
  measures: readonly Measure[];
  /** The first one is always there; more only where there is room (a single unit chosen). */
  facts: readonly Fact[];
  columns: readonly Column[];
  targetLabel?: string;
  legend?: readonly LegendEntry[];
  /** The period before is visible (`ColumnChart`). */
  showBefore?: boolean;
  /** Differences around zero (weight). */
  fit?: boolean;
}

/** Measures of one unit share a field, every other unit gets its own with an axis of its own. */
export const byScale = (list: readonly Measure[]): Measure[][] => {
  const out = new Map<string, Measure[]>();
  for (const m of list) out.set(m.scale, [...(out.get(m.scale) ?? []), m]);
  return [...out.values()];
};
