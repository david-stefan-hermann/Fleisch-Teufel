import {
  dailyBudgets,
  dailyKcal,
  get,
  N,
  trendOn,
  type DailyRow,
  type PeriodOptions,
  type WeightPoint,
} from '@ft/shared';
import { TREND_COLOR } from '@/lib/weightChart';
import type { ChartSeries } from '@/components/Chart';
import {
  BUDGET_LINE,
  KCAL_COLOR,
  KCAL_OPACITY,
  KCAL_VERDICTS,
  kcalRange,
  type KcalBarVerdict,
} from '@/lib/kcalChart';
import { xOf } from '@/lib/time';
import { fmt0, fmt1, fmt2 } from '@/lib/format';

export type Metric = 'kcal' | 'macros' | 'weight' | 'fiber' | 'sugar' | 'satFat' | 'salt';

export const METRICS: { id: Metric; label: string }[] = [
  { id: 'kcal', label: 'Kalorien' },
  { id: 'macros', label: 'Makronährstoffe' },
  { id: 'weight', label: 'Gewicht' },
  { id: 'fiber', label: 'Ballaststoffe' },
  { id: 'sugar', label: 'Zucker' },
  { id: 'satFat', label: 'Gesättigte Fettsäuren' },
  { id: 'salt', label: 'Salz' },
];
const MICRO_KEY = { fiber: N.fiber, sugar: N.sugar, satFat: N.satFat, salt: N.salt } as const;

const g = (v: number) => `${fmt1(v)} g`;
const k = (v: number) => `${fmt0(v)} kcal`;
const kg = (v: number) => `${fmt2(v)} kg`;

/** Series of the kcal chart (stable identity, so the chart only swaps its data): one per colour of the bars. */
const KCAL_SERIES: ChartSeries[] = [
  ...KCAL_VERDICTS.map((v): ChartSeries => ({
    label: v,
    color: KCAL_COLOR[v],
    opacity: KCAL_OPACITY[v],
    kind: 'bars',
    legend: false,
  })),
  { label: 'Gegessen', color: '--muted-foreground', kind: 'legend', format: k },
  { ...BUDGET_LINE, kind: 'step', format: k },
];

/**
 * The days of a period without values, filled with sample values: what the unseen chart of an empty period is
 * laid out with (`EmptyPlace`), so its legend wraps like one with values. Never shown.
 */
export function placeholderRows(rows: readonly DailyRow[]): DailyRow[] {
  const nutrients = {
    [N.kcal]: 2000,
    [N.protein]: 150.5,
    [N.carbs]: 200.5,
    [N.fat]: 60.5,
    [N.fiber]: 30.5,
    [N.sugar]: 50.5,
    [N.satFat]: 20.5,
    [N.salt]: 5.5,
  };
  return rows.map((r) => ({ ...r, logged: true, nutrients, weightKg: 80.25 }));
}

export type ChartData = [number[], ...(number | null)[][]];

/** What the report chart draws for a metric. */
interface ReportChart {
  data: ChartData;
  series: ChartSeries[];
  hasData: boolean;
  /** Calories only: the scale from 0 and the verdict of each day. */
  kcal?: { range: [number, number]; verdicts: (KcalBarVerdict | null)[] };
}

/**
 * Data of the report chart. Calories: a bar as high as the eaten kcal in the colour of the day's verdict
 * (`dailyKcal`) against the budget; "Gegessen" carries the kcal into the legend. The weight: weigh-ins as points and
 * the `trend` (`exponentialTrend` over all weigh-ins) as the line, as on "Fortschritt". `before` and `after`: the
 * nearest days with food outside the period, which lead the lines of the macros in and out.
 */
export function buildChart(
  rows: DailyRow[],
  metric: Metric,
  opts: PeriodOptions = {},
  { before, after, trend = [] }: { before?: DailyRow; after?: DailyRow; trend?: readonly WeightPoint[] } = {},
): ReportChart {
  if (metric === 'kcal') {
    const days = new Map(dailyKcal(rows, opts).map((d) => [d.date, d]));
    const eaten = rows.map((r) => days.get(r.date)?.kcal ?? null);
    const verdicts = rows.map((r) => (days.has(r.date) ? (days.get(r.date)!.verdict ?? 'none') : null));
    const budget = dailyBudgets(rows, opts).map((d) => d.budget);
    return {
      data: [
        rows.map((r) => xOf(r.date)),
        ...KCAL_VERDICTS.map((v) => eaten.map((kcal, i) => (verdicts[i] === v ? kcal : null))),
        eaten,
        budget,
      ],
      series: KCAL_SERIES,
      hasData: days.size > 0,
      kcal: { range: kcalRange([...eaten.map((v) => v ?? 0), ...budget]).range, verdicts },
    };
  }
  if (metric === 'weight') {
    const line = rows.map((r) => trendOn(trend, r.date) ?? null);
    return {
      data: [rows.map((r) => xOf(r.date)), rows.map((r) => r.weightKg), line],
      series: [
        { label: 'Gewicht', color: '--muted-foreground', kind: 'points', format: kg },
        { label: 'Trend', color: TREND_COLOR, kind: 'line', width: 2.5, format: kg },
      ],
      hasData: rows.some((r) => r.weightKg !== null),
    };
  }
  const drawn =
    metric === 'macros' ? [...(before ? [before] : []), ...rows, ...(after ? [after] : [])] : rows;
  const xs = drawn.map((r) => xOf(r.date));
  const v = (fn: (r: DailyRow) => number) => drawn.map((r) => (r.logged ? fn(r) : null));
  if (metric === 'macros') {
    return {
      data: [
        xs,
        v((r) => get(r.nutrients, N.protein)),
        v((r) => get(r.nutrients, N.carbs)),
        v((r) => get(r.nutrients, N.fat)),
      ],
      series: [
        { label: 'Protein', color: '--protein', format: g },
        { label: 'Kohlenhydrate', color: '--carbs', format: g },
        { label: 'Fett', color: '--fat', format: g },
      ],
      hasData: rows.some((r) => r.logged),
    };
  }
  const key = MICRO_KEY[metric];
  return {
    data: [xs, v((r) => get(r.nutrients, key))],
    series: [
      { label: METRICS.find((m) => m.id === metric)!.label, color: '--primary', kind: 'bars', format: g },
    ],
    hasData: rows.some((r) => r.logged),
  };
}
