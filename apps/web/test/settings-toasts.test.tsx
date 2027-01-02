import { SETTINGS_ID, uuidv7 } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveSettings } from '@/db/settings';
import { MorePage } from '@/features/more/MorePage';
import { ProfilePage } from '@/features/more/ProfilePage';
import { StepsSettingsPage } from '@/features/steps/StepsSettingsPage';

/* Settings that apply at once say so with "Rückgängig"; a form follows another device where it was not touched. */

let db: UserDb;
const sync = { getState: () => syncState, subscribe: () => () => {} };
const syncState = { status: 'idle', pending: 0 };
vi.mock('@/app/session', () => ({
  useDb: () => db,
  useSession: () => ({ db, sync, user: { email: 'a@b.de' } }),
  useSessionContext: () => ({ serverInfo: null }),
  useFeatures: () => ({ bolus: false }),
}));
vi.mock('@/hooks/useSettingsForm', () => ({
  useSettingsForm: () => ({ blocker: { status: 'idle' }, close: () => {} }),
}));
vi.mock('@/components/SyncIndicator', () => ({
  useSyncState: () => ({ status: 'idle', pending: 0 }),
  syncLabel: () => '',
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ history: { length: 1, back: vi.fn() } }),
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children?: ReactNode }) => <a href="/">{children}</a>,
}));
const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), undo: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify, ACTION_MS: 10_000 }));

beforeEach(async () => {
  db = new UserDb(`settings-toasts-${uuidv7()}`);
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  await saveSettings(db, { onboardedAt: 1, sex: 'male', heightCm: 180 });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/** Takes back what the last toast offers. */
const undo = async () => {
  const [, back] = notify.undo.mock.lastCall!;
  await act(async () => {
    (back as () => void)();
  });
};

describe('"Mehr": what counts toward the goal', () => {
  it.each([
    ['Training aufs Ziel anrechnen', 'addExerciseCalories'],
    ['Schritte aufs Ziel anrechnen', 'addStepsCalories'],
  ] as const)('%s offers "Rückgängig", as on the desktop', async (label, field) => {
    render(<MorePage />);
    // The switches show their default before the settings are read; wait for the read.
    await act(() => new Promise((r) => setTimeout(r, 100)));
    await waitFor(() => expect(screen.getByRole('switch', { name: label }).ariaChecked).toBe('true'));
    fireEvent.click(screen.getByRole('switch', { name: label }));
    await waitFor(() => expect(notify.undo).toHaveBeenCalled());
    expect(notify.undo.mock.lastCall![0]).toBe('Anrechnung geändert');
    await undo();
    await waitFor(async () => expect((await db.settings.get(SETTINGS_ID))![field]).not.toBe(false));
  });
});

describe('"Eintragen ab"', () => {
  it('offers "Rückgängig"', async () => {
    render(<StepsSettingsPage />);
    const field = await screen.findByRole('textbox', { name: 'Eintragen ab' });
    fireEvent.change(field, { target: { value: '4000' } });
    fireEvent.blur(field);
    await waitFor(() => expect(notify.undo).toHaveBeenCalled());
    expect(notify.undo.mock.lastCall![0]).toBe('Eintragen ab geändert');
    expect(notify.success).not.toHaveBeenCalled();
    await undo();
    await waitFor(async () => expect((await db.settings.get(SETTINGS_ID))!.stepsMinimum ?? null).toBeNull());
  });
});

describe('"Profil" and a change on another device', () => {
  const height = () => screen.getByRole('textbox', { name: 'Größe' }) as HTMLInputElement;
  const save = () => screen.getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;

  it('an untouched form follows it and has nothing to save', async () => {
    render(<ProfilePage />);
    await waitFor(() => expect(height().value).toBe('180'));
    await act(() => saveSettings(db, { heightCm: 182 }));
    await waitFor(() => expect(height().value).toBe('182'));
    expect(save().disabled).toBe(true);
  });

  it('saves only the edited field', async () => {
    render(<ProfilePage />);
    await waitFor(() => expect(height().value).toBe('180'));
    fireEvent.change(height(), { target: { value: '181' } });
    await act(() => saveSettings(db, { sex: 'female' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Weiblich' }).ariaChecked).toBe('true'));
    fireEvent.click(save());
    await waitFor(async () => expect((await db.settings.get(SETTINGS_ID))!.heightCm).toBe(181));
    expect((await db.settings.get(SETTINGS_ID))!.sex).toBe('female');
  });
});
