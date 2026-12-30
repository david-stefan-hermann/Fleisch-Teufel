import { describe, expect, it } from 'vitest';
import { addDays } from '../src/dates.js';
import {
  continueTrend,
  dailyTrend,
  exponentialTrend,
  fiveWeekForecast,
  segmentedTrend,
  trendOn,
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

  it('dailyTrend and trendOn: the points at the weigh-ins, the way between them, held after the last', () => {
    const t = exponentialTrend([
      { date: '2026-10-03', kg: 80 },
      { date: '2026-10-07', kg: 82 },
    ]);
    const [a, b] = t.map((p) => p.kg) as [number, number];
    const daily = dailyTrend(t, '2026-10-01', '2026-10-09');
    expect(daily.map((p) => p.date)).toEqual([3, 4, 5, 6, 7, 8, 9].map((d) => `2026-10-0${d}`));
    expect(daily[0]!.kg).toBe(a);
    expect(daily[2]!.kg).toBeCloseTo((a + b) / 2, 10);
    expect(daily.slice(4).map((p) => p.kg)).toEqual([b, b, b]);
    for (const p of daily) expect(trendOn(t, p.date)).toBe(p.kg);
    expect(trendOn(t, '2026-10-02')).toBeUndefined();
    // Today and on every weigh-in it is what was known then.
    for (const d of ['2026-10-03', '2026-10-07', '2026-10-09']) expect(trendOn(t, d)).toBe(weightOn(t, d));
    // From inside: the value on the way.
    expect(dailyTrend(t, '2026-10-05', '2026-10-05')[0]!.kg).toBeCloseTo((a + b) / 2, 10);
  });

  it('continueTrend: is the trend itself when the weigh-ins come as expected', () => {
    const past = Array.from({ length: 40 }, (_, i) => ({
      date: addDays('2026-08-01', i),
      kg: 90 - i * 0.07,
    }));
    const next = Array.from({ length: 14 }, (_, i) => ({
      date: addDays('2026-08-01', 40 + i),
      kg: 90 - (40 + i) * 0.07,
    }));
    const start = exponentialTrend(past).at(-1)!;
    const sds = { levelSd: 0.1, obsSd: 0.4 };
    const line = continueTrend(start, [{ ...past.at(-1)!, ...sds }, ...next.map((p) => ({ ...p, ...sds }))]);
    expect(line[0]).toEqual({ kg: start.kg, sd: 0 });
    const later = exponentialTrend([...past, ...next]).slice(-14);
    later.forEach((p, k) => expect(line[k + 1]!.kg).toBeCloseTo(p.kg, 10));
    // A forecast made four days after the last weigh-in: they count with the next one.
    const held = continueTrend(
      start,
      next.slice(3).map((p) => ({ ...p, ...sds })),
    );
    expect(held[0]!.kg).toBe(start.kg);
    expect(held.at(-1)!.kg).toBeCloseTo(exponentialTrend([...past, ...next.slice(4)]).at(-1)!.kg, 10);
    // The uncertainty opens from the line and stays under that of a single weigh-in.
    line.slice(1).forEach((p, k) => expect(p.sd).toBeGreaterThan(line[k]!.sd));
    expect(line.at(-1)!.sd).toBeLessThan(0.4);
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
    expect(one.slopePerDay).toBeCloseTo(segmentedTrend([a])!.slopePerDay, 10);
    const empty = segmentedTrend([a, []])!;
    expect(empty.slopePerDay).toBeCloseTo(segmentedTrend([a])!.slopePerDay, 10);
    expect(empty.offsets).toEqual([null, null]);
    expect(segmentedTrend([[a[0]!], []])).toBeNull();
    expect(segmentedTrend([])).toBeNull();
  });
});
