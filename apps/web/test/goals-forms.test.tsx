import { dayId, DEFAULT_MACRO_PLAN, uuidv7, type MacroPlan } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MacroPlanPicker } from '@/components/MacroPlanPicker';
import { UserDb } from '@/db/dexie';
import { saveSettings } from '@/db/settings';
import { saveRecord } from '@/db/write';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { saveOnboarding } from '@/features/goals/saveOnboarding';
import { today } from '@/lib/day';
import { goalFrom } from './desk-records';

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/hooks/useSettingsForm', () => ({
  useSettingsForm: () => ({ blocker: { status: 'idle' }, close: () => {} }),
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));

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

describe('the page "Ziele" of the phone while another device changes the goals', () => {
  const kcal = () => (screen.getByLabelText('Kalorien') as HTMLInputElement).value;
  const save = () => screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;
  const stored = async () => (await db.goals.get(dayId.goal(today())))!.days[0]!.kcal;
  /** Opens the page over 2,000 kcal; the returned function is the other device. */
  const open = async () => {
    db = new UserDb(`t-${uuidv7()}`);
    await saveSettings(db, { onboardedAt: 1 });
    await saveRecord(db, 'goals', goalFrom(today(), 2000));
    render(<GoalsPage />);
    await waitFor(() => expect(kcal()).toBe('2000'));
    return (value: number) => act(() => saveRecord(db, 'goals', goalFrom(today(), value)));
  };

  it('an untouched page takes them over and has nothing to save', async () => {
    const write = await open();
    await write(2150);
    await waitFor(() => expect(kcal()).toBe('2150'));
    expect(save().disabled).toBe(true);
  });

  it('saving something else leaves the new targets alone', async () => {
    const write = await open();
    fireEvent.click(screen.getAllByRole('radio', { name: /Low Carb|Kohlenhydrat/i })[0]!);
    fireEvent.change(screen.getByLabelText('Zielgewicht'), { target: { value: '70' } });
    await write(2150);
    await waitFor(() => expect(kcal()).toBe('2150'));
    fireEvent.click(save());
    await waitFor(async () => {
      const s = await db.settings.get('profile');
      expect(s).toMatchObject({ targetWeightKg: 70 });
      expect(s!.macroPlan).toBeTruthy();
    });
    expect(await stored()).toBe(2150);
  });

  it('a typed value stays', async () => {
    const write = await open();
    fireEvent.change(screen.getByLabelText('Kalorien'), { target: { value: '1800' } });
    await write(2150);
    await new Promise((r) => setTimeout(r, 50));
    expect(kcal()).toBe('1800');
    expect(save().disabled).toBe(false);
  });
});
