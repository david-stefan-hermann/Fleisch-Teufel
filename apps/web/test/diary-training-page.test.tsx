import { dayId, trainingKcal, uuidv7, type ExerciseEntry, type Intensity } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ShouldBlockFn } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findNameTitle } from './rename';
import { UserDb } from '@/db/dexie';
import { logTrainings, saveTraining } from '@/db/entries';
import { groupVersion } from '@/db/groupDraft';
import {
  draftFromTrainingEntries,
  readTrainingGroupDraft,
  trainingGroupEntries,
  writeTrainingGroupDraft,
} from '@/db/trainingGroupDraft';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import { headItem, headItems, itemDisabled } from './headMenu';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { fmt0 } from '@/lib/format';

/*
 * The page of a logged training package `/diary-training/$groupId` (plan "trainingspaket-seite",
 * block 4), the training counterpart of the diary group page.
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
// `NotFoundPage` asks the sync state whether the device is offline.
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
const params = { groupId: '' };
const DAY = '2026-11-05';
const navigate = vi.fn();
// The router blocker as the test sets it: "blocked" shows the discard dialog; the page's rule is kept.
const blocker = {
  status: 'idle' as 'idle' | 'blocked',
  reset: vi.fn(),
  proceed: vi.fn(),
  shouldBlockFn: null as ShouldBlockFn | null,
};
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
  useParams: () => params,
  useSearch: () => ({ date: DAY }),
  useNavigate: () => navigate,
  useRouter: () => ({ history: { location: { state: {} }, go: vi.fn() } }),
  useBlocker: (opts: { shouldBlockFn: ShouldBlockFn }) => {
    blocker.shouldBlockFn = opts.shouldBlockFn;
    return blocker;
  },
}));
// Toasts: undo ones with their callback, the rest by kind; dismissed ids.
const undos: { message: string; onUndo: () => void }[] = [];
const said: { kind: 'success' | 'error'; message: string }[] = [];
const dismissed: unknown[] = [];
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, {
    success: (message: string) => said.push({ kind: 'success', message }),
    error: (message: string) => said.push({ kind: 'error', message }),
    undo: (message: string, onUndo: () => void) => {
      undos.push({ message, onUndo });
      return `undo-${undos.length}`;
    },
    dismiss: (id: unknown) => dismissed.push(id),
  });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});
// Saving waits for `gate` while a test holds it (to see the busy button).
let gate: Promise<void> | null = null;
vi.mock('@/db/trainingGroupDraft', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db/trainingGroupDraft')>();
  return {
    ...actual,
    saveTrainingGroupDraft: async (...args: Parameters<typeof actual.saveTrainingGroupDraft>) => {
      if (gate) await gate;
      return actual.saveTrainingGroupDraft(...args);
    },
  };
});

let db: UserDb;
beforeEach(() => {
  db = new UserDb(`dtp-${uuidv7()}`);
  blocker.status = 'idle';
  blocker.shouldBlockFn = null;
  navigate.mockClear();
  undos.length = 0;
  said.length = 0;
  dismissed.length = 0;
  gate = null;
});
afterEach(() => cleanup());

const STRENGTH = { light: 3.5, moderate: 5.0, vigorous: 6.0 };
const RUN = { light: 7, moderate: 9.8, vigorous: 11.8 };

const weigh = (date: string, kg: number) =>
  saveRecord(db, 'weightEntries', { id: dayId.weight(date), date, kg });

const row = (
  typeKey: string,
  name: string,
  met: number,
  kg: number,
  minutes: number,
  intensity: Intensity,
) => ({
  typeKey,
  name,
  minutes,
  intensity,
  met,
  weightKg: kg,
  kcal: trainingKcal(met, kg, minutes),
  note: null,
});

/** "Push Day": strength 45 min moderate and running 20 min light, logged with 70 kg. */
async function seedPackage() {
  const templateId = await saveTraining(db, {
    name: 'Push Day',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
      { typeKey: 'running', typeName: 'Laufen / Joggen', minutes: 20, intensity: 'light', note: null },
    ],
  });
  const ids = await logTrainings(db, DAY, [
    { ...row('strength', 'Krafttraining', STRENGTH.moderate, 70, 45, 'moderate'), templateId, group: 'p' },
    { ...row('running', 'Laufen / Joggen', RUN.light, 70, 20, 'light'), templateId, group: 'p' },
  ]);
  params.groupId = (await db.exerciseEntries.get(ids[0]!))!.groupId!;
  return { templateId, ids };
}

/** Another device changes an entry, a moment later than the logging (its `updatedAt` moves). */
async function elsewhere(id: string, patch: Partial<Omit<ExerciseEntry, 'id' | 'updatedAt'>>) {
  await new Promise((r) => setTimeout(r, 5));
  await patchRecord(db, 'exerciseEntries', id, patch);
}

const settle = () => act(async () => new Promise((r) => setTimeout(r, 30)));
const footer = () => screen.getByRole('button', { name: 'Änderungen übernehmen' }) as HTMLButtonElement;
const shownActivities = () =>
  screen.queryAllByRole('button', { name: / entfernen$/ }).map((b) => b.getAttribute('aria-label'));
/** Types a duration into the open activity. */
const typeMinutes = (m: string) => fireEvent.change(screen.getByLabelText('Dauer'), { target: { value: m } });

describe('DiaryTrainingPage', () => {
  it('shows the saved training as title and the activities, the first one open', async () => {
    await weigh(DAY, 80);
    await seedPackage();
    render(<DiaryTrainingPage />);
    expect(await screen.findByRole('button', { name: 'Push Day, Name ändern' })).toBeTruthy();
    expect(shownActivities()).toEqual(['Krafttraining entfernen', 'Laufen / Joggen entfernen']);
    // The library's list (`ItemList`): one list, named after its card, a row per activity.
    const list = screen.getByRole('list', { name: 'Aktivitäten' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    // Only the open row has fields.
    expect(screen.getAllByLabelText('Dauer')).toHaveLength(1);
    const total = trainingKcal(STRENGTH.moderate, 70, 45) + trainingKcal(RUN.light, 70, 20);
    expect(screen.getByText(`${fmt0(total)} kcal`)).toBeTruthy();
    expect(footer().disabled).toBe(true);
  });

  it('shows "Eintrag nicht gefunden" for an unknown package', async () => {
    params.groupId = 'nope';
    render(<DiaryTrainingPage />);
    expect(await screen.findByText('Eintrag nicht gefunden')).toBeTruthy();
    // The head names the kind of page, as on the meal group page.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Eintrag');
  });

  it('titles a package without a saved training with its sports', async () => {
    const ids = await logTrainings(db, DAY, [
      { ...row('strength', 'Krafttraining', STRENGTH.moderate, 70, 45, 'moderate'), group: 'p' },
      { ...row('running', 'Laufen / Joggen', RUN.light, 70, 20, 'light'), group: 'p' },
    ]);
    params.groupId = (await db.exerciseEntries.get(ids[0]!))!.groupId!;
    render(<DiaryTrainingPage />);
    // The page's title in the content (`NameTitle`); the head names the kind of page.
    const title = await findNameTitle();
    expect(title.textContent).toContain('Krafttraining');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Eintrag bearbeiten');
  });

  it('drops an untouched draft when another device changed the package', async () => {
    await weigh(DAY, 80);
    const { ids } = await seedPackage();
    const entries = await trainingGroupEntries(db, params.groupId, DAY);
    await writeTrainingGroupDraft(db, draftFromTrainingEntries(entries));
    // Sorted on another device: nothing the draft holds differs, but the version moved.
    await elsewhere(ids[1]!, { loggedAt: entries[1]!.loggedAt + 1000 });
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    await waitFor(async () => expect(await readTrainingGroupDraft(db, params.groupId)).toBeNull());
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
    expect(shownActivities()).toEqual(['Krafttraining entfernen', 'Laufen / Joggen entfernen']);
  });

  it('shows the conflict banner for a touched draft; keeping it rebases the draft', async () => {
    await weigh(DAY, 80);
    const { ids } = await seedPackage();
    const entries = await trainingGroupEntries(db, params.groupId, DAY);
    const draft = draftFromTrainingEntries(entries);
    await writeTrainingGroupDraft(db, {
      ...draft,
      items: draft.items.map((i, j) => (j === 0 ? { ...i, minutes: 60 } : i)),
    });
    await elsewhere(ids[1]!, { note: 'Intervalle' });
    render(<DiaryTrainingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Meine Änderungen behalten' }));
    const now = await trainingGroupEntries(db, params.groupId, DAY);
    await waitFor(async () =>
      expect((await readTrainingGroupDraft(db, params.groupId))?.baseUpdatedAt).toBe(groupVersion(now)),
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull());
    expect((await readTrainingGroupDraft(db, params.groupId))!.items[0]!.minutes).toBe(60);
  });

  it('recomputes the kcal of a changed duration with the weight of the day and saves them', async () => {
    await weigh(DAY, 80);
    const { ids } = await seedPackage();
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    typeMinutes('60');
    await settle();
    const kcal = trainingKcal(STRENGTH.moderate, 80, 60);
    expect(screen.getByText(`+${fmt0(kcal)}`)).toBeTruthy();
    expect(footer().disabled).toBe(false);
    fireEvent.click(footer());
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    const strength = (await db.exerciseEntries.get(ids[0]!))!;
    expect(strength).toMatchObject({ minutes: 60, weightKg: 80, kcal });
    // The untouched activity keeps what it stored.
    expect((await db.exerciseEntries.get(ids[1]!))!.weightKg).toBe(70);
    expect(said).toContainEqual({ kind: 'success', message: 'Änderungen übernommen' });
    expect(await readTrainingGroupDraft(db, params.groupId)).toBeNull();
  });

  it('keeps weight and kcal for a note only change', async () => {
    await weigh(DAY, 80);
    const { ids } = await seedPackage();
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    fireEvent.change(screen.getByLabelText('Notiz (optional)'), { target: { value: 'Bankdrücken' } });
    await settle();
    fireEvent.click(footer());
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(await db.exerciseEntries.get(ids[0]!)).toMatchObject({
      note: 'Bankdrücken',
      weightKg: 70,
      kcal: trainingKcal(STRENGTH.moderate, 70, 45),
    });
  });

  it('marks "Standardgewicht" only at a changed activity and only without any weight', async () => {
    await seedPackage();
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    expect(screen.queryByText('Standardgewicht')).toBeNull();
    typeMinutes('60');
    await settle();
    expect(screen.getByText('Standardgewicht')).toBeTruthy();
  });

  it('shows no "Standardgewicht" for a changed activity when a weight exists', async () => {
    await weigh('2026-11-20', 82);
    await seedPackage();
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    typeMinutes('60');
    await settle();
    expect(screen.queryByText('Standardgewicht')).toBeNull();
    // Before the first weighing the earliest one after the day counts.
    expect(screen.getByText(`+${fmt0(trainingKcal(STRENGTH.moderate, 82, 60))}`)).toBeTruthy();
  });

  it('removes an activity with undo; the last one too, then saving waits', async () => {
    await weigh(DAY, 80);
    await seedPackage();
    render(<DiaryTrainingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Krafttraining entfernen' }));
    await settle();
    expect(shownActivities()).toEqual(['Laufen / Joggen entfernen']);
    expect(
      (screen.getByRole('button', { name: 'Laufen / Joggen entfernen' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(undos.map((u) => u.message)).toEqual(['„Krafttraining“ entfernt']);
    expect(footer().disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Laufen / Joggen entfernen' }));
    await settle();
    expect(shownActivities()).toEqual([]);
    expect(footer().disabled).toBe(true);
    act(() => undos[1]!.onUndo());
    act(() => undos[0]!.onUndo());
    await settle();
    expect(shownActivities()).toEqual(['Krafttraining entfernen', 'Laufen / Joggen entfernen']);
    expect((await readTrainingGroupDraft(db, params.groupId))!.items.map((i) => i.typeKey)).toEqual([
      'strength',
      'running',
    ]);
  });

  it('deletes all activities with undo and leaves to the diary of the day', async () => {
    await weigh(DAY, 80);
    const { ids } = await seedPackage();
    render(<DiaryTrainingPage />);
    fireEvent.click(await headItem('Eintrag löschen'));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(navigate.mock.calls[0]![0]).toMatchObject({ to: '/', search: { date: DAY } });
    expect(undos.map((u) => u.message)).toEqual(['„Push Day“ gelöscht']);
    for (const id of ids) expect((await db.exerciseEntries.get(id))!.deleted).toBe(true);
    undos[0]!.onUndo();
    await waitFor(async () => {
      for (const id of ids) expect((await db.exerciseEntries.get(id))!.deleted).toBe(false);
    });
  });

  it('updates the saved training from the page at once ("„…“ aktualisieren", no dialog)', async () => {
    await weigh(DAY, 80);
    const { templateId } = await seedPackage();
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    typeMinutes('60');
    await settle();
    fireEvent.click(await headItem('„Push Day“ aktualisieren'));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
    const template = (await db.exerciseTemplates.get(templateId))!;
    expect(template.name).toBe('Push Day');
    expect(template.minutes).toBe(60);
    expect(said).toContainEqual({ kind: 'success', message: '„Push Day“ gespeichert' });
  });

  it('saves a new training and attaches the entries to it', async () => {
    await weigh(DAY, 80);
    const { templateId, ids } = await seedPackage();
    render(<DiaryTrainingPage />);
    // Equal to its saved training: nothing to save or update (plan 2026-12-koepfe-ein-menue, H2).
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    await settle();
    expect((await headItems()).map((i) => i.text)).toEqual(['Anpinnen', undefined, 'Eintrag löschen']);
    // A changed duration differs: the update and, as its own item, a new one with a name (B).
    typeMinutes('50');
    await settle();
    expect((await headItems()).map((i) => i.text)).toEqual([
      '„Push Day“ aktualisieren',
      'Als neues Training speichern',
      'Anpinnen',
      undefined,
      'Eintrag löschen',
    ]);
    fireEvent.click(await headItem('Als neues Training speichern'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('radio')).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Push Day kurz' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Training speichern' }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    const entry = (await db.exerciseEntries.get(ids[0]!))!;
    expect(entry.templateId).not.toBe(templateId);
    expect((await db.exerciseTemplates.get(entry.templateId!))!.name).toBe('Push Day kurz');
    expect(said).toContainEqual({ kind: 'success', message: '„Push Day kurz“ gespeichert' });
  });

  it('stays usable when the saved training was deleted: only a new one is offered', async () => {
    await weigh(DAY, 80);
    const { templateId, ids } = await seedPackage();
    await deleteRecord(db, 'exerciseTemplates', templateId);
    render(<DiaryTrainingPage />);
    // The title follows the deleted training's name.
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    fireEvent.click(await headItem('Als Training speichern'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('radio')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Training speichern' }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    const entry = (await db.exerciseEntries.get(ids[0]!))!;
    expect(entry.templateId).not.toBe(templateId);
    expect((await db.exerciseTemplates.get(templateId))!.deleted).toBe(true);
  });

  it('blocks leaving only with changes; the discard dialog says "Übernehmen"', async () => {
    await weigh(DAY, 80);
    await seedPackage();
    const view = render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    const leave = () =>
      blocker.shouldBlockFn!({
        next: { pathname: '/', search: { date: DAY } },
      } as unknown as Parameters<ShouldBlockFn>[0]);
    expect(leave()).toBe(false);
    typeMinutes('60');
    await settle();
    expect(leave()).toBe(true);
    blocker.status = 'blocked';
    view.rerender(<DiaryTrainingPage />);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Übernehmen' })).toBeTruthy();
  });

  it('shows the footer busy while saving', async () => {
    await weigh(DAY, 80);
    await seedPackage();
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    typeMinutes('60');
    await settle();
    let open!: () => void;
    gate = new Promise((r) => (open = r));
    fireEvent.click(footer());
    await waitFor(() => expect(footer().getAttribute('aria-busy')).toBe('true'));
    expect(footer().disabled).toBe(true);
    open();
    await waitFor(() => expect(navigate).toHaveBeenCalled());
  });

  it('refuses saving while the open duration holds no valid value', async () => {
    await weigh(DAY, 80);
    await seedPackage();
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Push Day, Name ändern' });
    typeMinutes('');
    await settle();
    expect(footer().disabled).toBe(true);
    expect(itemDisabled(await headItem('„Push Day“ aktualisieren'))).toBe(true);
  });
});
