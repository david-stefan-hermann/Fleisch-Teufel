import { uuidv7 } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
const params = { templateId: '' };
// The router blocker as the test sets it: "blocked" shows the discard dialog.
const blocker = { status: 'idle' as 'idle' | 'blocked', reset: vi.fn(), proceed: vi.fn() };
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
  useParams: () => params,
  useSearch: () => ({}),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
  useBlocker: () => blocker,
}));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, { success: () => 0, error: () => 0, undo: () => 0, dismiss: () => {} });
  return { notify: fn, ACTION_MS: 10_000 };
});

let sessionDb: UserDb;
beforeEach(async () => {
  sessionDb = new UserDb(`ted-${uuidv7()}`);
  blocker.status = 'idle';
  params.templateId = await saveTraining(sessionDb, {
    name: 'Zirkel',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
    ],
  });
});
afterEach(() => cleanup());

describe('TrainingEditorPage discard dialog', () => {
  it('offers no "Speichern" while the open duration is invalid', async () => {
    const view = render(<TrainingEditorPage />);
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Zirkel neu' } });
    fireEvent.change(screen.getByLabelText('Dauer'), { target: { value: '' } });
    // Leaving now: the blocker holds the navigation and the dialog opens.
    blocker.status = 'blocked';
    view.rerender(<TrainingEditorPage />);
    const dialog = await screen.findByRole('dialog');
    const save = await waitFor(() => {
      const b = Array.from(dialog.querySelectorAll('button')).find((x) => x.textContent === 'Speichern');
      expect(b).toBeDefined();
      return b!;
    });
    expect(save.disabled).toBe(true);
  });

  it('offers "Speichern" with a valid duration', async () => {
    const view = render(<TrainingEditorPage />);
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Zirkel neu' } });
    blocker.status = 'blocked';
    view.rerender(<TrainingEditorPage />);
    const dialog = await screen.findByRole('dialog');
    const save = Array.from(dialog.querySelectorAll('button')).find((x) => x.textContent === 'Speichern');
    expect(save?.disabled).toBe(false);
  });
});
