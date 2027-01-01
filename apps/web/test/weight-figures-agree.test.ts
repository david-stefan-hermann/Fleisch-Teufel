import {
  addDays,
  buildWeightModel,
  dailyTrend,
  dateRange,
  exponentialTrend,
  trendChange,
  trendOn,
  weeklyTrend,
  weightTrend,
  WEEKLY_TREND_DAYS,
  type DailyRow,
  type ModelDay,
  type WaterPhase,
} from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { dayView, forecastChartModel } from '@/features/progress/forecastChart';
import { buildChart } from '@/features/reports/chartData';

/*
 * One set of weigh-ins, every place that shows the weight: line, tiles, rates, the begin of the forecast and the
 * comparison say the same.
 */
const START = '2026-06-01';
const LAST = 160;
const day = (n: number) => addDays(START, n);
const TODAY = day(LAST);
const phase: WaterPhase = { kind: 'creatine_load', start: day(100), days: 7, bufferDays: 3, offsetKg: null };
const water = (n: number) => (n < 100 ? 0 : Math.min(1, (n - 99) / 7) * 1.4);
const noise = (n: number) => [0.3, -0.4, 0.1, 0.5, -0.2, -0.3, 0][(n * 5) % 7]!;

function person(weighs: (n: number) => boolean, phases: WaterPhase[]) {
  const days: ModelDay[] = Array.from({ length: LAST + 1 }, (_, n) => ({
    date: day(n),
    kg: weighs(n) ? Math.round((88 - n * 0.06 + noise(n) + (phases.length ? water(n) : 0)) * 10) / 10 : null,
    kcal: n % 11 === 10 ? null : 1950,
  }));
  const weights = days.flatMap((d) => (d.kg === null ? [] : [{ date: d.date, kg: d.kg }]));
  return { days, weights, phases, trend: exponentialTrend(weights) };
}

describe.each([
  ['weighed daily', person(() => true, [])],
  ['weighed every nine days, today not', person((n) => n % 9 === 0, [])],
  ['weighed daily, with a creatine phase', person(() => true, [phase])],
  ['weighed every four days, with a creatine phase', person((n) => n % 4 === 0, [phase])],
])('the weight figures agree: %s', (_name, { days, weights, phases, trend }) => {
  const latest = trend.at(-1)!;

  it('the line of the reports, of the history view and under the forecast is one', () => {
    const from = day(LAST - 29);
    const line = dailyTrend(trend, from, TODAY).map((p) => p.kg);
    const rows = dateRange(from, TODAY).map(
      (date) =>
        ({ date, weightKg: weights.find((w) => w.date === date)?.kg ?? null, logged: false }) as DailyRow,
    );
    expect(buildChart(rows, 'weight', {}, { trend }).data[2]).toEqual(line);
    const chart = forecastChartModel({
      models: {
        kcal: buildWeightModel({ days, mode: 'kcal', startMaintenance: 2400, phases })!,
        trend: null,
      },
      days,
      from,
      today: TODAY,
      aheadDays: 14,
      trend,
      phases,
    })!;
    expect(chart.trend.filter((p) => p.i >= 0).map((p) => p.kg)).toEqual(line);
    expect(line.at(-1)).toBe(latest.kg);

    // The forecast of any day begins where the trend stood on it, without width.
    for (const back of [0, 1, 5, 12]) {
      const view = dayView(chart, chart.dates.length - 1 - back);
      const known = trend.findLast((p) => p.date <= view.date)!.kg;
      expect(view.trend).toBe(known);
      expect(view.before.at(-1)).toEqual({ i: view.index, kg: known });
      expect(view.curve[0]).toMatchObject({ i: view.index, trend: known, lo: known, hi: known });
    }
  });

  it('a change is the difference of two points of the line, a rate that change per week', () => {
    for (const back of [6, 29, 45]) {
      const from = day(LAST - back);
      const change = weightTrend(weights, from, TODAY, phases);
      const drawn = latest.kg - trendOn(trend, addDays(from, -1))!;
      if (latest.date < from) expect(change).toBeNull();
      else if (phases.length === 0) expect(change).toBeCloseTo(drawn, 1);
      // The change leaves the water of a phase out, the line does not: three weeks behind one they agree again.
      else if (from >= day(130)) expect(Math.abs(change! - drawn)).toBeLessThan(0.2);
    }
    const from = addDays(TODAY, 1 - WEEKLY_TREND_DAYS);
    expect(weeklyTrend(weights, TODAY, phases)).toBe(
      trendChange({ weights, from, to: TODAY, phases })!.weeklyKg,
    );
  });
});
