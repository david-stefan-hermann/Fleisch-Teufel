import { DEFAULT_MACRO_PLAN, targetsForDate, type MacroPlan } from '@ft/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComputedValueField } from '@/components/ComputedValueField';
import { DurationField } from '@/components/DurationField';
import { MacroPlanPicker } from '@/components/MacroPlanPicker';
import { NumberField } from '@/components/NumberField';
import { NutrientEditor } from '@/components/NutrientEditor';
import { TotalAmount } from '@/components/TotalAmount';
import { initFromFood } from '@/features/foods/customFoodForm';

afterEach(cleanup);

/** Accessible description of an element: the texts its `aria-describedby` ids point at. */
const description = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

describe('N8: errors wait until the field is left', () => {
  it('DurationField reports null at once, shows the error only on blur', () => {
    const onCommit = vi.fn();
    render(<DurationField value={30} onCommit={onCommit} />);
    const field = screen.getByLabelText('Dauer');
    fireEvent.change(field, { target: { value: '' } });
    expect(onCommit).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field.getAttribute('aria-invalid')).toBeNull();
    fireEvent.blur(field);
    expect(screen.getByRole('alert').textContent).toBe('Bitte eine Dauer ab 1 Minute eingeben');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    // Typing again hides it until the field is left again.
    fireEvent.change(field, { target: { value: '0' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(field);
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.change(field, { target: { value: '40' } });
    fireEvent.blur(field);
    expect(onCommit).toHaveBeenLastCalledWith(40);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('MacroPlanPicker blocks the page at once, the red text waits for blur', () => {
    function Harness() {
      const [plan, setPlan] = useState<MacroPlan>({
        ...DEFAULT_MACRO_PLAN,
        preset: 'custom',
        fatPct: 30,
        carbsPct: null,
      });
      const [valid, setValid] = useState(true);
      return (
        <>
          <MacroPlanPicker
            plan={plan}
            onChange={setPlan}
            onValidChange={setValid}
            kcal={2200}
            weightKg={80}
          />
          <button type="button" disabled={!valid}>
            Speichern
          </button>
        </>
      );
    }
    render(<Harness />);
    const save = () => screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;
    const protein = screen.getByLabelText('Eiweiß');
    fireEvent.change(protein, { target: { value: '3,5' } });
    expect(save().disabled).toBe(true);
    expect(screen.queryByText(/^0,8 bis 3,0\sg\/kg$/)).toBeNull();
    fireEvent.blur(protein);
    expect(screen.getByRole('alert').textContent).toMatch(/^0,8 bis 3,0\sg\/kg$/);
    expect(save().disabled).toBe(true);
  });

  it('TotalAmount shows a refused total only on blur and commits nothing', () => {
    const onCommit = vi.fn();
    render(<TotalAmount id="t" scale={1} baseGrams={400} label="Gegessen gesamt" onCommit={onCommit} />);
    const field = screen.getByLabelText('Gegessen gesamt');
    fireEvent.change(field, { target: { value: '0' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(field);
    expect(screen.getByRole('alert').textContent).toBe('Bitte eine Menge größer 0 eingeben');
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe('N9: unit, marks and notes belong to the field', () => {
  it('NumberField names its unit and its hint in the description, the note is a FieldNote', () => {
    render(<NumberField label="Eiweiß" unit="g" value={120} onValueChange={() => {}} hint="pro Tag" />);
    const field = screen.getByLabelText('Eiweiß');
    expect(description(field)).toBe('g pro Tag');
    expect(document.querySelector('[aria-live]')).toBeNull();
  });

  it('NumberField keeps ids given by the caller', () => {
    render(
      <>
        <p id="extra">aus den Makros</p>
        <NumberField
          label="Kalorien"
          unit="kcal"
          value={1}
          onValueChange={() => {}}
          aria-describedby="extra"
        />
      </>,
    );
    expect(description(screen.getByLabelText('Kalorien'))).toBe('kcal aus den Makros');
  });

  it('ComputedValueField links its marks and its grey line', () => {
    render(
      <ComputedValueField
        label="Verbrauch"
        marks={['Standardgewicht']}
        computed={300}
        onOwnChange={() => {}}
        unit="kcal"
        tone="exercise"
        note="MET 8 · 70 kg"
      />,
    );
    expect(description(screen.getByLabelText('Verbrauch'))).toBe('kcal Standardgewicht MET 8 · 70 kg');
  });
});

describe('N10: DurationField chips are not named like the field', () => {
  it('names the group "… schnell wählen"', () => {
    render(<DurationField value={30} onCommit={() => {}} name="Radfahren" />);
    expect(screen.getByRole('group', { name: 'Dauer Radfahren schnell wählen' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Dauer' })).toBeNull();
  });
});

describe('N11: TotalAmount is a named group with a silent percentage', () => {
  it('names the group and the percentage "Gesamtmenge"', () => {
    render(<TotalAmount id="t" scale={1.5} baseGrams={400} label="Gegessen gesamt" onCommit={() => {}} />);
    expect(screen.getByRole('group', { name: 'Gesamtmenge' })).toBeTruthy();
    const out = document.getElementById('t')!;
    expect(out.getAttribute('aria-live')).toBe('off');
    expect(document.getElementById(out.getAttribute('aria-labelledby')!)?.textContent).toBe('Gesamtmenge');
  });
});

describe('N14: NutrientEditor shows no "0" in empty fields', () => {
  it('has no placeholder (empty means no value, never 0)', () => {
    render(
      <NutrientEditor
        state={initFromFood(null)}
        onChange={() => {}}
        onResetKcal={() => {}}
        targets={{ micros: targetsForDate([], '2026-12-19').micros }}
      />,
    );
    expect(document.querySelectorAll('input[placeholder]')).toHaveLength(0);
  });
});
