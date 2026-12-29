import { uuidv7 } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { addActivityToTraining, readTrainingDraft, startNewTraining } from '@/db/trainingDraft';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
const params = { templateId: '' };
let searchParams: Record<string, unknown> = {};
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
  useParams: () => params,
  useSearch: () => searchParams,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
  useBlocker: () => ({ status: 'idle' }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: '/x', search: {}, state: {} } }),
}));
// The undo callbacks of the toasts, newest last; dismissed toasts are recorded.
const undos: (() => void)[] = [];
const dismissed: unknown[] = [];
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: (_m: unknown, onUndo: () => void) => {
      undos.push(onUndo);
      return undos.length;
    },
    dismiss: (id: unknown) => dismissed.push(id),
  });
  return { notify: fn, ACTION_MS: 10_000 };
});

let sessionDb: UserDb;
beforeEach(async () => {
  sessionDb = new UserDb(`te-${uuidv7()}`);
  undos.length = 0;
  dismissed.length = 0;
  searchParams = {};
  params.templateId = await saveTraining(sessionDb, {
    name: 'Zirkel',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
      { typeKey: 'stretching', typeName: 'Dehnen', minutes: 15, intensity: 'light', note: null },
    ],
  });
});
afterEach(() => cleanup());

const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));

describe('TrainingEditorPage', () => {
  it('blocks saving while the open duration field holds no valid duration', async () => {
    render(<TrainingEditorPage />);
    const minutes = (await screen.findByLabelText('Dauer')) as HTMLInputElement;
    const save = () => screen.getByRole('button', { name: 'Speichern' });
    fireEvent.change(minutes, { target: { value: '45' } });
    await waitFor(() => expect((save() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(minutes, { target: { value: '' } });
    await waitFor(() => expect((save() as HTMLButtonElement).disabled).toBe(true));
    fireEvent.change(minutes, { target: { value: '0' } });
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(minutes, { target: { value: '40' } });
    await waitFor(() => expect((save() as HTMLButtonElement).disabled).toBe(false));
  });

  it('an undo after the editor is gone writes no draft again', async () => {
    const view = render(<TrainingEditorPage />);
    const remove = await screen.findByRole('button', { name: /^Dehnen.* entfernen$/ });
    fireEvent.click(remove);
    await settle();
    expect(await readTrainingDraft(sessionDb, params.templateId)).not.toBeNull();
    // Saved and closed: the draft is gone with the editor.
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await settle();
    expect(await readTrainingDraft(sessionDb, params.templateId)).toBeNull();
    view.unmount();
    expect(dismissed).toContain(1);
    act(() => undos[0]!());
    await settle();
    expect(await readTrainingDraft(sessionDb, params.templateId)).toBeNull();
  });

  it('removing an activity in the editor is the red trash', async () => {
    render(<TrainingEditorPage />);
    const remove = await screen.findByRole('button', { name: /^Dehnen.* entfernen$/ });
    expect(remove.querySelector('svg')?.getAttribute('class')).toContain('text-destructive');
  });

  it('logging has the same red trash, and its undo goes with the page', async () => {
    searchParams = { date: '2026-12-18' };
    const view = render(<TrainingEditorPage />);
    const leave = await screen.findByRole('button', { name: /^Dehnen.* entfernen$/ });
    expect(leave.querySelector('svg')?.getAttribute('class')).toContain('text-destructive');
    fireEvent.click(leave);
    await settle();
    expect(undos).toHaveLength(1);
    view.unmount();
    expect(dismissed).toContain(1);
  });

  it('a new training shows its kcal as soon as it has an activity, as the meal editor its sum', async () => {
    params.templateId = await startNewTraining(sessionDb);
    const view = render(<TrainingEditorPage />);
    await screen.findByRole('button', { name: 'Aktivität hinzufügen' });
    expect(screen.queryByText('Verbrauch beim aktuellen Gewicht')).toBeNull();
    view.unmount();
    await addActivityToTraining(sessionDb, params.templateId, {
      typeKey: 'strength',
      typeName: 'Krafttraining',
      minutes: 30,
      intensity: 'moderate',
      note: null,
    });
    render(<TrainingEditorPage />);
    expect(await screen.findByText('Verbrauch beim aktuellen Gewicht')).toBeTruthy();
  });

  it('the activities are a list of the library', async () => {
    render(<TrainingEditorPage />);
    const list = await screen.findByRole('list', { name: 'Aktivitäten' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });
});
