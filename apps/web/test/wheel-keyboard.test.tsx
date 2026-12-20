import type { Portion } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AmountEditor, type Amount } from '@/components/AmountEditor';
import { Wheel } from '@/components/Wheel';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const items = ['5', '10', '15', '20', '25', '30', '35', '40'];
const values = [5, 10, 15, 20, 25, 30, 35, 40];

/** The wheel as its users hold it: the row it reports becomes its `index`. */
function Held({
  start = 2,
  slider = false,
  onSettle,
}: {
  start?: number;
  slider?: boolean;
  onSettle: (i: number) => void;
}) {
  const [index, setIndex] = useState(start);
  return (
    <Wheel
      label="Rad"
      items={items}
      values={slider ? values : undefined}
      index={index}
      onChange={setIndex}
      onSettle={(i) => {
        setIndex(i);
        onSettle(i);
      }}
    />
  );
}

describe('Wheel as a slider (M3)', () => {
  it('names the amounts as min, max and value', () => {
    render(<Held slider onSettle={() => {}} />);
    const el = screen.getByRole('slider', { name: 'Rad' });
    expect(el.getAttribute('aria-valuemin')).toBe('5');
    expect(el.getAttribute('aria-valuemax')).toBe('40');
    expect(el.getAttribute('aria-valuenow')).toBe('15');
    expect(el.getAttribute('aria-valuetext')).toBe('15');
  });

  it('ArrowUp and ArrowRight increase, ArrowDown and ArrowLeft decrease, Home and End are min and max', () => {
    const onSettle = vi.fn();
    render(<Held slider onSettle={onSettle} />);
    const el = screen.getByRole('slider', { name: 'Rad' });
    const now = () => el.getAttribute('aria-valuenow');
    fireEvent.keyDown(el, { key: 'ArrowUp' });
    expect(now()).toBe('20');
    fireEvent.keyDown(el, { key: 'ArrowRight' });
    expect(now()).toBe('25');
    fireEvent.keyDown(el, { key: 'ArrowDown' });
    expect(now()).toBe('20');
    fireEvent.keyDown(el, { key: 'ArrowLeft' });
    expect(now()).toBe('15');
    fireEvent.keyDown(el, { key: 'PageUp' });
    expect(now()).toBe('40');
    fireEvent.keyDown(el, { key: 'PageDown' });
    expect(now()).toBe('15');
    fireEvent.keyDown(el, { key: 'Home' });
    expect(now()).toBe('5');
    fireEvent.keyDown(el, { key: 'End' });
    expect(now()).toBe('40');
    // The amount slider still commits every key step.
    expect(onSettle).toHaveBeenLastCalledWith(7);
    expect(onSettle).toHaveBeenCalledTimes(8);
  });

  it('shows the focus ring outside the masked scroll box', () => {
    render(<Held slider onSettle={() => {}} />);
    const el = screen.getByRole('slider', { name: 'Rad' });
    // `.wheel` has a mask that would cut a ring on itself away.
    expect(el.classList.contains('wheel')).toBe(true);
    expect(el.className).not.toMatch(/ring/);
    const frame = el.parentElement!;
    expect(frame.className).toMatch(/has-\[:focus-visible\]:ring/);
    expect(frame.classList.contains('wheel')).toBe(false);
  });
});

describe('Wheel as a listbox by keyboard (M4)', () => {
  beforeEach(() => vi.useFakeTimers());

  it('arrows only move the choice; Enter takes it', () => {
    const onSettle = vi.fn();
    render(<Held onSettle={onSettle} />);
    const el = screen.getByRole('listbox', { name: 'Rad' });
    const options = within(el).getAllByRole('option');
    el.focus();
    fireEvent.keyDown(el, { key: 'ArrowDown' });
    fireEvent.keyDown(el, { key: 'ArrowDown' });
    act(() => void vi.advanceTimersByTime(1000));
    expect(onSettle).not.toHaveBeenCalled();
    expect(el.getAttribute('aria-activedescendant')).toBe(options[4]!.id);
    expect(el.scrollTop).toBe(4 * 44);
    // The browser reports the keyboard's scroll: no turn, the wheel stays on the row.
    fireEvent.scroll(el);
    act(() => void vi.advanceTimersByTime(1000));
    expect(el.scrollTop).toBe(4 * 44);
    expect(onSettle).not.toHaveBeenCalled();
    fireEvent.keyDown(el, { key: 'Enter' });
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenLastCalledWith(4);
    expect(options[4]!.getAttribute('aria-selected')).toBe('true');
  });

  it('leaving the wheel takes the choice, back to the start takes nothing', () => {
    const onSettle = vi.fn();
    render(<Held onSettle={onSettle} />);
    const el = screen.getByRole('listbox', { name: 'Rad' });
    el.focus();
    fireEvent.keyDown(el, { key: 'ArrowUp' });
    fireEvent.keyDown(el, { key: 'ArrowDown' });
    fireEvent.blur(el);
    expect(onSettle).not.toHaveBeenCalled();
    el.focus();
    fireEvent.keyDown(el, { key: 'End' });
    fireEvent.blur(el);
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenLastCalledWith(7);
  });

  it('Escape goes back to the chosen row without taking anything', () => {
    const onSettle = vi.fn();
    render(<Held onSettle={onSettle} />);
    const el = screen.getByRole('listbox', { name: 'Rad' });
    const options = within(el).getAllByRole('option');
    el.focus();
    fireEvent.keyDown(el, { key: 'Home' });
    expect(el.scrollTop).toBe(0);
    fireEvent.keyDown(el, { key: 'Escape' });
    expect(el.scrollTop).toBe(2 * 44);
    expect(el.getAttribute('aria-activedescendant')).toBe(options[2]!.id);
    fireEvent.blur(el);
    expect(onSettle).not.toHaveBeenCalled();
  });
});

describe('AmountEditor by keyboard', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  const gram: Portion = { label: '1 g', grams: 1 };
  const piece: Portion = { label: 'Stück', grams: 120 };
  const spoon: Portion = { label: 'EL', grams: 15 };

  function Editor({ onCommit }: { onCommit: (a: Amount) => void }) {
    const [value, setValue] = useState<Amount>({ portion: gram, quantity: 100 });
    return (
      <AmountEditor
        name="Banane"
        unit="g"
        portions={[gram, piece, spoon]}
        value={value}
        onChange={setValue}
        onCommit={(a) => {
          onCommit(a);
          setValue(a);
        }}
      />
    );
  }

  it('walking the unit wheel by arrows and back keeps a typed amount (M4)', () => {
    const onCommit = vi.fn();
    render(<Editor onCommit={onCommit} />);
    const field = screen.getByLabelText('Menge') as HTMLInputElement;
    fireEvent.change(field, { target: { value: '150' } });
    const unit = screen.getByRole('listbox', { name: 'Einheit für Banane' });
    unit.focus();
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp']) fireEvent.keyDown(unit, { key });
    fireEvent.blur(unit);
    expect(field.value).toBe('150');
    expect(onCommit).toHaveBeenLastCalledWith({ portion: gram, quantity: 150 });
    expect(within(unit).getByRole('option', { name: 'Gramm' }).getAttribute('aria-selected')).toBe('true');
  });

  it('a unit chosen by arrows and Enter is one switch: the typed number stays', () => {
    const onCommit = vi.fn();
    render(<Editor onCommit={onCommit} />);
    const field = screen.getByLabelText('Menge') as HTMLInputElement;
    fireEvent.change(field, { target: { value: '2' } });
    const unit = screen.getByRole('listbox', { name: 'Einheit für Banane' });
    unit.focus();
    fireEvent.keyDown(unit, { key: 'ArrowDown' });
    fireEvent.keyDown(unit, { key: 'ArrowDown' });
    fireEvent.keyDown(unit, { key: 'Enter' });
    expect(onCommit).toHaveBeenLastCalledWith({ portion: spoon, quantity: 2 });
    expect(onCommit).toHaveBeenCalledTimes(2);
  });

  it('the grams of a portion are not announced on every turn (N11)', () => {
    function PieceEditor() {
      const [value, setValue] = useState<Amount>({ portion: piece, quantity: 1 });
      return (
        <AmountEditor
          name="Banane"
          unit="g"
          portions={[gram, piece]}
          value={value}
          onChange={setValue}
          onCommit={setValue}
        />
      );
    }
    const { container } = render(<PieceEditor />);
    const output = container.querySelector('output')!;
    expect(output.textContent).toContain('120');
    expect(output.getAttribute('aria-live')).toBe('off');
  });
});
