import type { ProgressPhoto } from '@ft/shared';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { photosIn, stepInDay } from '../src/features/desktop/photos/series';
import { useLapse } from '../src/features/progress/verlauf/TimelapseView';

const photo = (date: string, id = date): ProgressPhoto =>
  ({ id, date, takenAt: `${date}T07:00`, pose: null, width: 900, height: 1200 }) as ProgressPhoto;
const list = ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01'].map((d) => photo(d));
const days = (from: string, to: string, extra?: string[]) =>
  photosIn(list, from, to, extra).map((p) => p.date.slice(5, 7));

describe('useLapse', () => {
  const lapse = () =>
    renderHook(({ series, key }) => useLapse(series, 'normal', key), {
      initialProps: { series: list, key: null as string | null },
    });
  const at = (date: string) => list.findIndex((p) => p.date === date);

  it('stays at the shown photo when a photo changes or another one arrives', () => {
    const { result, rerender } = lapse();
    act(() => result.current.show(2));
    rerender({ series: list.map((p, i) => (i === 0 ? { ...p, pose: 'Vorne' } : p)), key: null });
    expect(result.current.index).toBe(2);
    rerender({ series: [photo('2025-12-01'), ...list], key: null });
    expect(result.current.index).toBe(3);
    expect(result.current.prev).toBe(at('2026-01-01') + 1);
  });
  it('takes the next photo when the shown one is gone, the last one at the end, and the same again', () => {
    const { result, rerender } = lapse();
    act(() => result.current.show(1));
    rerender({ series: list.filter((_, i) => i !== 1), key: null });
    expect(result.current.index).toBe(1);
    rerender({ series: list, key: null });
    expect(result.current.index).toBe(1);
    act(() => result.current.show(3));
    rerender({ series: list.slice(0, 3), key: null });
    expect(result.current.index).toBe(2);
  });
  it('starts at the first photo of another pose', () => {
    const { result, rerender } = lapse();
    act(() => result.current.show(2));
    rerender({ series: list.slice(1), key: 'Vorne' });
    expect(result.current.index).toBe(0);
    expect(result.current.prev).toBeNull();
  });
});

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
