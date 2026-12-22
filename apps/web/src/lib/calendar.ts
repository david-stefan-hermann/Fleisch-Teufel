import { addDays, diffDays, endOfMonth, startOfWeek, weekdayIndex, type ISODate } from '@ft/shared';

/**
 * Months and years of the calendar (`/calendar`). A month is `YYYY-MM`; everything is computed on calendar
 * dates, never on hours, so a change of the clock or the start of the app's day cannot shift a day.
 */
export type Month = string;

const pad = (n: number) => String(n).padStart(2, '0');

export const monthOf = (date: ISODate): Month => date.slice(0, 7);
export const yearOf = (date: ISODate | Month): number => Number(date.slice(0, 4));
export const firstOfMonth = (month: Month): ISODate => `${month}-01`;
export const lastOfMonth = (month: Month): ISODate => endOfMonth(firstOfMonth(month));
export const isMonth = (value: string): value is Month => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export function addMonths(month: Month, n: number): Month {
  const index = yearOf(month) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${pad((index % 12) + 1)}`;
}

/** Every day of the month. */
export function monthDays(month: Month): ISODate[] {
  const n = Number(lastOfMonth(month).slice(8));
  return Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`);
}

/** The days of the month week by week, Monday first; the first and the last week may be short. */
export function monthRows(month: Month): ISODate[][] {
  const rows: ISODate[][] = [];
  for (const day of monthDays(month)) {
    if (rows.length === 0 || weekdayIndex(day) === 0) rows.push([]);
    rows[rows.length - 1]!.push(day);
  }
  return rows;
}

export const monthsOfYear = (year: number): Month[] =>
  Array.from({ length: 12 }, (_, i) => `${String(year).padStart(4, '0')}-${pad(i + 1)}`);

/** Years the calendar shows around the current one, on each side. */
export const YEARS_AROUND = 2;

/**
 * The years of the calendar, first to last, always whole: two back and two ahead of today's, further back to
 * the first day that holds something, and never without the shown day (an address can name any day).
 */
export function calendarYears(today: ISODate, first: ISODate | null, shown: ISODate): number[] {
  const now = yearOf(today);
  const from = Math.min(now - YEARS_AROUND, yearOf(shown), first ? yearOf(first) : now);
  const to = Math.max(now + YEARS_AROUND, yearOf(shown));
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/** The day a key leads to from `date`, null for any other key: days, weeks, the week's ends, months. */
export function moveDay(date: ISODate, key: string): ISODate | null {
  switch (key) {
    case 'ArrowLeft':
      return addDays(date, -1);
    case 'ArrowRight':
      return addDays(date, 1);
    case 'ArrowUp':
      return addDays(date, -7);
    case 'ArrowDown':
      return addDays(date, 7);
    case 'Home':
      return startOfWeek(date);
    case 'End':
      return addDays(startOfWeek(date), 6);
    case 'PageUp':
    case 'PageDown': {
      // The same day of the next month, or its last one (31 January to 28 February).
      const month = addMonths(monthOf(date), key === 'PageUp' ? -1 : 1);
      const same = `${month}-${date.slice(8)}`;
      const last = lastOfMonth(month);
      return diffDays(same, last) < 0 ? last : same;
    }
    default:
      return null;
  }
}

/** The month a key leads to under "Jahre" (three months in a row), null for any other key. */
export function moveMonth(month: Month, key: string): Month | null {
  switch (key) {
    case 'ArrowLeft':
      return addMonths(month, -1);
    case 'ArrowRight':
      return addMonths(month, 1);
    case 'ArrowUp':
      return addMonths(month, -3);
    case 'ArrowDown':
      return addMonths(month, 3);
    case 'Home':
      return `${month.slice(0, 4)}-01`;
    case 'End':
      return `${month.slice(0, 4)}-12`;
    case 'PageUp':
      return addMonths(month, -12);
    case 'PageDown':
      return addMonths(month, 12);
    default:
      return null;
  }
}
