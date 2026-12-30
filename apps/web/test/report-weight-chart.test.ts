import { addDays, exponentialTrend, trendOn, type DailyRow } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { buildChart } from '@/features/reports/chartData';

describe('the weight in the reports', () => {
  it('has the weigh-ins as points and the trend of all weigh-ins as its line, on every day of the period', () => {
    const day = (n: number) => addDays('2026-11-01', n);
    const weights = [0, 6, 12, 18, 24, 30].map((n) => ({ date: day(n), kg: 85 - n * 0.1 }));
    const trend = exponentialTrend(weights);
    const rows = Array.from({ length: 10 }, (_, k) => {
      const date = day(14 + k);
      const weightKg = weights.find((w) => w.date === date)?.kg ?? null;
      return { date, weightKg, logged: false } as DailyRow;
    });
    const { data, series, hasData } = buildChart(rows, 'weight', {}, { trend });
    expect(series.map((s) => [s.label, s.kind])).toEqual([
      ['Gewicht', 'points'],
      ['Trend', 'line'],
    ]);
    expect(data[1]!.filter((v) => v !== null)).toEqual([85 - 1.8]);
    expect(data[2]).toEqual(rows.map((r) => trendOn(trend, r.date)));
    expect(hasData).toBe(true);
  });
});
