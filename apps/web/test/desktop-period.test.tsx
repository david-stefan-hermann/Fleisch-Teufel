import { addDays, type DailyRow } from '@ft/shared';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blocksOf } from '@/components/desktop/blocks';
import { grainBefore, grainFor, grainsFor, grainValues, sparkValues } from '@/components/desktop/grain';

const TODAY = '2026-12-31';
const FIRST = '2026-01-01';

interface Props {
  firstDay: string | null | undefined;
  today: string;
}
/** A fresh module each time: the stored period is read when the module loads, as after a reload. */
async function open(props: Props = { firstDay: FIRST, today: TODAY }) {
  vi.resetModules();
  const { PeriodProvider, usePeriod, useDay } = await import('@/components/desktop/period');
  let current = props;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <PeriodProvider {...current}>{children}</PeriodProvider>
  );
  const hook = renderHook(() => ({ p: usePeriod(), d: useDay() }), { wrapper });
  return {
    get p() {
      return hook.result.current.p;
    },
    get d() {
      return hook.result.current.d;
    },
    change(next: Props) {
      current = next;
      hook.rerender();
    },
  };
}
const span = (p: { from: string; to: string }) => [p.from, p.to];
const stored = () => localStorage.getItem('ft.desktop.period');

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('desktop period', () => {
  it('starts with the last seven days', async () => {
    const h = await open();
    expect(h.p.key).toBe('7');
    expect(span(h.p)).toEqual(['2026-12-25', TODAY]);
    expect(h.p.days).toBe(7);
    expect(h.p.prev).toEqual({ from: '2026-12-18', to: '2026-12-24' });
  });

  it('takes each length', async () => {
    const h = await open();
    for (const key of ['30', '90', '180', '365'] as const) {
      act(() => h.p.setKey(key));
      expect(h.p.days).toBe(Number(key));
      expect(h.p.to).toBe(TODAY);
    }
  });

  it('knows a period before only when the data reaches back', async () => {
    const h = await open({ firstDay: '2026-12-20', today: TODAY });
    expect(h.p.prev).toBeNull();
    act(() => h.p.setCompare(true));
    expect(h.p.compare).toBe(false);
    act(() => h.p.setKey('30'));
    expect(span(h.p)).toEqual(['2026-12-20', TODAY]);
    expect(h.p.days).toBe(12);
  });

  it('takes an own range, and counts one that ends today as its length', async () => {
    const h = await open();
    act(() => h.p.setOwn('2026-03-10', '2026-03-01'));
    expect([h.p.key, ...span(h.p)]).toEqual(['own', '2026-03-01', '2026-03-10']);
    act(() => h.p.setOwn(addDays(TODAY, -29), TODAY));
    expect(h.p.key).toBe('30');
    act(() => h.p.setOwn('2026-03-05', '2026-03-05'));
    expect([h.p.key, ...span(h.p)]).toEqual(['1', '2026-03-05', '2026-03-05']);
    act(() => h.p.setOwn('2025-01-01', '2030-01-01'));
    expect(span(h.p)).toEqual([FIRST, TODAY]);
  });

  it('steps by its length and stops at both ends', async () => {
    const h = await open({ firstDay: '2026-12-10', today: TODAY });
    expect(h.p.canStep(1)).toBe(false);
    act(() => h.p.step(-1));
    expect(span(h.p)).toEqual(['2026-12-18', '2026-12-24']);
    act(() => h.p.step(-1));
    act(() => h.p.step(-1));
    expect(span(h.p)).toEqual(['2026-12-10', '2026-12-10']);
    expect(h.p.canStep(-1)).toBe(false);
    act(() => h.p.step(-1));
    expect(h.p.to).toBe('2026-12-10');
  });

  it('keeps the length of an own range at the first day', async () => {
    const h = await open({ firstDay: '2026-12-01', today: TODAY });
    act(() => h.p.setOwn('2026-12-05', '2026-12-09'));
    act(() => h.p.step(-1));
    expect(span(h.p)).toEqual(['2026-12-01', '2026-12-05']);
    act(() => h.p.step(1));
    expect(span(h.p)).toEqual(['2026-12-06', '2026-12-10']);
  });

  it('goes to a day and back with toggleDay', async () => {
    const h = await open();
    act(() => h.p.setKey('30'));
    act(() => h.p.toggleDay('2026-12-15'));
    expect([h.p.key, h.p.to]).toEqual(['1', '2026-12-15']);
    act(() => h.p.toggleDay('2026-12-14'));
    act(() => h.p.toggleDay('2026-12-14'));
    expect([h.p.key, h.p.days]).toEqual(['30', 30]);
  });

  it('follows the day change where the period or the day ended today', async () => {
    const h = await open();
    act(() => h.d.setDay(TODAY));
    h.change({ firstDay: FIRST, today: '2027-01-01' });
    expect(span(h.p)).toEqual(['2026-12-26', '2027-01-01']);
    expect(h.d.day).toBe('2027-01-01');
    act(() => h.d.setDay('2026-12-20'));
    act(() => h.p.setOwn('2026-03-01', '2026-03-10'));
    h.change({ firstDay: FIRST, today: '2027-01-02' });
    expect(span(h.p)).toEqual(['2026-03-01', '2026-03-10']);
    expect(h.d.day).toBe('2026-12-20');
  });

  it('keeps the length of an own range that ends today', async () => {
    const h = await open();
    act(() => h.p.setOwn('2026-12-22', TODAY));
    h.change({ firstDay: FIRST, today: '2027-01-01' });
    expect(span(h.p)).toEqual(['2026-12-23', '2027-01-01']);
  });

  it('survives a reload on a later day', async () => {
    const before = await open();
    act(() => before.p.setKey('30'));
    cleanup();
    const after = await open({ firstDay: FIRST, today: '2027-01-05' });
    expect([after.p.key, after.p.to]).toEqual(['30', '2027-01-05']);
  });

  it('shows only today without a first day and keeps the stored period', async () => {
    const before = await open();
    act(() => before.p.setOwn('2026-03-01', '2026-03-10'));
    const kept = stored();
    cleanup();
    const h = await open({ firstDay: null, today: TODAY });
    expect([...span(h.p), h.p.days, h.p.prev]).toEqual([TODAY, TODAY, 1, null]);
    expect([h.p.canStep(-1), h.p.canStep(1)]).toEqual([false, false]);
    act(() => {
      h.p.step(-1);
      h.p.showDay('2026-12-01');
      h.p.toggleDay('2026-12-01');
      h.p.setOwn('2026-12-01', '2026-12-02');
    });
    expect(stored()).toBe(kept);
    h.change({ firstDay: FIRST, today: TODAY });
    expect(span(h.p)).toEqual(['2026-03-01', '2026-03-10']);
  });

  it('shows the stored period while the first day loads, and offers no day before it', async () => {
    const before = await open();
    act(() => before.p.setOwn('2026-03-01', '2026-03-10'));
    const kept = stored();
    cleanup();
    const h = await open({ firstDay: undefined, today: TODAY });
    expect([...span(h.p), h.p.days, h.p.first, h.p.prev]).toEqual([
      '2026-03-01',
      '2026-03-10',
      10,
      '2026-03-01',
      null,
    ]);
    expect([h.p.canStep(-1), h.p.canStep(1)]).toEqual([false, false]);
    act(() => {
      h.p.step(-1);
      h.p.setOwn('2026-02-01', '2026-02-02');
    });
    expect(stored()).toBe(kept);
    h.change({ firstDay: FIRST, today: TODAY });
    expect([...span(h.p), h.p.first]).toEqual(['2026-03-01', '2026-03-10', FIRST]);
  });
});

describe('grain', () => {
  it('offers the steps of a length and falls back to the next one', () => {
    expect(grainsFor(1)).toEqual(['hour', 'day']);
    expect(grainsFor(14)).toEqual(['hour', 'day', 'week']);
    expect(grainsFor(90)).toEqual(['day', 'week', 'month']);
    expect(grainFor(7, null)).toBe('day');
    expect(grainFor(90, null)).toBe('week');
    expect(grainFor(30, 'month')).toBe('week');
    expect(grainFor(7, 'month')).toBe('day');
    expect(grainFor(30, 'hour')).toBe('day');
  });

  it('counts blocks from the end', () => {
    const blocks = blocksOf('2026-10-03', TODAY);
    expect(blocks).toHaveLength(13);
    expect(blocks.at(-1)).toEqual({ from: '2026-12-25', to: TODAY });
    expect(blocksOf(FIRST, TODAY, 30)).toHaveLength(12);
    expect(blocksOf(TODAY, TODAY)).toEqual([{ from: '2026-12-25', to: TODAY }]);
  });

  const rows = {
    rowsIn: (from: string, to: string) => {
      const out: DailyRow[] = [];
      for (let date = from; date <= to; date = addDays(date, 1)) out.push({ date } as DailyRow);
      return out;
    },
    isComplete: (r: DailyRow) => r.date < '2026-12-31',
  };
  const day = { of: (r: DailyRow) => Number(r.date.slice(8)) };

  it('makes means and sums per block', () => {
    const mean = grainValues('week', '2026-12-18', TODAY, { ...day, onlyComplete: true }, rows);
    expect([...mean.values]).toEqual([
      ['2026-12-18', 21],
      ['2026-12-25', 27.5],
    ]);
    const sum = grainValues('week', '2026-12-25', TODAY, { ...day, sum: true }, rows);
    expect([...sum.values.values()]).toEqual([196]);
    expect(sparkValues('2026-12-25', TODAY, day, rows)).toHaveLength(7);
  });

  it('lays the period before onto this one', () => {
    const period = {
      from: '2026-12-25',
      to: TODAY,
      prev: { from: '2026-12-18', to: '2026-12-24' },
    };
    expect(grainBefore('day', period, day, rows).values.get('2026-12-25')).toBe(18);
  });
});
