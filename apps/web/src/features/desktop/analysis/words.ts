import type { ISODate } from '@ft/shared';
import type { LegendEntry } from '@/components/ChartLegend';
import { BEFORE_FILL } from '@/components/desktop/scale';
import { AVG_DAY, BEFORE } from '@/components/desktop/words';
import { fmtDayDot } from '@/lib/format';
import type { Measure } from '../shared/measures';

export const strong = (color: string, label: string): LegendEntry => ({
  key: label,
  swatch: 'region',
  color,
  opacity: 1,
  label,
});
export const pale = (color: string, label: string): LegendEntry => ({
  ...strong(color, label),
  opacity: 0.4,
});
export const dash = (label: string): LegendEntry => ({
  key: label,
  swatch: 'thickLine',
  color: 'var(--foreground)',
  label,
});
export const before = strong(BEFORE_FILL, BEFORE);
/** The days behind a mean; a period too short names the 28 days it shows instead. */
export const spanNote = (from: ISODate, shown: { from: ISODate; to: ISODate }) =>
  shown.from === from ? AVG_DAY : `${AVG_DAY}, aus 28 Tagen bis ${fmtDayDot(shown.to)}`;
export const names = (list: readonly Measure[]) => list.map((m) => m.label).join(', ');
export const overWord = (list: readonly Measure[]) =>
  list[0]!.key === 'kcal' ? 'über dem Ziel' : 'über dem Höchstwert';
export const goalWord = (list: readonly Measure[]) => (list[0]!.key === 'kcal' ? 'Budget' : 'Ziel');
