import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChoiceTiles } from '@/components/ChoiceTiles';
import { PeriodNav, RangeSwitch } from '@/components/RangeSwitch';
import { WeekdayPicker } from '@/components/WeekdayPicker';

/**
 * Findings N2 and N3 (Bausteine 2026-12-19): every radio group chooses on an arrow key like
 * `ChoiceList` (WAI-ARIA radio group), never on a pointer focus and never twice; the arrow of
 * `PeriodNav` at the end of the periods keeps the keyboard focus.
 */

afterEach(cleanup);

/** A key pressed and released at once (as Playwright does), then pending timers run. */
async function press(el: HTMLElement, key: string) {
  fireEvent.keyDown(el, { key });
  fireEvent.keyUp(el, { key });
  await act(() => new Promise((r) => setTimeout(r, 0)));
}

function Range({ onChange }: { onChange: (v: string) => void }) {
  const [value, setValue] = useState<string | null>('7');
  return (
    <RangeSwitch
      label="Zeitraum"
      options={[
        { value: '7', label: '7 T' },
        { value: '30', label: '30 T' },
        { value: '90', label: '90 T' },
      ]}
      value={value}
      onChange={(v) => {
        onChange(v);
        setValue(v);
      }}
    />
  );
}

function Tiles({ onChange }: { onChange: (v: string) => void }) {
  const [value, setValue] = useState<string | null>('teufel');
  return (
    <ChoiceTiles
      label="Figur"
      value={value}
      onChange={(v) => {
        onChange(v);
        setValue(v);
      }}
      options={[
        { value: 'teufel', label: 'Teufel', picture: <span /> },
        { value: 'flamme', label: 'Flamme', picture: <span /> },
        { value: 'gabel', label: 'Gabel', picture: <span /> },
      ]}
    />
  );
}

function Weekdays({ onChange }: { onChange: (v: number) => void }) {
  const [value, setValue] = useState(0);
  return (
    <WeekdayPicker
      label="Wochentag"
      value={value}
      onChange={(i) => {
        onChange(i);
        setValue(i);
      }}
      sub={() => '2 300'}
    />
  );
}

const CASES = [
  {
    name: 'RangeSwitch',
    ui: (fn: (v: unknown) => void) => <Range onChange={fn} />,
    first: '7 T',
    next: ['30 T', '30'],
    last: ['90 T', '90'],
  },
  {
    name: 'ChoiceTiles',
    ui: (fn: (v: unknown) => void) => <Tiles onChange={fn} />,
    first: 'Teufel',
    next: ['Flamme', 'flamme'],
    last: ['Gabel', 'gabel'],
  },
  {
    name: 'WeekdayPicker',
    ui: (fn: (v: unknown) => void) => <Weekdays onChange={fn} />,
    first: 'Montag, 2 300',
    next: ['Dienstag, 2 300', 1],
    last: ['Sonntag, 2 300', 6],
  },
] as const;

describe.each(CASES)('$name: arrow keys choose (N2)', ({ ui, first, next, last }) => {
  it('moves the focus and chooses the next radio, once per key', async () => {
    const onChange = vi.fn();
    render(ui(onChange));
    const start = screen.getByRole('radio', { name: first });
    start.focus();
    await press(start, 'ArrowRight');
    const to = screen.getByRole('radio', { name: next[0] });
    expect(document.activeElement).toBe(to);
    expect(to.getAttribute('aria-checked')).toBe('true');
    expect(onChange).toHaveBeenCalledExactlyOnceWith(next[1]);
  });

  it('wraps from the first to the last with ArrowLeft and ArrowUp', async () => {
    const onChange = vi.fn();
    render(ui(onChange));
    const start = screen.getByRole('radio', { name: first });
    start.focus();
    await press(start, 'ArrowUp');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: last[0] }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(last[1]);
  });

  it('a held key (no keyup between) chooses each radio once', async () => {
    const onChange = vi.fn();
    render(ui(onChange));
    const start = screen.getByRole('radio', { name: first });
    start.focus();
    fireEvent.keyDown(start, { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(new Set(onChange.mock.calls.map((c) => c[0])).size).toBe(2);
  });

  it('a pointer focus or a tap on the chosen radio chooses nothing; a tap on another once', () => {
    const onChange = vi.fn();
    render(ui(onChange));
    const other = screen.getByRole('radio', { name: next[0] });
    fireEvent.pointerDown(other);
    fireEvent.mouseDown(other);
    other.focus();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: first }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(other);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(next[1]);
  });
});

describe('RangeSwitch: other keys and a locked group', () => {
  it('leaves modified arrows and other keys alone', async () => {
    const onChange = vi.fn();
    render(<Range onChange={onChange} />);
    const start = screen.getByRole('radio', { name: '7 T' });
    start.focus();
    fireEvent.keyDown(start, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(start, { key: 'a' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('chooses nothing while disabled', async () => {
    const onChange = vi.fn();
    render(
      <RangeSwitch
        label="Intensität"
        options={[
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ]}
        value="a"
        onChange={onChange}
        disabled
      />,
    );
    await press(screen.getByRole('radio', { name: 'A' }), 'ArrowRight');
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('ChoiceTiles: tab order', () => {
  it('only the chosen tile, else the first, is in the tab order', () => {
    const tiles = (value: string | null) => (
      <ChoiceTiles
        label="Figur"
        value={value}
        onChange={() => {}}
        options={[
          { value: 'a', label: 'A', picture: <span /> },
          { value: 'b', label: 'B', picture: <span /> },
        ]}
      />
    );
    const { rerender } = render(tiles('b'));
    expect(screen.getByRole('radio', { name: 'A' }).tabIndex).toBe(-1);
    expect(screen.getByRole('radio', { name: 'B' }).tabIndex).toBe(0);
    rerender(tiles(null));
    expect(screen.getByRole('radio', { name: 'A' }).tabIndex).toBe(0);
    expect(screen.getByRole('radio', { name: 'B' }).tabIndex).toBe(-1);
  });
});

describe('PeriodNav at the end of the periods (N3)', () => {
  it('keeps the arrow focusable and ignores it, instead of dropping the focus to body', () => {
    const onNext = vi.fn();
    const nav = (end: boolean) => (
      <PeriodNav label="Dezember" onPrev={() => {}} onNext={onNext} nextDisabled={end} />
    );
    const { rerender } = render(nav(false));
    const next = screen.getByRole('button', { name: 'Nächster Zeitraum' });
    next.focus();
    fireEvent.click(next);
    expect(onNext).toHaveBeenCalledOnce();
    rerender(nav(true));
    expect((next as HTMLButtonElement).disabled).toBe(false);
    expect(next.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(next);
    fireEvent.click(next);
    expect(onNext).toHaveBeenCalledOnce();
    expect(
      screen.getByRole('button', { name: 'Vorheriger Zeitraum' }).getAttribute('aria-disabled'),
    ).toBeNull();
  });
});

describe('WeekdayPicker: chosen mark (hand-over)', () => {
  it('carries the inset ring of ui/toggle on the chosen day, same geometry for all', () => {
    render(<WeekdayPicker label="Wochentag" value={2} onChange={() => {}} sub={() => '1'} />);
    const chosen = screen.getByRole('radio', { name: 'Mittwoch, 1' });
    const other = screen.getByRole('radio', { name: 'Montag, 1' });
    expect(chosen.getAttribute('data-state')).toBe('on');
    for (const el of [chosen, other]) {
      expect(el.className.split(/\s+/)).toEqual(
        expect.arrayContaining([
          'data-[state=on]:inset-ring-2',
          'data-[state=on]:inset-ring-primary',
          'h-14',
        ]),
      );
    }
  });
});
