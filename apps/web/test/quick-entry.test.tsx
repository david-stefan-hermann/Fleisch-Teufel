import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  emptyQuickEntry,
  QuickEntryFields,
  quickEntryFrom,
  quickEntryMacroKcal,
  quickEntryValid,
  type QuickEntryState,
} from '@/features/foods/QuickEntryFields';

afterEach(cleanup);

describe('quickEntryMacroKcal', () => {
  it('is null without a macro above 0 and rounds the 4/4/9 sum', () => {
    expect(quickEntryMacroKcal({ protein: null, carbs: null, fat: null })).toBeNull();
    expect(quickEntryMacroKcal({ protein: 0, carbs: 0, fat: 0 })).toBeNull();
    expect(quickEntryMacroKcal({ protein: 3, carbs: 14, fat: 5 })).toBe(113);
    expect(quickEntryMacroKcal({ protein: 1.1, carbs: null, fat: null })).toBe(4);
  });
});

describe('quickEntryFrom', () => {
  const base = { text: 'Cappuccino', protein: 3, carbs: 14, fat: 5 };
  it('kcal equal to the macros follow them again, other kcal count as typed', () => {
    expect(quickEntryFrom({ ...base, kcal: 113 }).kcalOwn).toBe(false);
    expect(quickEntryFrom({ ...base, kcal: 120 }).kcalOwn).toBe(true);
    expect(quickEntryFrom({ ...base, kcal: null }).kcalOwn).toBe(false);
  });
  it('without macros stored kcal are typed', () => {
    expect(quickEntryFrom({ text: '', kcal: 200, protein: null, carbs: null, fat: null }).kcalOwn).toBe(true);
  });
});

function Harness({ start = emptyQuickEntry() }: { start?: QuickEntryState }) {
  const [state, setState] = useState(start);
  return (
    <>
      <QuickEntryFields value={state} onChange={setState} />
      <output data-testid="state">{JSON.stringify(state)}</output>
    </>
  );
}
const state = () => JSON.parse(screen.getByTestId('state').textContent!) as QuickEntryState;
const kcal = () => screen.getByLabelText('Kalorien') as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('QuickEntryFields', () => {
  it('macros alone give the calories, which follow every change of the macros', () => {
    render(<Harness />);
    type('Protein', '3');
    type('Kohlenh.', '14');
    type('Fett', '5');
    expect(state()).toMatchObject({ kcal: 113, kcalOwn: false });
    expect(quickEntryValid(state())).toBe(true);
    expect(kcal().value).toBe('113');
    type('Fett', '10');
    expect(state()).toMatchObject({ kcal: 158, kcalOwn: false });
  });

  it('typed calories stay when the macros change; the link takes the computed ones again', () => {
    render(<Harness />);
    type('Protein', '3');
    type('Kalorien', '120');
    expect(state()).toMatchObject({ kcal: 120, kcalOwn: true });
    type('Kohlenh.', '14');
    expect(state()).toMatchObject({ kcal: 120, kcalOwn: true });
    fireEvent.click(screen.getByRole('button', { name: 'Berechneten Wert verwenden (68 kcal)' }));
    expect(state()).toMatchObject({ kcal: 68, kcalOwn: false });
  });

  it('a stored entry with matching kcal follows the macros, one with other kcal does not', () => {
    const stored = { text: 'Keks', protein: 3, carbs: 14, fat: 5 };
    render(<Harness start={quickEntryFrom({ ...stored, kcal: 113 })} />);
    type('Fett', '10');
    expect(state().kcal).toBe(158);
    cleanup();
    render(<Harness start={quickEntryFrom({ ...stored, kcal: 120 })} />);
    type('Fett', '10');
    expect(state().kcal).toBe(120);
  });

  it('without macros a typed number is just the value: no link, no mark', () => {
    render(<Harness />);
    type('Kalorien', '650');
    expect(state()).toMatchObject({ kcal: 650, kcalOwn: true });
    expect(screen.queryByRole('button', { name: /Berechneten Wert verwenden/ })).toBeNull();
    type('Kalorien', '');
    expect(state()).toMatchObject({ kcal: null, kcalOwn: false });
  });

  it('the calorie field looks the same with and without macros (label above, no box)', () => {
    // Logging (no macros) and editing an entry with macros showed two different fields (fotos.md 2.2).
    const shape = () => {
      const input = kcal();
      const field = input.closest('div.grid')!;
      return {
        labelFirst: field.firstElementChild?.tagName,
        box: Boolean(input.closest('.bg-card')),
        className: input.className,
      };
    };
    render(<Harness />);
    const plain = shape();
    cleanup();
    render(<Harness start={quickEntryFrom({ text: '', kcal: 113, protein: 3, carbs: 14, fat: 5 })} />);
    expect(shape()).toEqual(plain);
    expect(plain).toMatchObject({ labelFirst: 'LABEL', box: false });
  });
});
