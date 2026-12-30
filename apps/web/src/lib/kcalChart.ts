import type { KcalVerdict } from '@ft/shared';
import type { LegendEntry } from '@/components/ChartLegend';

/**
 * How every chart draws eaten kcal against the budget (reports, history view, the strip of the forecast): bars
 * from 0 in the colour of their verdict (`kcalVerdict`), the budget as one step line.
 */

/** `none`: no verdict, an incomplete day or no goal. */
export type KcalBarVerdict = KcalVerdict | 'none';
export const KCAL_VERDICTS: readonly KcalBarVerdict[] = ['ok', 'over', 'under', 'none'];

export const KCAL_COLOR: Record<KcalBarVerdict, string> = {
  ok: '--good',
  over: '--over',
  under: '--muted-foreground',
  none: '--bar-neutral',
};
/** A bar without a verdict stands back behind the judged ones. */
export const KCAL_OPACITY: Record<KcalBarVerdict, number> = { ok: 1, over: 1, under: 1, none: 0.6 };

/** The word that says the same as the colour. */
export function kcalWord(verdict: KcalBarVerdict, hasGoal: boolean): string {
  if (verdict === 'none') return hasGoal ? 'unvollständig' : 'ohne Ziel';
  return { ok: 'im Ziel', over: 'über dem Ziel', under: 'unter dem Ziel' }[verdict];
}

export const BUDGET_LINE = { label: 'Budget', color: '--foreground', width: 1.5 } as const;

export const BUDGET_LEGEND: LegendEntry = {
  key: 'budget',
  swatch: 'line',
  color: `var(${BUDGET_LINE.color})`,
  label: BUDGET_LINE.label,
};

/** The colours of the bars by name, always all four: another period never moves what stands below. */
export function kcalLegend(hasGoal: boolean): LegendEntry[] {
  return KCAL_VERDICTS.map((v) => ({
    key: v,
    swatch: 'region',
    color: `var(${KCAL_COLOR[v]})`,
    opacity: KCAL_OPACITY[v],
    label: kcalWord(v, hasGoal),
  }));
}

/** The kcal axis: always from 0, to the round value above the highest bar or line. */
export function kcalRange(values: readonly number[]): { range: [number, number]; step: number } {
  const top = Math.max(0, ...values);
  const step = top > 4000 ? 2000 : top > 2000 ? 1000 : 500;
  return { range: [0, Math.max(step, Math.ceil((top * 1.03) / step) * step)], step };
}

/** The budget line of an own SVG chart: level over each day or week, upright steps where two of them touch. */
export function stepPath(parts: readonly { x0: number; x1: number; y: number }[]): string {
  let end: number | null = null;
  return parts
    .map(({ x0, x1, y }) => {
      const joined = end !== null && Math.abs(x0 - end) < 0.5;
      end = x1;
      return `${joined ? 'L' : 'M'}${x0.toFixed(1)},${y.toFixed(1)}H${x1.toFixed(1)}`;
    })
    .join('');
}
