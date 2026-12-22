import type { Portion } from '@ft/shared';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AmountEditor, type Amount } from '@/components/AmountEditor';
import { convertAmount, MAX_AMOUNT } from '@/lib/amounts';

const gram: Portion = { label: '1 g', grams: 1 };
const recipe: Portion = { label: 'Ganzes Rezept', grams: 3500 };
const slice: Portion = { label: 'Scheibe', grams: 25 };

describe('convertAmount above the maximum', () => {
  it('keeps the grams instead of clamping (the editor shows the error)', () => {
    // 3 × "Ganzes Rezept (3 500 g)" are 10 500 g, not 9 999 g.
    expect(convertAmount(3, recipe, gram)).toBe(10500);
    expect(convertAmount(3, recipe, gram)! > MAX_AMOUNT.base).toBe(true);
    // 3 000 g in 25 g slices are 120 slices (99 would be 2 475 g).
    expect(convertAmount(3000, gram, slice)).toBe(120);
    expect(convertAmount(2, gram, recipe)).toBe(0.01);
  });
});

describe('AmountEditor with an amount above the maximum after a unit switch', () => {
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
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  /** A parent like the food page: takes every commit, an empty amount disables its button. */
  function FoodPage({
    onCommit,
    keepEmpty = false,
    portions = [gram, recipe],
    start = { portion: recipe, quantity: 3 },
    outside,
  }: {
    onCommit: (a: Amount) => void;
    keepEmpty?: boolean;
    portions?: Portion[];
    start?: Amount;
    /** A button that sets this amount from outside (like "Gesamtmenge"). */
    outside?: Amount;
  }) {
    const [value, setValue] = useState<Amount>(start);
    return (
      <>
        {outside && <button onClick={() => setValue(outside)}>von außen</button>}
        <AmountEditor
          name="Eintopf"
          unit="g"
          portions={portions}
          value={value}
          onChange={setValue}
          onCommit={(a) => {
            onCommit(a);
            // An ingredient card keeps the last amount for an empty one.
            if (!(keepEmpty && a.quantity === null)) setValue(a);
          }}
        />
      </>
    );
  }
  const field = () => screen.getByLabelText('Menge') as HTMLInputElement;
  const switchTo = (name: RegExp) =>
    fireEvent.click(
      within(screen.getByRole('listbox', { name: 'Einheit für Eintopf' })).getByRole('option', { name }),
    );

  for (const keepEmpty of [false, true]) {
    it(`shows 10 500 g as an error and commits nothing until it fits (${keepEmpty ? 'card' : 'food page'})`, () => {
      const onCommit = vi.fn();
      render(<FoodPage onCommit={onCommit} keepEmpty={keepEmpty} />);
      switchTo(/^Gramm$/);
      // Not clamped to 9 999: the field shows the real amount, marked invalid, and nothing is saved.
      expect(onCommit).toHaveBeenLastCalledWith({ portion: gram, quantity: null });
      expect(field().value).toBe('10500');
      expect(field().getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByText('Höchstens 9.999 g')).toBeTruthy();
      expect(screen.getByRole('option', { name: /^Gramm$/ }).getAttribute('aria-selected')).toBe('true');
      // A fitting amount is taken in the new unit.
      fireEvent.change(field(), { target: { value: '9000' } });
      expect(onCommit).toHaveBeenLastCalledWith({ portion: gram, quantity: 9000 });
      expect(field().getAttribute('aria-invalid')).toBeNull();
    });
  }

  it('switching back to the old unit restores the amount', () => {
    const onCommit = vi.fn();
    render(<FoodPage onCommit={onCommit} keepEmpty />);
    switchTo(/^Gramm$/);
    switchTo(/Ganzes Rezept/);
    expect(onCommit).toHaveBeenLastCalledWith({ portion: recipe, quantity: 3 });
    expect(field().value).toBe('3');
    expect(field().getAttribute('aria-invalid')).toBeNull();
  });

  it('never converts a typed amount above the maximum: the field is empty in the new unit', () => {
    const onCommit = vi.fn();
    const piece: Portion = { label: 'Stück', grams: 120 };
    render(<FoodPage onCommit={onCommit} portions={[gram, piece]} start={{ portion: piece, quantity: 1 }} />);
    fireEvent.change(field(), { target: { value: '200' } });
    expect(screen.getByText('Höchstens 99 Portionen')).toBeTruthy();
    switchTo(/^Gramm$/);
    expect(field().value).toBe('');
    expect(field().getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByText(/Höchstens/)).toBeNull();
    expect(onCommit).toHaveBeenLastCalledWith({ portion: gram, quantity: null });
  });

  it("a portion whose weight changed: both on the wheel, the entry's chosen, the count stays on a switch", () => {
    const onCommit = vi.fn();
    const now = { label: 'Bonbon', grams: 2.35 };
    const logged = { label: 'Bonbon', grams: 100 };
    render(
      <FoodPage
        onCommit={onCommit}
        portions={[gram, now, logged]}
        start={{ portion: logged, quantity: 3 }}
      />,
    );
    const option = (name: string) => screen.getByRole('option', { name: name.replace(' g', '\u00a0g') });
    expect(option('Bonbon (100 g)').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('= 300 g')).toBeTruthy();
    fireEvent.click(option('Bonbon (2,35 g)'));
    expect(onCommit).toHaveBeenLastCalledWith({ portion: now, quantity: 3 });
    expect(option('Bonbon (2,35 g)').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('= 7,05 g')).toBeTruthy();
  });

  describe('unit switch (round 14 D1): a number set by hand stays, any other amount keeps its grams', () => {
    const spoon: Portion = { label: 'EL', grams: 15 };
    const piece: Portion = { label: 'Stück', grams: 120 };
    const bowl: Portion = { label: 'Portion (350 g)', grams: 350 };
    const units = [gram, spoon, piece, bowl];
    const page = (start: Amount, outside?: Amount) => {
      const onCommit = vi.fn();
      render(<FoodPage onCommit={onCommit} portions={units} start={start} outside={outside} />);
      return onCommit;
    };
    const type = (v: string) => fireEvent.change(field(), { target: { value: v } });

    it('"2" typed, then EL: 2 EL', () => {
      const onCommit = page({ portion: gram, quantity: 100 });
      type('2');
      switchTo(/^EL/);
      expect(onCommit).toHaveBeenLastCalledWith({ portion: spoon, quantity: 2 });
      expect(field().value).toBe('2');
    });

    it('"2" typed, Stück, then Gramm: 240 g (no way back after keeping the number)', () => {
      const onCommit = page({ portion: gram, quantity: 100 });
      type('2');
      switchTo(/^Stück/);
      expect(onCommit).toHaveBeenLastCalledWith({ portion: piece, quantity: 2 });
      switchTo(/^Gramm$/);
      expect(onCommit).toHaveBeenLastCalledWith({ portion: gram, quantity: 240 });
    });

    it('a start amount converts on the raster, straight back restores it exactly', () => {
      const onCommit = page({ portion: gram, quantity: 37 });
      switchTo(/^Portion/);
      expect(onCommit).toHaveBeenLastCalledWith({ portion: bowl, quantity: 0.25 });
      switchTo(/^Gramm$/);
      expect(onCommit).toHaveBeenLastCalledWith({ portion: gram, quantity: 37 });
      expect(field().value).toBe('37');
    });

    it('a start amount through two units: the grams of the rounded amount', () => {
      const onCommit = page({ portion: gram, quantity: 37 });
      switchTo(/^Portion/);
      switchTo(/^EL/);
      // 0,25 × 350 g = 87,5 g = 5,83 EL → 5,75.
      expect(onCommit).toHaveBeenLastCalledWith({ portion: spoon, quantity: 5.75 });
    });

    it('the wheel turned by hand: the number stays', () => {
      const onCommit = page({ portion: gram, quantity: 5 });
      fireEvent.keyDown(screen.getByRole('slider', { name: 'Menge Eintopf' }), { key: 'ArrowUp' });
      expect(onCommit).toHaveBeenLastCalledWith({ portion: gram, quantity: 10 });
      switchTo(/^EL/);
      expect(onCommit).toHaveBeenLastCalledWith({ portion: spoon, quantity: 10 });
    });

    it('an amount changed from outside after typing converts its grams', () => {
      const onCommit = page({ portion: gram, quantity: 100 }, { portion: gram, quantity: 200 });
      type('2');
      fireEvent.click(screen.getByText('von außen'));
      switchTo(/^EL/);
      expect(onCommit).toHaveBeenLastCalledWith({ portion: spoon, quantity: 13.25 });
    });

    it('a kept number over the maximum is an error, the next switch empties it', () => {
      const onCommit = page({ portion: gram, quantity: 100 });
      type('300');
      switchTo(/^EL/);
      expect(screen.getByText('Höchstens 99 Portionen')).toBeTruthy();
      expect(onCommit).toHaveBeenLastCalledWith({ portion: spoon, quantity: null });
      switchTo(/^Gramm$/);
      expect(field().value).toBe('');
      expect(onCommit).toHaveBeenLastCalledWith({ portion: gram, quantity: null });
    });
  });
});
