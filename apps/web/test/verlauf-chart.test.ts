import { addDays } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import {
  axisTicks,
  blockTicks,
  CHART_W,
  chartHeight,
  fitTicks,
  dayAxis,
  gridLines,
  thinThumbs,
  WEIGHT_PAD,
  daySpan,
  yScale,
} from '../src/features/progress/verlauf/verlaufChart';
import { kcalRange, stepPath } from '../src/lib/kcalChart';

describe('history chart model', () => {
  it('maps days to x and back, clamped to the last day that can be chosen', () => {
    const axis = dayAxis('2026-12-01', '2026-12-31');
    const plotW = CHART_W - WEIGHT_PAD.left - WEIGHT_PAD.right;
    expect(axis.span).toBe(30);
    expect(axis.dayW).toBeCloseTo(plotW / 31);
    expect(axis.x('2026-12-01')).toBeCloseTo(WEIGHT_PAD.left + axis.dayW / 2);
    for (const d of ['2026-12-01', '2026-12-10', '2026-12-31']) expect(axis.dayAt(axis.x(d))).toBe(d);
    // A little to the side still picks the same day.
    expect(axis.dayAt(axis.x('2026-12-10') + axis.dayW * 0.4)).toBe('2026-12-10');
    expect(axis.dayAt(0)).toBe('2026-12-01');
    expect(axis.dayAt(CHART_W)).toBe('2026-12-31');
    // The forecast days right of today cannot be chosen.
    expect(axis.dayAt(axis.x('2026-12-25'), '2026-12-18')).toBe('2026-12-18');
  });

  it('gives a picture only to photo days at least 50 px apart', () => {
    const x = (d: string) => Number(d.slice(8, 10)) * 20;
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-08'].map((date) => ({
      date,
    }));
    expect(thinThumbs(days, x).map((d) => d.thumb)).toEqual([true, false, false, true, true]);
  });

  it('labels months for long periods and Mondays for short ones', () => {
    expect(axisTicks('2026-06-21', '2027-01-01').map((t) => t.date)).toEqual([
      '2026-07-01',
      '2026-08-01',
      '2026-09-01',
      '2026-10-01',
      '2026-11-01',
      '2026-12-01',
      '2027-01-01',
    ]);
    const short = axisTicks('2026-11-19', '2026-12-18');
    expect(short.every((t) => t.kind === 'day')).toBe(true);
    expect(short.map((t) => t.date)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
  });

  it('scales values and finds grid lines and kcal ranges', () => {
    const y = yScale([80, 90], 0, 100);
    expect(y(90)).toBe(0);
    expect(y(85)).toBe(50);
    expect(gridLines([84.5, 88], 1)).toEqual([85, 86, 87, 88]);
    // Bars begin at 0, however close together their tops are.
    expect(kcalRange([1600, 1900])).toEqual({ range: [0, 2000], step: 500 });
    expect(kcalRange([2000, 2200])).toEqual({ range: [0, 3000], step: 1000 });
    expect(kcalRange([])).toEqual({ range: [0, 500], step: 500 });
  });

  it('without air the first day stands on the axis and the last one at the edge', () => {
    const axis = dayAxis('2026-12-01', '2026-12-31', WEIGHT_PAD, CHART_W, false);
    expect(axis.x('2026-12-01')).toBe(WEIGHT_PAD.left);
    expect(axis.x('2026-12-31')).toBeCloseTo(CHART_W - WEIGHT_PAD.right);
    for (const d of ['2026-12-01', '2026-12-10', '2026-12-31']) expect(axis.dayAt(axis.x(d))).toBe(d);
    // A single day has nothing to span.
    const one = dayAxis('2026-12-01', '2026-12-01', WEIGHT_PAD, CHART_W, false);
    expect(one.dayAt(one.x('2026-12-01'))).toBe('2026-12-01');
  });

  it('names blocks by their days as far as they fit, always the newest', () => {
    const blocks = Array.from({ length: 13 }, (_, k) => ({
      from: addDays('2026-10-01', k * 7),
      to: addDays('2026-10-01', k * 7 + 6),
    }));
    const wide = dayAxis('2026-10-01', addDays('2026-10-01', 90 + 14));
    const some = blockTicks(blocks, wide, WEIGHT_PAD.left, CHART_W);
    expect(some.at(-1)!.from).toBe(blocks.at(-1)!.from);
    expect(some.length).toBeLessThan(blocks.length);
    some.slice(1).forEach((t, k) => expect(t.x - some[k]!.x).toBeGreaterThan(92));
    const few = dayAxis('2026-10-01', '2026-11-11');
    expect(blockTicks(blocks.slice(0, 4), few, WEIGHT_PAD.left, CHART_W)).toHaveLength(4);
    // A year on a phone: the newest block is close to the edge, its label stays inside.
    const year = Array.from({ length: 52 }, (_, k) => ({
      from: addDays('2026-01-01', k * 7),
      to: addDays('2026-01-01', k * 7 + 6),
    }));
    const phone = dayAxis('2026-01-01', addDays('2026-01-01', 363 + 14), WEIGHT_PAD, 358);
    const names = blockTicks(year, phone, WEIGHT_PAD.left, 358);
    expect(names.at(-1)!.x).toBeLessThanOrEqual(358 - 46);
    names.slice(1).forEach((t, k) => expect(t.x - names[k]!.x).toBeGreaterThan(92));
  });

  it('draws the budget as steps, level over each day', () => {
    expect(
      stepPath([
        { x0: 0, x1: 10, y: 5 },
        { x0: 10, x1: 20, y: 8 },
        { x0: 30, x1: 40, y: 8 },
      ]),
    ).toBe('M0.0,5.0H10.0L10.0,8.0H20.0M30.0,8.0H40.0');
  });

  it('places a bar over its days inside the axis', () => {
    const axis = dayAxis('2026-12-02', '2026-12-31');
    const s = daySpan('2026-11-30', '2026-12-06', axis)!;
    expect(s.x0).toBeCloseTo(axis.x('2026-12-02') - axis.dayW / 2);
    expect(s.x1).toBeCloseTo(axis.x('2026-12-06') + axis.dayW / 2);
    expect(daySpan('2027-01-04', '2027-01-10', axis)).toBeNull();
  });
});

describe('charts in screen pixels', () => {
  it('keeps the height of a computer and a floor on a phone', () => {
    expect(chartHeight(1200, 420, 280)).toBe(420);
    expect(chartHeight(720, 420, 280)).toBe(336);
    expect(chartHeight(358, 420, 280)).toBe(280);
  });

  it('leaves out x labels that would touch and keeps the last one inside', () => {
    const ticks = ['a', 'b', 'c', 'd'].map((date) => ({ date }));
    const x: Record<string, number> = { a: 44, b: 70, c: 90, d: 299 };
    expect(fitTicks(ticks, (d) => x[d]!, 300).map((t) => [t.date, t.x])).toEqual([
      ['a', 44],
      ['c', 90],
      ['d', 282],
    ]);
  });
});
