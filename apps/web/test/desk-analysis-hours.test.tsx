import { dateRange, eatenAtOf, N } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { foodHours, runningHours } from '@/components/desktop/grain';
import { food } from './desk-records';

const DAY = '2026-12-06';

describe('food per hour', () => {
  it('counts an entry without a meal id at the time of the meal it stands in', () => {
    const hours = foodHours(N.kcal, {
      mealsOf: (day) =>
        day === DAY ? [{ eatenAt: eatenAtOf(DAY, 8, 30), entries: [food(1, DAY, 0, 400)] }] : [],
    })(DAY, DAY);
    expect([...hours]).toEqual([[`${DAY}T08`, 400]]);
  });
});

describe('the running total of the day', () => {
  const values = new Map([[`${DAY}T19`, 500]]);
  const at = (now: number) => runningHours(values, DAY, DAY, { today: DAY, now });
  const hourKeys = (last: number) =>
    dateRange(DAY, DAY).flatMap((d) =>
      Array.from({ length: last + 1 }, (_, h) => `${d}T${String(h).padStart(2, '0')}`),
    );
  it('ends at the present hour', () => {
    expect([...at(eatenAtOf(DAY, 14, 20)).keys()]).toEqual(hourKeys(14));
  });
  it('covers the whole day after midnight', () => {
    // 00:30 of the next calendar day, still the app's day.
    const night = new Date(2026, 11, 7, 0, 30).getTime();
    const all = at(night);
    expect([...all.keys()]).toEqual(hourKeys(23));
    expect(all.get(`${DAY}T23`)).toBe(500);
  });
});
