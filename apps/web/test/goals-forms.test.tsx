import { dayId, DEFAULT_MACRO_PLAN, uuidv7, type MacroPlan } from '@ft/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { MacroPlanPicker } from '@/components/MacroPlanPicker';
import { UserDb } from '@/db/dexie';
import { saveSettings } from '@/db/settings';
import { saveOnboarding } from '@/features/goals/saveOnboarding';

afterEach(cleanup);

/** Like the goals page: the save button is blocked while the picker reports a refused value. */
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
      <MacroPlanPicker plan={plan} onChange={setPlan} onValidChange={setValid} kcal={2200} weightKg={80} />
      <button type="button" disabled={!valid}>
        Speichern
      </button>
      <output data-testid="protein">{String(plan.proteinPerKg)}</output>
    </>
  );
}

describe('MacroPlanPicker', () => {
  it('reports a refused value so the page cannot store the last valid one', () => {
    render(<Harness />);
    const save = () => screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;
    const protein = screen.getByLabelText('Eiweiß');
    fireEvent.change(protein, { target: { value: '3' } });
    expect(screen.getByTestId('protein').textContent).toBe('3');
    expect(save().disabled).toBe(false);

    fireEvent.change(protein, { target: { value: '3,5' } });
    fireEvent.blur(protein);
    expect(screen.getByText(/^0,8 bis 3,0\sg\/kg$/)).toBeTruthy();
    expect(save().disabled).toBe(true);

    // A refused fat share keeps it blocked after protein is fixed.
    fireEvent.change(screen.getByLabelText('Fett'), { target: { value: '50' } });
    fireEvent.change(protein, { target: { value: '2' } });
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Fett'), { target: { value: '25' } });
    expect(save().disabled).toBe(false);

    // Leaving "Eigene" with a refused value: the template is valid again.
    fireEvent.change(protein, { target: { value: '9' } });
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getAllByRole('radio')[0]!);
    expect(save().disabled).toBe(false);
  });
});

describe('saveOnboarding', () => {
  it('writes only its own fields on top of the current settings', async () => {
    const d = new UserDb(`t-${uuidv7()}`);
    await saveSettings(d, { onboardedAt: 123, sex: 'male' });
    // Another device changes settings the calculator does not ask about while the form is open.
    await saveSettings(d, { customMealNames: ['Brotzeit'], dayStartHour: 3 });
    await saveOnboarding(d, {
      profile: {
        sex: 'female',
        birthDate: '1990-06-15',
        heightCm: 168,
        activityLevel: 'light',
        targetWeightKg: 60,
        goalKind: 'lose',
        macroPlan: null,
      },
      weightKg: 70,
      target: { kcal: 1800, proteinG: 110, fatG: 60, carbsG: 200 },
      today: '2026-10-01',
    });
    expect(await d.settings.get('profile')).toMatchObject({
      sex: 'female',
      customMealNames: ['Brotzeit'],
      dayStartHour: 3,
      onboardedAt: 123,
      weeklyRateKg: -0.35,
    });
    expect(await d.goals.get(dayId.goal('2026-10-01'))).toBeTruthy();
  });
});
