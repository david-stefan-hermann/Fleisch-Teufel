import { addDays, type ISODate } from '@ft/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { bandPath, curvePath, runsOf } from '@/components/desktop/glucoseScale';
import { mergeHeld, type Held } from '@/features/desktop/glucose/history';
import type { DeskData } from '@/features/desktop/data/buildDeskData';
import { knownSum, stripMeals } from '@/features/desktop/glucose/meals';
import {
  afterMeal,
  dayStartAt,
  glucoseDays,
  glucoseProfile,
  glucoseRangeOf,
  glucoseStats,
  thinned,
  topOf,
  wallPoints,
} from '@/features/desktop/glucose/readings';
import { LEGEND, rangeText, share } from '@/features/desktop/glucose/words';

/** What the glucose page works out. All values are invented. */

// With clock changes, whatever the machine has (each test file runs in a process of its own).
const zone = process.env.TZ;
process.env.TZ = 'Europe/Berlin';
afterAll(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const MIN = 60_000;
const HOUR = 60 * MIN;
const START = 5;
const DAY = '2026-06-10';

/** A value every five minutes over `[from, to)`; `mgdl` null: nothing was measured then. */
function held(from: number, to: number, mgdl: (at: number) => number | null = () => 120): Held {
  const at: number[] = [];
  const values: number[] = [];
  for (let t = from; t < to; t += 5 * MIN) {
    const v = mgdl(t);
    if (v === null) continue;
    at.push(t);
    values.push(v);
  }
  return { from, to, first: at[0] ?? null, at, mgdl: values };
}
const daysHeld = (n: number, mgdl?: (at: number) => number | null, first: ISODate = DAY) =>
  held(dayStartAt(first, START), dayStartAt(addDays(first, n), START), mgdl);
const USUAL = glucoseRangeOf({ glucoseLowMmol: null, glucoseHighMmol: null });
const stats = (h: Held, n: number, now = h.to, first: ISODate = DAY, range = USUAL) =>
  glucoseStats(glucoseDays(h, first, addDays(first, n - 1), START), { now, first: h.first }, range);

describe('the days', () => {
  it('begin at the hour of the app, so the night belongs to the day before', () => {
    const h = daysHeld(2);
    const [day] = glucoseDays(h, DAY, DAY, START);
    expect(new Date(day!.start).getHours()).toBe(START);
    expect(day!.readings).toHaveLength(288);
    expect(new Date(day!.readings.at(-1)!.at).getHours()).toBe(4);
    expect(day!.readings.at(-1)!.wall).toBe(1435);
  });
  it('have an empty list where nothing was measured', () => {
    const h = daysHeld(3, (t) => (new Date(t - START * HOUR).getDate() === 11 ? null : 120));
    expect(glucoseDays(h, DAY, '2026-06-12', START).map((d) => d.readings.length)).toEqual([288, 0, 288]);
  });
  it.each([
    ['2026-03-28', -60],
    ['2026-10-24', 60],
  ])('of a clock change (%s) lose and count nothing twice', (date, change) => {
    const h = daysHeld(1, undefined, date);
    const [day] = glucoseDays(h, date, date, START);
    const length = (day!.end - day!.start) / MIN;
    expect(length).toBe(1440 + change);
    expect(day!.readings).toHaveLength(length / 5);
    expect(day!.readings.reduce((sum, r) => sum + r.hold, 0)).toBe(length);
    expect(stats(h, 1, h.to, date)!.covered).toBe(1);
    // On the clock 14:00 stands where 14:00 stands on every other day.
    const two = day!.readings.find((r) => new Date(r.at).getHours() === 14)!;
    expect(two.wall).toBe((14 - START) * 60);
    const wall = wallPoints(day!);
    expect(wall.every((p, i) => i === 0 || p.min >= wall[i - 1]!.min)).toBe(true);
    expect(wall.at(-1)!.min).toBeLessThan(1440);
  });
});

describe('the figures', () => {
  it('are null without a reading', () => {
    expect(
      stats(
        daysHeld(1, () => null),
        1,
      ),
    ).toBeNull();
  });
  it('weigh by time, not by the number of readings', () => {
    // Half the day a value every 5 minutes, half of it one every 15.
    const start = dayStartAt(DAY, START);
    const h = daysHeld(1, (t) => {
      const min = (t - start) / MIN;
      return min < 720 ? 100 : min % 15 === 0 ? 200 : null;
    });
    const s = stats(h, 1)!;
    // The last value stands for 5 minutes, not for 15.
    expect(s.mean / 0.0555).toBeCloseTo((720 * 100 + 710 * 200) / 1430, 6);
    expect(s.range!.above).toBeCloseTo(710 / 1430, 6);
  });
  it('take 70 and 180 mg/dl into the range', () => {
    const start = dayStartAt(DAY, START);
    const s = stats(
      daysHeld(1, (t) => [69, 70, 180, 181][Math.floor((t - start) / (6 * HOUR))]!),
      1,
    )!;
    expect(s.range).toEqual({ in: 0.5, below: 0.25, above: 0.25 });
  });
  it('count by an own range, its limits included', () => {
    const start = dayStartAt(DAY, START);
    const own = glucoseRangeOf({ glucoseLowMmol: 4.5, glucoseHighMmol: 8 });
    expect(own).toEqual({ mmol: [4.5, 8], mgdl: [81, 144] });
    const h = daysHeld(1, (t) => [80, 81, 144, 145][Math.floor((t - start) / (6 * HOUR))]!);
    expect(stats(h, 1)!.range).toEqual({ in: 1, below: 0, above: 0 });
    expect(stats(h, 1, h.to, DAY, own)!.range).toEqual({ in: 0.5, below: 0.25, above: 0.25 });
  });
  it('never count time without values as in range, and say nothing with too few of them', () => {
    const start = dayStartAt(DAY, START);
    const until = (hours: number) => daysHeld(1, (t) => (t - start < hours * HOUR ? 120 : null));
    const much = stats(until(18), 1)!;
    expect(much.covered).toBeCloseTo(0.75, 2);
    expect(much.range!.in).toBe(1);
    const little = stats(until(12), 1)!;
    expect(little.covered).toBeCloseTo(0.5, 2);
    expect(little.range).toBeNull();
    expect(little.mean).toBeGreaterThan(0);
  });
  it('count today up to now, and nothing before the first reading', () => {
    const start = dayStartAt(DAY, START);
    const today = held(start, start + 6 * HOUR);
    expect(stats(today, 1)!.covered).toBe(1);
    const late = held(start + 12 * HOUR, start + 24 * HOUR);
    expect(stats(late, 1)!.covered).toBe(1);
  });
  it('estimate the long-term value and the spread from 14 days on only', () => {
    // 100 and 200 by turns: mean 150, spread 50.
    const turns = (t: number) => ((t / (5 * MIN)) % 2 === 0 ? 100 : 200);
    expect(stats(daysHeld(13, turns), 13)!.long).toBeNull();
    const s = stats(daysHeld(14, turns), 14)!;
    // Bergenstal et al. 2018: 3.31 + 0.02392 x mean; the paper gives 6.9 % for 150 mg/dl.
    expect(s.long!.gmi).toBeCloseTo(6.898, 3);
    expect(s.long!.cv).toBeCloseTo(1 / 3, 6);
    const half = stats(
      daysHeld(14, (t) => (new Date(t).getHours() < 12 ? 120 : null)),
      14,
    )!;
    expect(half.long).toBeNull();
  });
  it('never round a rare low away', () => {
    expect(share(0.003)).toMatch(/^<\s1\s%$/);
    expect(share(0.997)).toMatch(/^>\s99\s%$/);
    expect(share(0)).toMatch(/^0\s%$/);
    expect(share(1)).toMatch(/^100\s%$/);
  });
});

describe('the range', () => {
  it('is exactly 70 to 180 mg/dl unless the person set one, each limit by itself', () => {
    const usual = { mmol: [3.9, 10], mgdl: [70, 180] };
    expect(USUAL).toEqual(usual);
    // A record from before the fields.
    expect(glucoseRangeOf({} as never)).toEqual(usual);
    expect(glucoseRangeOf({ glucoseLowMmol: 5, glucoseHighMmol: null }).mmol).toEqual([5, 10]);
    expect(glucoseRangeOf({ glucoseLowMmol: null, glucoseHighMmol: 7.8 }).mmol).toEqual([3.9, 7.8]);
  });
  it('is the usual one when two limits that came together by chance leave none', () => {
    expect(glucoseRangeOf({ glucoseLowMmol: 6.5, glucoseHighMmol: 5 })).toEqual(USUAL);
  });
  it('stands in the texts', () => {
    const own = glucoseRangeOf({ glucoseLowMmol: 4, glucoseHighMmol: 8.5 });
    expect(rangeText(own)).toBe('4,0\u00a0bis\u00a08,5\u00a0mmol/l');
    expect(LEGEND.range(own).label).toBe('Bereich 4,0\u00a0bis\u00a08,5\u00a0mmol/l');
  });
});

describe('the typical day', () => {
  it('needs five days with a value at that time', () => {
    expect(glucoseProfile(glucoseDays(daysHeld(4), DAY, addDays(DAY, 3), START))).toEqual([]);
    const h = daysHeld(5, (t) =>
      new Date(t).getHours() === 12 && new Date(t).getDate() === 11 ? null : 120,
    );
    const profile = glucoseProfile(glucoseDays(h, DAY, addDays(DAY, 4), START));
    expect(profile).toHaveLength(92);
    expect(profile.some((p) => p.min > 420 && p.min < 480)).toBe(false);
  });
  it('is the median with the middle half', () => {
    const h = daysHeld(5, (t) => 100 + 10 * Math.floor((t - dayStartAt(DAY, START)) / (24 * HOUR)));
    const [p] = glucoseProfile(glucoseDays(h, DAY, addDays(DAY, 4), START));
    const shown = [p!.lo, p!.mmol, p!.hi].map((v) => Math.round(v / 0.0555));
    expect(shown.every((v, i) => Math.abs(v - [110, 120, 130][i]!) <= 1)).toBe(true);
  });
});

describe('after a meal', () => {
  const at = dayStartAt(DAY, START) + 3 * HOUR;
  const bump = (t: number) => (t === at + 60 * MIN ? 200 : 110);
  it('knows the value at its beginning, the highest one and the one three hours later', () => {
    const m = afterMeal(daysHeld(1, bump), at, at + 24 * HOUR);
    expect(m.points[0]!.min).toBe(-30);
    expect(m.points.at(-1)!.min).toBe(180);
    expect(m.peak!.min).toBe(60);
    expect(m.start).toBeCloseTo(6.1, 1);
    expect(m.end).toBeCloseTo(6.1, 1);
  });
  it('has no highest value when most of the time was not measured', () => {
    const h = daysHeld(1, (t) => (t > at + 40 * MIN && t < at + 170 * MIN ? null : 110));
    const m = afterMeal(h, at, at + 24 * HOUR);
    expect(m.peak).toBeNull();
    expect(m.start).not.toBeNull();
  });
  it('has no value three hours later before they are over', () => {
    const now = at + 60 * MIN;
    const m = afterMeal(held(at - HOUR, now), at, now);
    expect(m.end).toBeNull();
    expect(m.peak).not.toBeNull();
  });
  it('without values has none', () => {
    const m = afterMeal(
      daysHeld(1, () => null),
      at,
      at + 24 * HOUR,
    );
    expect(m).toEqual({ points: [], start: null, peak: null, end: null });
  });
  it('says nothing about carbohydrates nobody entered', () => {
    const entry = (nutrients: object) => ({ nutrients }) as never;
    expect(knownSum([entry({ ENERCC: 200 })], 'CHO')).toBeNull();
    expect(knownSum([entry({ CHO: 0 })], 'CHO')).toBe(0);
    expect(knownSum([entry({ CHO: 12 }), entry({})], 'CHO')).toBe(12);
  });
});

describe('the drawing', () => {
  const x = (v: number) => v;
  it('breaks the line where more than 20 minutes are missing', () => {
    const points = [0, 5, 25, 46, 51].map((min) => ({ min, mmol: 6 }));
    expect(runsOf(points).map((r) => r.length)).toEqual([3, 2]);
    expect(curvePath(points, x, x).match(/M/g)).toHaveLength(2);
    expect(
      bandPath(
        points.map((p) => ({ ...p, lo: 5, hi: 7 })),
        x,
        x,
      ).match(/M/g),
    ).toHaveLength(2);
  });
  it('thins to one mean per step', () => {
    const points = [0, 5, 10, 15].map((min) => ({ min, mmol: min }));
    expect(thinned(points, 15)).toEqual([
      { min: 5, mmol: 5 },
      { min: 15, mmol: 15 },
    ]);
  });
  it('has a scale to 14, higher with a higher value or range', () => {
    expect([9, 14, 14.1, 19.5].map((v) => topOf(v, USUAL))).toEqual([14, 14, 16, 20]);
    expect(topOf(9, glucoseRangeOf({ glucoseLowMmol: null, glucoseHighMmol: 15 }))).toBe(16);
  });
});

describe('the meals of a strip', () => {
  const desk = (at: number) =>
    ({ mealsOf: () => [{ id: 'm', eatenAt: at, entries: [] }] }) as unknown as DeskData;
  // The nights of the clock changes, and the days they belong to when a day begins at 5.
  it.each([
    ['2026-10-25', 0, '2026-10-25T12:30'],
    ['2026-03-29', 0, '2026-03-29T12:30'],
    ['2026-10-24', 5, '2026-10-25T04:30'],
    ['2026-03-28', 5, '2026-03-29T04:30'],
    ['2026-10-25', 5, '2026-10-25T12:30'],
    ['2026-03-29', 5, '2026-03-29T12:30'],
  ])('stand where the curve has that time: %s, day from %i', (date, start, when) => {
    const at = new Date(when).getTime();
    const h = held(dayStartAt(date, start), dayStartAt(addDays(date, 1), start));
    const [day] = glucoseDays(h, date, date, start);
    const point = day!.readings.find((r) => r.at === at)!;
    expect(point).toBeDefined();
    expect(stripMeals(desk(at), day!, start)).toEqual([{ id: 'm', min: point.wall, carbs: 0 }]);
  });
  it('keep the meal of the last hour of the day with 25 hours', () => {
    const [day] = glucoseDays(held(0, 0), '2026-10-25', '2026-10-25', 0);
    const at = new Date('2026-10-25T23:30').getTime();
    expect(stripMeals(desk(at), day!, 0)).toEqual([{ id: 'm', min: 23 * 60 + 30, carbs: 0 }]);
  });
});

describe('what is held', () => {
  const part = (from: number, to: number, at: number[], v: number): Held => ({
    ...{ from, to, first: 0, at },
    mgdl: at.map(() => v),
  });
  it('takes the newer answer for its stretch: corrected, added and deleted readings', () => {
    const h = mergeHeld(part(0, 100, [10, 50, 90], 1), part(40, 120, [60, 110], 2));
    expect(h).toEqual({ from: 0, to: 120, first: 0, at: [10, 60, 110], mgdl: [1, 2, 2] });
  });
  it('drops everything once the account has no reading left', () => {
    const none = { from: 100, to: 120, first: null, at: [], mgdl: [] };
    const h = mergeHeld(part(0, 100, [10, 50, 90], 1), none);
    expect(h).toEqual({ from: 0, to: 120, first: null, at: [], mgdl: [] });
  });
  it('drops what is older than the first reading of the account: deleted on another device', () => {
    const h = mergeHeld(part(0, 100, [10, 50, 90], 1), { ...part(80, 120, [110], 2), first: 110 });
    expect(h).toEqual({ from: 0, to: 120, first: 110, at: [110], mgdl: [2] });
    const later = mergeHeld(part(0, 100, [10, 50, 90], 1), { ...part(95, 120, [110], 2), first: 50 });
    expect(later.at).toEqual([50, 90, 110]);
  });
  it('goes back further with an older stretch', () => {
    const h = mergeHeld(part(50, 100, [60], 1), part(0, 100, [10, 60], 2));
    expect(h).toMatchObject({ from: 0, to: 100, at: [10, 60], mgdl: [2, 2] });
  });
});
