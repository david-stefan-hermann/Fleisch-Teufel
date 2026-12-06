import { describe, expect, it } from 'vitest';
import { addDays } from '../src/dates.js';
import {
  exponentialTrend,
  fiveWeekForecast,
  linearTrend,
  movingAverage,
  segmentedTrend,
  weightOn,
} from '../src/forecast.js';

describe('forecast', () => {
  it('projects 35 days of the current balance', () => {
    const f = fiveWeekForecast({ currentWeightKg: 80, netKcal: 1700, maintenanceKcal: 2250 });
    expect(f.deltaKg).toBeCloseTo(-2.5);
    expect(f.kg).toBeCloseTo(77.5);
  });

  it('smooths with an exponential trend and bridges gaps', () => {
    const t = exponentialTrend([
      { date: '2026-10-01', kg: 80 },
      { date: '2026-10-02', kg: 81 },
      { date: '2026-10-12', kg: 81 },
    ]);
    expect(t[0]!.kg).toBe(80);
    expect(t[1]!.kg).toBeCloseTo(80.1);
    // 10 days gap → stronger pull towards the new value
    expect(t[2]!.kg).toBeGreaterThan(80.5);
  });

  it('computes a calendar-window moving average', () => {
    const ma = movingAverage(
      [
        { date: '2026-10-01', kg: 80 },
        { date: '2026-10-05', kg: 82 },
        { date: '2026-10-09', kg: 84 },
      ],
      7,
    );
    expect(ma.map((p) => p.kg)).toEqual([80, 81, 83]);
  });

  it('fits a linear trend', () => {
    const lt = linearTrend([
      { date: '2026-10-01', kg: 80 },
      { date: '2026-10-11', kg: 79 },
    ])!;
    expect(lt.slopePerDay).toBeCloseTo(-0.1);
    expect(linearTrend([{ date: '2026-10-01', kg: 80 }])).toBeNull();
  });

  it('finds the latest weight on or before a date', () => {
    const pts = [
      { date: '2026-10-01', kg: 80 },
      { date: '2026-10-05', kg: 79 },
    ];
    expect(weightOn(pts, '2026-10-04')).toBe(80);
    expect(weightOn(pts, '2026-10-09')).toBe(79);
    expect(weightOn(pts, '2026-09-01')).toBeUndefined();
  });
});

describe('segmentedTrend', () => {
  // A wobbly line: −0.1 kg a day plus a fixed pattern of noise.
  const noise = [0.2, -0.1, 0.05, -0.15, 0.1, 0, -0.05, 0.15, -0.2, 0.1];
  const line = (from: number, to: number, jump = 0) =>
    Array.from({ length: to - from + 1 }, (_, i) => {
      const d = from + i;
      return { date: addDays('2026-11-01', d), kg: 90 - 0.1 * d + noise[d % noise.length]! + jump };
    });

  it('equals linearTrend with one segment', () => {
    const pts = line(0, 20);
    const a = segmentedTrend([pts])!;
    const b = linearTrend(pts)!;
    expect(a.slopePerDay).toBeCloseTo(b.slopePerDay, 10);
    expect(a.slopeSePerDay).toBeCloseTo(b.slopeSePerDay, 10);
    expect(a.offsets).toEqual([null]);
  });

  it('finds the common slope and the jump between two segments', () => {
    const exact = (from: number, to: number, jump: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({
        date: addDays('2026-11-01', from + i),
        kg: 90 - 0.1 * (from + i) + jump,
      }));
    const t = segmentedTrend([exact(0, 13, 0), exact(24, 37, 1.2)])!;
    expect(t.slopePerDay).toBeCloseTo(-0.1, 10);
    expect(t.offsets[1]).toBeCloseTo(1.2, 10);
  });

  it('ignores a segment of one point for the slope and handles empty segments', () => {
    const a = line(0, 20);
    const one = segmentedTrend([a, [{ date: addDays('2026-11-01', 30), kg: 50 }]])!;
    expect(one.slopePerDay).toBeCloseTo(linearTrend(a)!.slopePerDay, 10);
    const empty = segmentedTrend([a, []])!;
    expect(empty.slopePerDay).toBeCloseTo(linearTrend(a)!.slopePerDay, 10);
    expect(empty.offsets).toEqual([null, null]);
    expect(segmentedTrend([[a[0]!], []])).toBeNull();
    expect(segmentedTrend([])).toBeNull();
  });

  it('subtracts a fixed jump instead of estimating it', () => {
    const before = line(0, 13);
    const after = line(24, 37, 1.5);
    const t = segmentedTrend([before, after], [null, 1.5])!;
    const shifted = linearTrend([...before, ...after.map((p) => ({ ...p, kg: p.kg - 1.5 }))])!;
    expect(t.slopePerDay).toBeCloseTo(shifted.slopePerDay, 10);
    expect(t.slopeSePerDay).toBeCloseTo(shifted.slopeSePerDay, 10);
    expect(t.offsets[1]).toBe(1.5);
    expect(segmentedTrend([before, after], [null, null])).toEqual(segmentedTrend([before, after]));
  });

  it('estimates a free jump after a fixed one', () => {
    const exact = (from: number, to: number, jump: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({
        date: addDays('2026-11-01', from + i),
        kg: 90 - 0.1 * (from + i) + jump,
      }));
    const t = segmentedTrend([exact(0, 9, 0), exact(20, 29, 1), exact(40, 49, 0.4)], [null, 1, null])!;
    expect(t.slopePerDay).toBeCloseTo(-0.1, 10);
    expect(t.offsets[1]).toBe(1);
    expect(t.offsets[2]).toBeCloseTo(-0.6, 10);
  });
});
