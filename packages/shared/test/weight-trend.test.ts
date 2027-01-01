import { describe, expect, it } from 'vitest';
import { addDays, dateRange, diffDays } from '../src/dates.js';
import { exponentialTrend, trendOn, weightOn, type WeightPoint } from '../src/forecast.js';
import { weightTrend } from '../src/reports.js';
import type { WaterPhase } from '../src/schemas.js';
import { trendChange, weeklyTrend, weightsWithoutWater } from '../src/weightTrend.js';

const START = '2026-10-01';
const day = (n: number) => addDays(START, n);
/** `perDay` kg a day from 90 kg, a wobble of 0.3 kg, `extra` on top. */
const line = (
  to: number,
  perDay: number,
  opts: { every?: number; extra?: (d: number) => number } = {},
): WeightPoint[] =>
  Array.from({ length: to + 1 }, (_, d) => d)
    .filter((d) => d % (opts.every ?? 1) === 0)
    .map((d) => ({
      date: day(d),
      kg: 90 + perDay * d + [0.3, -0.3, 0.1, -0.2, 0.2, -0.1][d % 6]! + (opts.extra?.(d) ?? 0),
    }));

describe('weeklyTrend', () => {
  it('is the change of the trend per week', () => {
    expect(weeklyTrend(line(90, -0.1), day(90))).toBeCloseTo(-0.7, 1);
    expect(weeklyTrend(line(90, 0.03), day(90))).toBeCloseTo(0.21, 1);
    // Weighed once a week.
    expect(weeklyTrend(line(91, -0.1, { every: 7 }), day(91))).toBeCloseTo(-0.7, 1);
  });

  it('is the same number the trend of the page gives over the same days', () => {
    const weights = line(90, -0.1);
    const trend = exponentialTrend(weights);
    const by = weightOn(trend, day(90))! - weightOn(trend, day(61))!;
    expect(weeklyTrend(weights, day(90))).toBeCloseTo((by / 29) * 7, 2);
    expect(trendChange({ weights, from: day(61), to: day(90) })!.weeklyKg).toBe(
      weeklyTrend(weights, day(90)),
    );
  });

  it('a wrong last weigh-in moves it little', () => {
    const weights = line(90, -0.05);
    const off = [...weights.slice(0, -1), { date: day(90), kg: weights.at(-1)!.kg + 2 }];
    expect(Math.abs(weeklyTrend(off, day(90))! - weeklyTrend(weights, day(90))!)).toBeLessThan(0.06);
  });

  it('has no value from too few weigh-ins, and none in the first three weeks of a trend', () => {
    expect(weeklyTrend([], day(0))).toBeNull();
    expect(
      weeklyTrend(
        [
          { date: day(0), kg: 90 },
          { date: day(28), kg: 88 },
        ],
        day(28),
      ),
    ).toBeNull();
    expect(weeklyTrend(line(20, -0.1), day(20))).toBeNull();
    // From then on close to the truth, though the trend still catches up.
    const first = weeklyTrend(line(21, -0.1), day(21))!;
    expect(first).toBeLessThan(-0.45);
    expect(first).toBeGreaterThan(-0.95);
    // No weigh-in for weeks: nothing about these days.
    expect(weeklyTrend(line(60, -0.1), day(95))).toBeNull();
  });

  it('begins anew after a long pause', () => {
    const old = line(30, 0).map((w) => ({ ...w, date: addDays(w.date, -400), kg: 70 }));
    expect(weeklyTrend([...old, ...line(40, -0.1)], day(40))).toBe(weeklyTrend(line(40, -0.1), day(40)));
    expect(weeklyTrend([...old, ...line(10, -0.1)], day(10))).toBeNull();
  });
});

describe('trendChange', () => {
  it('takes the trend before the period along: one week, also with a single weigh-in in it', () => {
    const weights = line(60, -0.1);
    expect(trendChange({ weights, from: day(50), to: day(56) })!.kg).toBeCloseTo(-0.6, 1);
    // Weighed rarely: from the value of the line on the first day, not from the weigh-in before it.
    const rare = line(60, -0.1, { every: 6 });
    const points = exponentialTrend(rare);
    expect(trendChange({ weights: rare, from: day(39), to: day(60) })!.kg).toBeCloseTo(
      points.at(-1)!.kg - trendOn(points, day(39))!,
      2,
    );
    // Less than a week apart: no rate of it.
    expect(trendChange({ weights, from: day(50), to: day(56) })!.weeklyKg).toBeNull();
    const weekly = line(63, -0.1, { every: 7 });
    const one = weightTrend(weekly, day(57), day(63))!;
    expect(one).toBeLessThan(-0.5);
    expect(one).toBeGreaterThan(-0.9);
  });

  it('"Veränderung" counts both days of its period: seven days are seven steps, and weeks add up', () => {
    const weights = line(90, -0.1);
    const change = (from: number, to: number) => weightTrend(weights, day(from), day(to))!;
    expect(change(84, 90)).toBeCloseTo(-0.7, 1);
    expect(change(84, 90)).toBe(trendChange({ weights, from: day(83), to: day(90) })!.kg);
    expect(Math.abs(change(77, 83) + change(84, 90) - change(77, 90))).toBeLessThan(0.02);
    // The only weigh-in is the one of the day before: nothing is known about the period.
    expect(weightTrend(line(60, -0.1), day(61), day(67))).toBeNull();
  });

  it('null for a period without a weigh-in and for a trend that has just begun', () => {
    expect(weightTrend(line(30, -0.1), day(31), day(37))).toBeNull();
    expect(weightTrend(line(5, -0.1), day(0), day(6))).toBeNull();
    expect(weightTrend(line(30, -0.1), day(-20), day(-14))).toBeNull();
  });

  it('never gives -0', () => {
    const flat = dateRange(day(0), day(40)).map((date) => ({ date, kg: 80 }));
    expect(Object.is(trendChange({ weights: flat, from: day(20), to: day(40) })!.weeklyKg, 0)).toBe(true);
  });
});

describe('with creatine phases', () => {
  const load = (offsetKg: number | null = null): WaterPhase => ({
    kind: 'creatine_load',
    start: day(60),
    days: 7,
    bufferDays: 3,
    offsetKg,
  });
  const water = (d: number) => (d < 60 ? 0 : 1.2 * Math.min(1, (d - 59) / 6));
  const weights = line(120, -0.1, { extra: water });

  it('takes the water out', () => {
    expect(weeklyTrend(weights, day(85))!).toBeGreaterThan(-0.55);
    expect(weeklyTrend(weights, day(85), [load()])).toBeCloseTo(-0.7, 1);
    expect(weeklyTrend(weights, day(85), [load(1.2)])).toBeCloseTo(-0.7, 1);
    // The jump set by hand counts.
    expect(weeklyTrend(weights, day(85), [load(0)])!).toBeGreaterThan(-0.55);
    expect(weightTrend(weights, day(55), day(80), [load()])).toBeCloseTo(-2.5, 0);
  });

  it('ends before a phase whose jump is not known yet', () => {
    const now = weights.filter((w) => w.date <= day(73));
    expect(weightsWithoutWater(now, [load()]).at(-1)!.date).toBe(day(59));
    expect(weeklyTrend(now, day(73), [load()])).toBeCloseTo(-0.7, 1);
    expect(weightTrend(now, day(70), day(73), [load()])).toBeNull();
    // Set by hand it goes on.
    expect(weightsWithoutWater(now, [load(1.2)]).at(-1)!.date).toBe(day(73));
  });

  it('begins after a phase whose jump stays unknown', () => {
    const rare = [
      ...weights.filter((w) => w.date < day(60)),
      ...weights.filter((w) => diffDays(START, w.date) > 70 && diffDays(START, w.date) % 14 === 0),
    ].filter((w) => w.date <= day(99));
    expect(weightsWithoutWater(rare, [load()])[0]!.date).toBe(day(84));
  });

  it('a phase before all weigh-ins changes nothing', () => {
    const late = weights.filter((w) => w.date >= day(75));
    expect(weightsWithoutWater(late, [load()])).toEqual(late);
  });
});
