import { addDays, dateRange, type ISODate } from '@ft/shared';
import { useMemo } from 'react';
import { dayView, forecastChartModel, niceRange, type DayView } from '@/features/progress/forecastChart';
import type { DeskData } from '../data/deskData';

export const AHEAD = [
  { value: '14', label: '+14 T' },
  { value: '30', label: '+30 T' },
  { value: '60', label: '+60 T' },
  { value: '120', label: '+120 T' },
] as const;
export type Ahead = (typeof AHEAD)[number]['value'];

export interface TrendPoint {
  date: ISODate;
  kg: number;
  lo: number;
  hi: number;
}

/** The forecast as the continuation of the trend line, with the app's band. */
const continued = (view: DayView): TrendPoint[] =>
  // The app draws one day past the edge.
  view.curve.slice(0, -1).map((p, k) => ({ date: addDays(view.date, k), kg: p.trend, lo: p.lo, hi: p.hi }));

/**
 * The forecast of "Fortschritt" (`forecastChartModel`), seen from the period: `curve` starts at the chosen day, `end` is
 * the one of the period's last day. `ahead` is only its reach.
 */
export function forecastOf(
  desk: DeskData,
  from: ISODate,
  to: ISODate,
  ahead: number,
): { chart: ReturnType<typeof forecastChartModel>; end: TrendPoint | null; range: [number, number] } {
  const chart = forecastChartModel({
    models: desk.model.models,
    days: desk.model.days,
    from,
    today: to,
    aheadDays: ahead,
    phases: desk.settings.waterPhases ?? [],
    trend: desk.trend,
  });
  const seen = desk.weights.filter((w) => w.date >= from && w.date <= addDays(to, ahead)).map((w) => w.kg);
  seen.push(...dateRange(from, to).flatMap((d) => desk.trendOn(d) ?? []));
  const now = chart ? continued(dayView(chart, chart.dates.length - 1)) : [];
  return {
    chart,
    end: now.at(-1) ?? null,
    // From the last day, whatever day is chosen: the scale does not move while going through the days.
    range: niceRange([...seen, ...now.flatMap((p) => [p.lo, p.hi])]),
  };
}

export function curveOf(chart: ReturnType<typeof forecastChartModel>, day: ISODate): TrendPoint[] {
  if (!chart) return [];
  const at = chart.dates.indexOf(day);
  return continued(dayView(chart, at < 0 ? chart.dates.length - 1 : at));
}

export function useForecast(desk: DeskData, from: ISODate, to: ISODate, ahead: Ahead, day: ISODate) {
  const { chart, end, range } = useMemo(
    () => forecastOf(desk, from, to, Number(ahead)),
    [desk, from, to, ahead],
  );
  const curve = useMemo(() => curveOf(chart, day), [chart, day]);
  return { curve, end, range };
}
