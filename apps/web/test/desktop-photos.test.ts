import type { ProgressPhoto } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { photosIn, stepInDay } from '../src/features/desktop/photos/series';

const photo = (date: string, id = date): ProgressPhoto =>
  ({ id, date, takenAt: `${date}T07:00`, pose: null, width: 900, height: 1200 }) as ProgressPhoto;
const list = ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01'].map((d) => photo(d));
const days = (from: string, to: string, extra?: string[]) =>
  photosIn(list, from, to, extra).map((p) => p.date.slice(5, 7));

describe('photosIn', () => {
  it('takes the days of the period', () => {
    expect(days('2026-02-01', '2026-03-31')).toEqual(['02', '03']);
  });
  it('adds the last day before when only one lies in it', () => {
    expect(days('2026-03-25', '2026-04-10')).toEqual(['03', '04']);
  });
  it('adds the two last ones when none lies in it', () => {
    expect(days('2026-05-01', '2026-05-07')).toEqual(['03', '04']);
  });
  it('takes the next one when nothing lies before', () => {
    expect(days('2026-01-01', '2026-01-07')).toEqual(['01', '02']);
  });
  it('keeps a chosen pair outside the period', () => {
    expect(days('2026-03-01', '2026-04-10', ['2026-01-01'])).toEqual(['01', '03', '04']);
  });
});

describe('stepInDay', () => {
  it('goes round the photos of one day', () => {
    const day = [photo('2026-01-01', 'a'), photo('2026-01-01', 'b'), photo('2026-01-02', 'c')];
    expect(stepInDay(day, day[0]!, 1).id).toBe('b');
    expect(stepInDay(day, day[0]!, -1).id).toBe('b');
    expect(stepInDay(day, day[1]!, 1).id).toBe('a');
    expect(stepInDay(day, day[2]!, 1).id).toBe('c');
  });
});
