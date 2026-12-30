import {
  addDays,
  buildWeightModel,
  exponentialTrend,
  trendOn,
  weightOn,
  type ModelDay,
  type ModelParams,
} from '@ft/shared';
import { describe, expect, it } from 'vitest';
import {
  aheadDaysFor,
  curvePath,
  dayView,
  forecastChartModel,
  niceRange,
} from '@/features/progress/forecastChart';

const START = '2026-09-01';
const TODAY = '2026-11-23';
const FIXED: ModelParams = { obs: 0.3, ql: 0.02, qb: 5, qg: 0.005 };

/** 84 days losing on 2 000 kcal against 2 400: weighed on most days, every day logged but every ninth. */
const days: ModelDay[] = Array.from({ length: 84 }, (_, i) => ({
  date: addDays(START, i),
  kg: i % 4 === 3 ? null : Math.round((85 - (i * 400) / 7700 + (i % 3) * 0.2) * 10) / 10,
  kcal: i % 9 === 8 ? null : 2000,
}));
const kcal = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2400, params: FIXED })!;
const trend = buildWeightModel({ days, mode: 'trend', params: { ...FIXED, qb: 0.001 } })!;
const models = { kcal, trend };
/** What the figures call "Trend". */
const line = exponentialTrend(days.flatMap((d) => (d.kg === null ? [] : [{ date: d.date, kg: d.kg }])));

describe('forecast chart', () => {
  it('needs a model with a forecast inside the period', () => {
    expect(
      forecastChartModel({ models: null, days, from: START, today: TODAY, aheadDays: 14, trend: line }),
    ).toBeNull();
    const m = forecastChartModel({ models, days, from: START, today: TODAY, aheadDays: 14, trend: line })!;
    // The first three weeks have no forecast: the chart begins with the data, the choice three weeks later.
    expect(m.dates[0]).toBe(START);
    expect(m.dates.at(-1)).toBe(TODAY);
    expect(m.firstChoice).toBe(21);
  });

  it('marks the days of creatine phases, clipped to the chart', () => {
    const phase = (start: string) => ({
      kind: 'creatine_load' as const,
      start,
      days: 7,
      bufferDays: 3,
      offsetKg: null,
    });
    const m = forecastChartModel({
      models,
      days,
      from: '2026-10-25',
      today: TODAY,
      aheadDays: 14,
      trend: line,
      phases: [phase('2026-10-20'), phase('2026-11-10'), phase('2026-12-05'), phase('2026-12-30')],
    })!;
    // 20.10. to 29.10. from the first day; 10.11. to 19.11.; 5.12. to 7.12. (the right edge); 30.12. is outside.
    expect(m.regions).toEqual([
      { from: 0, to: 4 },
      { from: 16, to: 25 },
      { from: 41, to: 43 },
    ]);
    expect(
      forecastChartModel({ models, days, from: START, today: TODAY, aheadDays: 14, trend: line })!.regions,
    ).toEqual([]);
  });

  it('begins at the period when the data begins earlier', () => {
    const m = forecastChartModel({
      models,
      days,
      from: '2026-10-25',
      today: TODAY,
      aheadDays: 14,
      trend: line,
    })!;
    expect(m.dates).toHaveLength(30);
    expect(m.firstChoice).toBe(0);
    expect(m.weights[0]!.i).toBeGreaterThanOrEqual(0);
    // The day before the period leads the line in from the axis.
    expect(m.trend.map((t) => t.i)).toEqual(Array.from({ length: 31 }, (_, k) => k - 1));
    expect(m.maintenance[0]!.i).toBe(-1);
    // Without an earlier day it begins with the first weigh-in.
    const all = forecastChartModel({ models, days, from: START, today: TODAY, aheadDays: 14, trend: line })!;
    expect(all.trend[0]!.i).toBe(0);
    expect(all.maintenance[0]!.i).toBe(0);
  });

  it('draws the trend the figures show, and every forecast begins on it', () => {
    const m = forecastChartModel({ models, days, from: START, today: TODAY, aheadDays: 14, trend: line })!;
    for (const t of m.trend) expect(t.kg).toBe(trendOn(line, addDays(START, t.i)));
    for (let i = m.firstChoice; i < m.dates.length; i++) {
      const v = dayView(m, i);
      expect(v.trend).toBe(weightOn(line, m.dates[i]!));
      expect(v.curve[0]!.trend).toBe(v.trend);
      expect(v.plain[0]!.trend).toBe(v.trend);
      // The band opens from the line.
      expect([v.curve[0]!.lo, v.curve[0]!.hi]).toEqual([v.trend, v.trend]);
      // The strong line ends there too.
      expect(v.before.at(-1)).toEqual({ i, kg: v.trend });
    }
  });

  it('shows a past day between two weigh-ins as it was known then, and how it went on', () => {
    const m = forecastChartModel({ models, days, from: START, today: TODAY, aheadDays: 14, trend: line })!;
    // Every fourth day nobody weighed: the day before holds, the line itself is already on its way.
    const v = dayView(m, 39);
    expect(v.weighed).toBeNull();
    expect(v.before.slice(-2)).toEqual([
      { i: 38, kg: v.trend },
      { i: 39, kg: v.trend },
    ]);
    expect(v.after[0]).toEqual({ i: 38, kg: v.trend });
    expect(v.after[1]!.kg).not.toBe(v.trend);
    // Today: nothing after it.
    const today = dayView(m, m.dates.length - 1);
    expect(today.after).toEqual([]);
    expect(today.before.map((b) => b.i).at(-1)).toBe(m.dates.length - 1);
  });

  it('moves the forecast as fast as the weight moves, without a jump to another level', () => {
    const m = forecastChartModel({ models, days, from: START, today: TODAY, aheadDays: 14, trend: line })!;
    const { curve } = dayView(m, m.dates.length - 1);
    const perWeek = curve[14]!.trend - curve[7]!.trend;
    expect(perWeek).toBeCloseTo((-400 * 7) / 7700, 1);
    // The days since the last weigh-in come with the first step.
    expect(curve[8]!.trend - curve[1]!.trend).toBeCloseTo(perWeek, 1);
  });

  it('puts the credited training on the maintenance and the eating too, as on bars and budget', () => {
    const trained = days.map((d) => (d.kcal === null ? d : { ...d, trainingKcal: 300 }));
    const of = (list: ModelDay[]) =>
      dayView(
        forecastChartModel({ models, days: list, from: START, today: TODAY, aheadDays: 14, trend: line })!,
        80,
      );
    expect(of(trained).maintenance! - of(days).maintenance!).toBeCloseTo(300);
    expect(of(trained).eaten).toBe(2300);
  });

  it('draws the kcal of the days inside the chart from 0', () => {
    const day = (date: string) => ({
      date,
      kcal: 2600,
      budget: 2500,
      complete: true,
      verdict: 'ok' as const,
    });
    const dates = ['2026-10-24', '2026-10-25', TODAY];
    const m = forecastChartModel({
      models,
      days,
      from: '2026-10-25',
      today: TODAY,
      aheadDays: 14,
      trend: line,
      kcal: { days: dates.map(day), budgets: dates.map((date) => ({ date, budget: 2500 })) },
    })!;
    expect(m.kcal).toEqual([
      { i: 0, kcal: 2600, verdict: 'ok' },
      { i: 29, kcal: 2600, verdict: 'ok' },
    ]);
    expect(m.budget.map((b) => b.i)).toEqual([0, 29]);
    expect(m.kcalRange).toEqual([0, 3000]);
  });

  it('draws the forecast of every chosen day up to the right edge', () => {
    const m = forecastChartModel({
      models,
      days,
      from: '2026-10-25',
      today: TODAY,
      aheadDays: 14,
      trend: line,
    })!;
    const today = dayView(m, 29);
    expect(today.curve[0]!.i).toBe(29);
    // One day more: the curve runs out of the edge.
    expect(today.curve.at(-1)!.i).toBe(29 + 15);
    expect(today.end!.date).toBe(addDays(TODAY, 14));
    const past = dayView(m, 5);
    expect(past.curve[0]!.i).toBe(5);
    expect(past.curve.at(-1)!.i).toBe(29 + 15);
    expect(past.end!.date).toBe(addDays(TODAY, 14));
    expect(past.plain.at(-1)!.i).toBe(29 + 15);
    // Losing: the forecast ends lower, inside its band.
    expect(past.end!.trend).toBeLessThan(past.trend!);
    expect(past.end!.band[0]).toBeLessThan(past.end!.trend);
    expect(past.end!.band[1]).toBeGreaterThan(past.end!.trend);
    expect(past.eaten).toBe(2000);
  });

  it('keeps the y range when another day is chosen and includes today’s band', () => {
    const m = forecastChartModel({
      models,
      days,
      from: '2026-10-25',
      today: TODAY,
      aheadDays: 14,
      trend: line,
    })!;
    const v = dayView(m, 29);
    expect(m.yRange[0]).toBeLessThanOrEqual(v.end!.band[0]);
    expect(m.yRange[1]).toBeGreaterThanOrEqual(Math.max(...m.weights.map((w) => w.kg)));
    expect(m.yRange[1]).toBeGreaterThanOrEqual(v.trend!);
  });

  it('clamps a choice before the first forecast', () => {
    const m = forecastChartModel({ models, days, from: START, today: TODAY, aheadDays: 14, trend: line })!;
    expect(dayView(m, 3).index).toBe(21);
  });

  it('looks a week ahead in the 7-day view, else two', () => {
    expect(aheadDaysFor(7)).toBe(7);
    expect(aheadDaysFor(30)).toBe(14);
    expect(aheadDaysFor(Infinity)).toBe(14);
  });

  it('rounds the y range outward, at least a kilogram high', () => {
    expect(niceRange([80.2, 80.4])).toEqual([79.5, 81]);
    expect(niceRange([75, 84])).toEqual([74, 86]);
  });

  it('draws a curve through the points, not connected dots', () => {
    expect(curvePath([])).toBe('');
    expect(
      curvePath([
        [0, 0],
        [10, 5],
      ]),
    ).toBe('M0.0,0.0L10.0,5.0');
    const d = curvePath([
      [0, 0],
      [10, 10],
      [20, 0],
    ]);
    expect(d.startsWith('M0.0,0.0C')).toBe(true);
    expect(d.endsWith('20.0,0.0')).toBe(true);
    expect(d.match(/C/g)).toHaveLength(2);
    // A step: the curve stays between the values, it does not swing over them.
    const step = curvePath([
      [0, 10],
      [10, 10],
      [20, 50],
      [30, 50],
    ]);
    for (const y of step.match(/,([\d.-]+)/g)!.map((v) => Number(v.slice(1)))) {
      expect(y).toBeGreaterThanOrEqual(10);
      expect(y).toBeLessThanOrEqual(50);
    }
  });
});
