import { describe, expect, it } from 'vitest';
import {
  addMonths,
  calendarYears,
  isMonth,
  lastOfMonth,
  monthDays,
  monthRows,
  monthsOfYear,
  moveDay,
  moveMonth,
} from '@/lib/calendar';

describe('months', () => {
  it('counts over the ends of years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-06', -30)).toBe('2023-12');
  });

  it('knows leap years', () => {
    expect(monthDays('2028-02')).toHaveLength(29);
    expect(monthDays('2026-02')).toHaveLength(28);
    expect(monthDays('2100-02')).toHaveLength(28);
    expect(lastOfMonth('2028-02')).toBe('2028-02-29');
  });

  it('puts every day once into weeks that begin on Monday', () => {
    for (const year of [2024, 2025, 2026, 2027, 2028])
      for (const month of monthsOfYear(year)) {
        const rows = monthRows(month);
        expect(rows.flat()).toEqual(monthDays(month));
        for (const row of rows.slice(1)) expect(new Date(`${row[0]}T12:00`).getDay()).toBe(1);
        for (const row of rows.slice(0, -1)) expect(new Date(`${row.at(-1)}T12:00`).getDay()).toBe(0);
      }
    // The shortest and the longest month of these years.
    expect(monthRows('2027-02')).toHaveLength(4);
    expect(monthRows('2026-11')).toHaveLength(6);
  });

  it('takes only real months from an address', () => {
    expect(['2026-01', '2026-12'].every(isMonth)).toBe(true);
    expect(['2026-00', '2026-13', '2026-1', '26-01', '2026-01-01'].some(isMonth)).toBe(false);
  });
});

describe('range of the calendar', () => {
  it('is two whole years back and two ahead, also without entries', () => {
    expect(calendarYears('2026-12-22', null, '2026-12-22')).toEqual([2024, 2025, 2026, 2027, 2028]);
    expect(calendarYears('2027-01-01', '2026-09-01', '2027-01-01')).toEqual([2025, 2026, 2027, 2028, 2029]);
  });

  it('goes back to older entries and always holds the shown day', () => {
    expect(calendarYears('2026-12-22', '2022-03-05', '2026-12-22')[0]).toBe(2022);
    expect(calendarYears('2026-12-22', null, '2020-02-29')[0]).toBe(2020);
    expect(calendarYears('2026-12-22', null, '2031-05-01').at(-1)).toBe(2031);
  });
});

describe('keys', () => {
  it('walk by day and week, also over the change of the clock and the end of a month', () => {
    expect(moveDay('2026-03-29', 'ArrowRight')).toBe('2026-03-30');
    expect(moveDay('2026-03-23', 'ArrowDown')).toBe('2026-03-30');
    expect(moveDay('2026-10-25', 'ArrowLeft')).toBe('2026-10-24');
    expect(moveDay('2026-10-25', 'ArrowRight')).toBe('2026-10-26');
    expect(moveDay('2026-11-01', 'ArrowUp')).toBe('2026-10-25');
  });

  it('reach the ends of the week and the same day of another month', () => {
    expect(moveDay('2026-12-23', 'Home')).toBe('2026-12-21');
    expect(moveDay('2026-12-23', 'End')).toBe('2026-12-27');
    expect(moveDay('2028-01-31', 'PageDown')).toBe('2028-02-29');
    expect(moveDay('2026-03-31', 'PageUp')).toBe('2026-02-28');
    expect(moveDay('2026-12-22', 'PageDown')).toBe('2027-01-22');
    expect(moveDay('2026-12-22', 'a')).toBeNull();
  });

  it('walk through the months under "Jahre"', () => {
    expect(moveMonth('2026-11', 'ArrowDown')).toBe('2027-02');
    expect(moveMonth('2026-01', 'ArrowLeft')).toBe('2025-12');
    expect(moveMonth('2026-05', 'End')).toBe('2026-12');
    expect(moveMonth('2026-05', 'PageUp')).toBe('2025-05');
    expect(moveMonth('2026-05', 'Enter')).toBeNull();
  });
});
