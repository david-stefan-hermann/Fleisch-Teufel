import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CalendarHeatmap } from '@/components/desktop/CalendarHeatmap';
import { ColumnChart, type Column } from '@/components/desktop/ColumnChart';
import { RankBars } from '@/components/desktop/RankBars';
import { barPath, barWidth, niceTicks } from '@/components/desktop/scale';
import { Sparkline } from '@/components/desktop/Sparkline';
import { TimeChart, type TimePanel } from '@/components/desktop/TimeChart';
import { fmtMonthShort } from '@/lib/format';

/** The desktop charts: ticks, bar geometry, comparisons and missing values. */

afterEach(cleanup);

const kcal = (v: number) => `${v} kcal`;
const paths = (el: HTMLElement) =>
  [...el.querySelectorAll('path')].map((p) => p.getAttribute('d')).filter(Boolean);

it('rounds an axis outwards to even steps', () => {
  expect(niceTicks(0, 2300, 3)).toEqual({ range: [0, 3000], ticks: [0, 1000, 2000, 3000] });
  expect(niceTicks(84.2, 85.9, 3).ticks).toEqual([84, 85, 86]);
});

it('gives an axis to one value and to none', () => {
  expect(niceTicks(5, 5).range).toEqual([5, 6]);
  expect(niceTicks(Infinity, -Infinity)).toEqual({ range: [0, 1], ticks: [0, 1] });
});

it('draws no bar without height and keeps the corners inside a low one', () => {
  expect(barPath(0, 10, 20, 0)).toBe('');
  expect(barPath(0, 10, 20, 2, 4)).toBe('M0,12V12Q0,10 2,10H18Q20,10 20,12V12Z');
  expect(barWidth(100)).toBe(72);
  expect(barWidth(0.5)).toBe(1);
});

const columns: Column[] = [
  { key: 'a', label: 'Montag', parts: [{ label: 'kcal', color: 'red', value: 2000 }], before: 2600 },
  { key: 'b', label: 'Dienstag', parts: [], missing: true, before: null },
];
const bars: Column[] = [
  { key: 'a', label: 'Montag', bars: [{ label: 'kcal', color: 'red', value: 2000, before: 2600 }] },
  { key: 'b', label: 'Dienstag', bars: [{ label: 'kcal', color: 'red', value: null }] },
];

it('leaves the own columns as they are with or without the period before', () => {
  const on = render(<ColumnChart label="Kalorien" columns={bars} format={kcal} showBefore />);
  const own = paths(on.container);
  const ghosts = on.container.querySelectorAll('rect').length;
  on.unmount();
  const off = render(<ColumnChart label="Kalorien" columns={bars} format={kcal} showBefore={false} />);
  expect(paths(off.container)).toEqual(own);
  expect(off.container.querySelectorAll('rect').length).toBeLessThan(ghosts);
});

it('names every column, also one without a value', () => {
  render(<ColumnChart label="Kalorien" columns={columns} format={kcal} />);
  expect(screen.getByRole('img', { name: /^Montag.*2000 kcal/ })).toBeDefined();
  const none = screen.getByRole('img', { name: 'Dienstag: keine Werte' });
  fireEvent.pointerEnter(none);
  expect(none.textContent).toContain('Dienstag');
});

it('draws an empty column chart', () => {
  const { container } = render(<ColumnChart label="Leer" columns={[]} format={kcal} />);
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});

it('keeps the own bars of a sparkline when the period before shows', () => {
  const own = (show: boolean) => {
    const { container, unmount } = render(
      <Sparkline values={[1, null, 3]} before={[5, 2, 1]} showBefore={show} bars color="red" />,
    );
    const found = [...container.querySelectorAll('rect[fill="red"]')].map(
      (r) => `${r.getAttribute('x')} ${r.getAttribute('y')} ${r.getAttribute('height')}`,
    );
    unmount();
    return found;
  };
  expect(own(true)).toEqual(own(false));
  expect(own(true)).toHaveLength(2);
});

it('draws no sparkline from fewer than two values and breaks the line at a missing one', () => {
  const one = render(<Sparkline values={[null, 4, null]} />);
  expect(one.container.querySelector('svg')).toBeNull();
  one.unmount();
  const { container } = render(<Sparkline values={[1, 2, null, 4, 5]} />);
  expect(container.querySelector('path')!.getAttribute('d')!.match(/M/g)).toHaveLength(2);
});

it('lists ranks with their value and reports the picked one', () => {
  const pick = vi.fn();
  render(
    <RankBars color="red" onPick={pick} items={[{ key: 'q', label: 'Quark', value: 0, text: '0 g' }]} />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Quark/ }));
  expect(pick).toHaveBeenCalledWith('q');
});

const panel = (values: [string, number | null][]): TimePanel[] => [
  {
    key: 'w',
    title: 'Gewicht',
    unit: 'kg',
    series: [{ key: 'w', label: 'Gewicht', color: 'red', kind: 'line', values: new Map(values) }],
  },
];
const range = { from: '2026-03-01', to: '2026-03-07', today: '2026-03-07' };

it.each([
  ['no data', []],
  ['one value', [['2026-03-03', 80]]],
  ['a value of null', [['2026-03-03', null]]],
] as [string, [string, number | null][]][])('draws a time chart with %s', (_, values) => {
  const { container } = render(<TimeChart label="Verlauf" {...range} panels={panel(values)} />);
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});

it('walks the days with the keyboard and chooses one with Enter', () => {
  const onSelect = vi.fn();
  render(<TimeChart label="Verlauf" {...range} panels={panel([['2026-03-06', 80]])} onSelect={onSelect} />);
  const slider = screen.getByRole('slider', { name: 'Verlauf' });
  fireEvent.keyDown(slider, { key: 'ArrowLeft' });
  expect(slider.getAttribute('aria-valuetext')).toContain('6. März');
  fireEvent.keyDown(slider, { key: 'Enter' });
  expect(onSelect).toHaveBeenCalledWith('2026-03-06');
});

it('does not walk past today into the forecast with End', () => {
  render(<TimeChart label="Verlauf" {...range} today="2026-03-04" panels={panel([])} />);
  const slider = screen.getByRole('slider', { name: 'Verlauf' });
  fireEvent.keyDown(slider, { key: 'End' });
  expect(slider.getAttribute('aria-valuetext')).toContain('4. März');
});

it('marks today in the heatmap and names each day with its value', () => {
  const onSelect = vi.fn();
  const { container } = render(
    <CalendarHeatmap
      label="Kalender"
      from="2026-03-02"
      to="2026-03-04"
      today="2026-03-04"
      color="red"
      format={kcal}
      value={(d) => (d === '2026-03-03' ? null : 100)}
      onSelect={onSelect}
    />,
  );
  expect(container.querySelectorAll('circle')).toHaveLength(1);
  const none = screen.getByRole('button', { name: /3\. März.*keine Werte/ });
  fireEvent.keyDown(none, { key: 'Enter' });
  expect(onSelect).toHaveBeenCalledWith('2026-03-03');
});

it('names no month that begins after the shown days, and keeps a month of the last week inside', () => {
  const months = (to: string) => {
    const { container } = render(
      <CalendarHeatmap label="Jahr" from="2026-01-05" to={to} color="red" format={kcal} value={() => 1} />,
    );
    const texts = [...container.querySelectorAll('text')].filter((t) => t.getAttribute('y') === '11');
    cleanup();
    return texts;
  };
  expect(months('2026-12-30').map((t) => t.textContent)).not.toContain('Jan.');
  expect(months('2026-12-30').at(-1)!.textContent).toBe(fmtMonthShort('2026-12-01'));
  const last = months('2027-01-02').at(-1)!;
  expect(last.textContent).toBe(fmtMonthShort('2027-01-01'));
  expect(last.getAttribute('text-anchor')).toBe('end');
});
