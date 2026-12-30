import { metFor, trainingKcal, uuidv7, type ExerciseTemplate, type ISODate } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLIPBOARD_KEY,
  copySavedTrainingToClipboard,
  copySportToClipboard,
  sportPaste,
  type TrainingClipboard,
} from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { logTrainings, saveTraining } from '@/db/entries';
import { setPinned } from '@/db/pins';
import { currentTrainings } from '@/db/sports';
import { draftFromTrainingEntries, saveTrainingGroupDraft } from '@/db/trainingGroupDraft';
import { trainingHistory } from '@/db/trainingSuggestions';
import { purgeTrash, trashedTrainings } from '@/db/trash';
import { deleteRecord, patchRecord, restoreRecord, saveRecord } from '@/db/write';
import { applyOps } from '@/features/assistant/execute';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { CustomSportsPage } from '@/features/exercise/CustomSportsPage';
import { SportPage } from '@/features/exercise/SportPage';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { TrainingLogEditor } from '@/features/exercise/TrainingLogEditor';
import { TrainingSearchPage } from '@/features/exercise/TrainingSearchPage';
import { TrainingsPage } from '@/features/exercise/TrainingsPage';
import { TrainingSuggestions } from '@/features/exercise/TrainingSuggestions';
import { rowName } from './fixtures/pin-mark';
import { headItem, headItems } from './headMenu';

/*
 * Own sports can be changed and deleted as own foods can (`/custom-sports`, the dialog, the page of the sport).
 * What is logged stays as it was logged; what offers the sport again shows it as it is now; a deleted sport is
 * left out by name, never silently, and "Rückgängig" brings everything back.
 */

const toasts = vi.hoisted(() => ({
  plain: [] as string[],
  success: [] as string[],
  error: [] as string[],
  undo: [] as [string, () => void][],
}));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign((m: string) => void toasts.plain.push(m), {
    success: (m: string) => void toasts.success.push(m),
    error: (m: string) => void toasts.error.push(m),
    undo: (m: string, fn: () => void) => void toasts.undo.push([m, fn]),
    dismiss: () => {},
  });
  return { ...real, notify, notifyCopied: () => 0 };
});
// After a delete the page says "not found" until the router has left it (the router is a mock here).
const syncState = { phase: 'idle', online: true };
const sync = { subscribe: () => () => {}, getState: () => syncState, syncNow: () => {} };
vi.mock('@/app/session', () => ({ useDb: () => db, useSession: () => ({ sync }) }));
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
  go: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  Navigate: () => null,
  useNavigate: () => route.navigate,
  useParams: () => route.params,
  useSearch: () => route.search,
  useBlocker: () => ({ status: 'idle' }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: '/x', search: {}, state: {} } }),
  useRouter: () => ({
    history: { length: 3, back: vi.fn(), go: route.go, location: { state: { __TSR_index: 2 } } },
  }),
}));
vi.mock('@/lib/logFlow', async (orig) => ({
  ...(await orig<typeof import('@/lib/logFlow')>()),
  useReturnToDiary: () => async () => {},
}));

const DAY: ISODate = '2026-12-20';
let db: UserDb;
beforeEach(() => {
  db = new UserDb(`sports-${uuidv7()}`);
  toasts.plain.length = 0;
  toasts.success.length = 0;
  toasts.error.length = 0;
  toasts.undo.length = 0;
  route.params = {};
  route.search = {};
  route.go.mockClear();
  route.navigate.mockClear();
});
afterEach(cleanup);

async function sport(name: string, met = 6) {
  const id = uuidv7();
  await saveRecord(db, 'exerciseTypes', { id, name, met });
  return id;
}
const typeOf = (id: string) => db.exerciseTypes.get(id);
const own = (id: string, name: string, met = 6, minutes = 30) => ({
  typeKey: id,
  name,
  minutes,
  intensity: 'moderate' as const,
  met,
  weightKg: 75,
  kcal: trainingKcal(met, 75, minutes),
  note: null,
});
const running = { ...own('running', 'Laufen / Joggen', metFor({ met: { moderate: 9.8 } })) };
const activity = (typeKey: string, typeName: string, minutes = 30) => ({
  typeKey,
  typeName,
  minutes,
  intensity: 'moderate' as const,
  note: null,
});
const rows = (name = 'Eigene Sportarten') =>
  within(screen.getByRole('list', { name }))
    .queryAllByRole('listitem')
    .map((li) => rowName(li));
const openRow = async (name: string) => {
  render(<CustomSportsPage />);
  fireEvent.click((await screen.findByText(name)).closest('button')!);
  return within(await screen.findByRole('dialog'));
};
const type = (label: string, value: string) =>
  fireEvent.change(within(screen.getByRole('dialog')).getByLabelText(label), { target: { value } });
const save = () =>
  within(screen.getByRole('dialog')).getByRole<HTMLButtonElement>('button', { name: 'Speichern' });
const undo = () => act(async () => toasts.undo.at(-1)![1]());

describe('the list /custom-sports', () => {
  it('shows the pinned first, then by name in German order, with the MET value', async () => {
    await sport('Zirkeltraining');
    await sport('Äquilibristik', 3.5);
    await sport('boxen');
    await setPinned(db, { kind: 'sport', ref: await sport('Surfen'), name: 'Surfen' }, true);
    render(<CustomSportsPage />);
    await waitFor(() => expect(rows()).toEqual(['Surfen', 'Äquilibristik', 'boxen', 'Zirkeltraining']));
    expect(screen.getByText('Äquilibristik').closest('li')!.textContent).toContain('3,5 MET');
    expect(screen.getByRole('button', { name: '„boxen“ kopieren' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '„boxen“ anpinnen' })).toBeTruthy();
  });

  it('is empty at first; the footer adds one', async () => {
    render(<CustomSportsPage />);
    await screen.findByText('Noch keine eigenen Sportarten');
    fireEvent.click(screen.getByRole('button', { name: 'Neue Sportart' }));
    await screen.findByRole('dialog');
    expect(screen.queryByRole('button', { name: /löschen$/ })).toBeNull();
    expect(save().disabled).toBe(true);
    type('Name', 'Paddeln');
    fireEvent.click(save());
    await waitFor(() => expect(rows()).toEqual(['Paddeln']));
    expect(toasts.success).toEqual(['„Paddeln“ gespeichert']);
    expect(screen.queryByText('Noch keine eigenen Sportarten')).toBeNull();
  });
});

describe('"Einfügen" in the head of /custom-sports', () => {
  const at = { minutes: 30, intensity: 'vigorous' as const };
  const LABEL = 'Aktionen für Eigene Sportarten';
  const noPaste = async () => {
    render(<CustomSportsPage />);
    await screen.findByText('boxen');
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByRole('button', { name: LABEL })).toBeNull();
    cleanup();
  };
  beforeEach(() => sport('boxen'));

  it('opens the dialog of a new sport with the copied one, stored only by "Speichern"', async () => {
    const id = await sport('Paddeln', 6.5);
    render(<CustomSportsPage />);
    fireEvent.click(await screen.findByRole('button', { name: '„Paddeln“ kopieren' }));
    await screen.findByRole('button', { name: LABEL });
    expect((await headItems()).map((i) => i.text)).toEqual(['„Paddeln“ als neue Sportart einfügen']);
    fireEvent.click(await headItem('„Paddeln“ als neue Sportart einfügen'));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByLabelText<HTMLInputElement>('Name').value).toBe('Paddeln');
    expect(dialog.getByLabelText<HTMLInputElement>('MET-Wert').value).toBe('6,5');
    expect(save().disabled).toBe(false);
    expect(await db.exerciseTypes.count()).toBe(2);
    type('Name', 'Paddeln schnell');
    fireEvent.click(save());
    await waitFor(() => expect(rows()).toEqual(['boxen', 'Paddeln', 'Paddeln schnell']));
    expect(await typeOf(id)).toMatchObject({ name: 'Paddeln', met: 6.5 });
    // "Neue Sportart" afterwards starts empty.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Neue Sportart' }));
    await screen.findByRole('dialog');
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('MET-Wert').value).toBe('6');
  });

  it('takes an own sport as it is now, a built-in one with the MET value of the copied intensity', async () => {
    const id = await sport('Paddeln');
    const own = await copySportToClipboard(
      db,
      { ...at, typeKey: id, name: 'Paddeln', type: { met: { moderate: 6 } } },
      75,
    );
    await patchRecord(db, 'exerciseTypes', id, { name: 'SUP', met: 7 });
    expect(await sportPaste(db, own)).toEqual({ name: 'SUP', met: 7 });
    const type = { met: { moderate: 9.8, vigorous: 11.5 } };
    const builtIn = await copySportToClipboard(
      db,
      { ...at, typeKey: 'running', name: 'Laufen / Joggen', type },
      75,
    );
    expect(await sportPaste(db, builtIn)).toEqual({ name: 'Laufen / Joggen', met: 11.5 });
  });

  it('is absent without a copy, for a deleted sport and for a saved training of one activity', async () => {
    await noPaste();
    const id = await sport('Paddeln');
    const activity1 = { ...at, typeKey: id, name: 'Paddeln', type: { met: { moderate: 6 } } };
    await copySportToClipboard(db, activity1, 75);
    await deleteRecord(db, 'exerciseTypes', id);
    await noPaste();
    const templateId = await saveTraining(db, { name: 'Lauf', items: [activity('running', 'Laufen')] });
    const saved = (await db.exerciseTemplates.get(templateId))!;
    await copySavedTrainingToClipboard(db, saved, () => ({ met: { moderate: 9.8 } }), 75);
    await noPaste();
  });
});

describe('the dialog of a sport', () => {
  it('starts with its values, waits for a change and refuses a MET value out of range at the field', async () => {
    await sport('Paddeln', 6.5);
    const dialog = await openRow('Paddeln');
    expect(dialog.getByLabelText<HTMLInputElement>('Name').value).toBe('Paddeln');
    expect(dialog.getByLabelText<HTMLInputElement>('MET-Wert').value).toBe('6,5');
    expect(save().disabled).toBe(true);
    type('MET-Wert', '26');
    expect(dialog.getByText('Zwischen 1 und 25')).toBeTruthy();
    expect(save().disabled).toBe(true);
    type('MET-Wert', '7');
    expect(dialog.queryByText('Zwischen 1 und 25')).toBeNull();
    expect(save().disabled).toBe(false);
    type('Name', '  ');
    expect(save().disabled).toBe(true);
  });

  it('changes the stored record, keeping what it does not know', async () => {
    const id = await sport('Paddeln');
    await db.exerciseTypes.update(id, { future: 1 } as never);
    await openRow('Paddeln');
    type('Name', 'SUP');
    fireEvent.click(save());
    await waitFor(async () => expect(await typeOf(id)).toMatchObject({ name: 'SUP', met: 6, future: 1 }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toasts.undo.map(([message]) => message)).toEqual(['„SUP“ geändert']);
    expect(await db.outbox.get(`exerciseTypes:${id}`)).toBeTruthy();
  });

  it('writes only what was changed here: a MET value of another device stays', async () => {
    const id = await sport('Paddeln');
    await openRow('Paddeln');
    type('Name', 'SUP');
    await act(() => patchRecord(db, 'exerciseTypes', id, { met: 9 }));
    fireEvent.click(save());
    await waitFor(async () => expect(await typeOf(id)).toMatchObject({ name: 'SUP', met: 9 }));
  });

  it('never revives a sport deleted on another device', async () => {
    const id = await sport('Paddeln');
    await openRow('Paddeln');
    type('Name', 'SUP');
    await act(() => deleteRecord(db, 'exerciseTypes', id));
    fireEvent.click(save());
    await waitFor(() => expect(toasts.error).toEqual(['Die Sportart gibt es nicht mehr']));
    expect(await typeOf(id)).toMatchObject({ name: 'Paddeln', deleted: true });
    expect(toasts.success).toEqual([]);
  });

  it('deletes with "Rückgängig", which also brings back the pin', async () => {
    const id = await sport('Paddeln');
    await setPinned(db, { kind: 'sport', ref: id, name: 'Paddeln' }, true);
    const dialog = await openRow('Paddeln');
    fireEvent.click(dialog.getByRole('button', { name: '„Paddeln“ löschen' }));
    await screen.findByText('Noch keine eigenen Sportarten');
    expect(toasts.undo.map((t) => t[0])).toEqual(['„Paddeln“ gelöscht']);
    await undo();
    await waitFor(() => expect(rows()).toEqual(['Paddeln']));
    expect(screen.getByRole('button', { name: '„Paddeln“ nicht mehr anpinnen' })).toBeTruthy();
  });

  it('deleted for good while the toast is there: "Rückgängig" says so and brings no empty sport back', async () => {
    await sport('Paddeln');
    const dialog = await openRow('Paddeln');
    fireEvent.click(dialog.getByRole('button', { name: '„Paddeln“ löschen' }));
    await screen.findByText('Noch keine eigenen Sportarten');
    await purgeTrash(db);
    await undo();
    await waitFor(() => expect(toasts.plain).toEqual(['„Paddeln“ ist endgültig gelöscht']));
    expect(await db.exerciseTypes.filter((t) => !t.deleted).count()).toBe(0);
  });
});

describe('the page of an own sport', () => {
  const open = async (typeKey: string) => {
    route.params = { typeKey };
    route.search = { date: DAY };
    render(<SportPage />);
    await screen.findByRole('button', { name: 'Eintragen' });
  };

  it('has "Bearbeiten", the pin and the red "Sportart löschen"; a built-in sport only the pin', async () => {
    await open(await sport('Paddeln'));
    expect((await headItems()).map((i) => i.text ?? i.kind)).toEqual([
      'Bearbeiten',
      'Als Training speichern',
      'Anpinnen',
      'separator',
      'Sportart löschen',
    ]);
    cleanup();
    await open('running');
    expect((await headItems()).map((i) => i.text)).toEqual(['Als Training speichern', 'Anpinnen']);
  });

  it('"Bearbeiten" changes the sport under the form, which keeps what was typed', async () => {
    const id = await sport('Paddeln');
    await open(id);
    fireEvent.change(screen.getByLabelText('Dauer'), { target: { value: '60' } });
    fireEvent.click(await headItem('Bearbeiten'));
    await screen.findByRole('dialog');
    type('Name', 'SUP');
    type('MET-Wert', '8');
    fireEvent.click(save());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: 'Eintragen' }));
    await waitFor(async () => expect(await db.exerciseEntries.count()).toBe(1));
    expect((await db.exerciseEntries.toArray())[0]).toMatchObject({
      name: 'SUP',
      met: 8,
      minutes: 60,
      kcal: trainingKcal(8, 75, 60),
    });
  });

  it.each(['the menu', 'the dialog'])('deleting in %s goes back, with "Rückgängig"', async (where) => {
    const id = await sport('Paddeln');
    await open(id);
    if (where === 'the menu') fireEvent.click(await headItem('Sportart löschen'));
    else {
      fireEvent.click(await headItem('Bearbeiten'));
      fireEvent.click(await screen.findByRole('button', { name: '„Paddeln“ löschen' }));
    }
    await waitFor(() => expect(route.go).toHaveBeenCalledWith(-1));
    expect(await typeOf(id)).toMatchObject({ deleted: true });
    await undo();
    await waitFor(async () => expect(await typeOf(id)).toMatchObject({ deleted: false }));
  });
});

describe('what is logged stays logged', () => {
  const change = {
    'a new name and MET value': (id: string) =>
      patchRecord(db, 'exerciseTypes', id, { name: 'SUP', met: 12 }),
    'a deletion': (id: string) => deleteRecord(db, 'exerciseTypes', id),
  };
  const apply = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(() => expect(toasts.undo.at(-1)?.[0]).toMatch(/^„.+“ geändert$/));
  };

  for (const [what, run] of Object.entries(change)) {
    it(`an entry after ${what}: opened it is the same; a new duration keeps its MET value`, async () => {
      const id = await sport('Paddeln');
      const [entryId] = (await logTrainings(db, DAY, [own(id, 'Paddeln')])) as [string];
      const before = (await db.exerciseEntries.get(entryId))!;
      await run(id);
      expect(await db.exerciseEntries.get(entryId)).toEqual(before);
      route.params = { entryId };
      render(<SportPage />);
      await screen.findByRole('heading', { name: 'Paddeln' });
      expect((await headItems()).map((i) => i.text)).not.toContain('Bearbeiten');
      // Nothing to take over on opening: the page shows the stored training.
      const footer = screen.getByRole<HTMLButtonElement>('button', { name: 'Änderungen übernehmen' });
      expect(footer.disabled).toBe(true);
      fireEvent.change(screen.getByLabelText('Dauer'), { target: { value: '60' } });
      await apply();
      expect(await db.exerciseEntries.get(entryId)).toMatchObject({
        name: 'Paddeln',
        minutes: 60,
        met: 6,
        kcal: trainingKcal(6, 75, 60),
      });
    });

    it(`a package after ${what}: its page shows one name, saving keeps name and MET value`, async () => {
      const id = await sport('Paddeln');
      const templateId = await saveTraining(db, { name: 'Seetag', items: [activity(id, 'Paddeln')] });
      const [entryId] = (await logTrainings(db, DAY, [
        { ...own(id, 'Paddeln'), templateId, group: templateId },
      ])) as [string];
      const entry = (await db.exerciseEntries.get(entryId))!;
      await run(id);
      route.params = { groupId: entry.groupId! };
      route.search = { date: DAY };
      render(<DiaryTrainingPage />);
      await screen.findByText('Paddeln');
      expect(screen.queryByText('SUP')).toBeNull();
      cleanup();
      const draft = draftFromTrainingEntries([entry]);
      expect(
        await saveTrainingGroupDraft(db, { ...draft, items: [{ ...draft.items[0]!, minutes: 60 }] }),
      ).toBeTruthy();
      expect(await db.exerciseEntries.get(entryId)).toMatchObject({
        name: 'Paddeln',
        met: 6,
        kcal: trainingKcal(6, 75, 60),
      });
    });
  }
});

describe('a renamed sport', () => {
  let id: string;
  let templateId: string;
  beforeEach(async () => {
    id = await sport('Paddeln');
    templateId = await saveTraining(db, {
      name: 'Seetag',
      items: [activity('running', 'Laufen / Joggen'), activity(id, 'Paddeln')],
    });
    await logTrainings(db, '2026-12-18', [own(id, 'Paddeln')]);
    await patchRecord(db, 'exerciseTypes', id, { name: 'SUP', met: 10 });
  });

  it('has its new name in every saved training and suggestion, the stored training stays', async () => {
    const stored = (await db.exerciseTemplates.get(templateId))!;
    expect((await currentTrainings(db, [stored]))[0]!.extraItems![0]!.typeName).toBe('SUP');
    expect(stored.extraItems![0]!.typeName).toBe('Paddeln');
    const { suggestions } = await trainingHistory(db, DAY);
    expect(suggestions.map((s) => [s.title, s.items[0]!.name])).toEqual([['SUP', 'SUP']]);
    await deleteRecord(db, 'exerciseTemplates', templateId);
    expect((await trashedTrainings(db))[0]!.extraItems![0]!.typeName).toBe('SUP');
  });

  it('keeps an own sport as the first activity and one without a record as they are', async () => {
    const first = { ...(await db.exerciseTemplates.get(templateId))!, typeKey: id, extraItems: null };
    const gone = { ...first, typeKey: 'gone', typeName: 'Klettern' } as ExerciseTemplate;
    const [a, b] = await currentTrainings(db, [first, gone]);
    expect(a!.typeName).toBe('SUP');
    expect(b).toBe(gone);
  });

  it('is found by its new name only, on one page under one name', async () => {
    route.search = { date: DAY, tab: 'mine' };
    render(<TrainingSearchPage />);
    await screen.findByText('SUP');
    await waitFor(() => expect(document.body.textContent).toContain('Laufen · SUP'));
    expect(document.body.textContent).not.toContain('Paddeln');
    cleanup();
    render(<TrainingsPage />);
    await waitFor(() => expect(document.body.textContent).toContain('Laufen · SUP'));
  });
});

describe('a deleted sport', () => {
  let id: string;
  let templateId: string;
  beforeEach(async () => {
    id = await sport('Paddeln');
    templateId = await saveTraining(db, {
      name: 'Seetag',
      items: [activity('running', 'Laufen / Joggen'), activity(id, 'Paddeln')],
    });
    await setPinned(db, { kind: 'sport', ref: id, name: 'Paddeln' }, true);
  });
  const template = async () => (await db.exerciseTemplates.get(templateId))!;

  it('leaves "Häufig", "Kürzlich" and "Zuletzt", takes no place there and comes back', async () => {
    await logTrainings(db, '2026-12-18', [own(id, 'Paddeln')]);
    await logTrainings(db, '2026-12-17', [running]);
    await deleteRecord(db, 'exerciseTypes', id);
    // The pinned sport would be the first and only one of a list cut to one.
    const titles = async () => (await trainingHistory(db, DAY, { limit: 1 })).suggestions.map((s) => s.title);
    expect(await titles()).toEqual(['Laufen / Joggen']);
    route.search = { date: DAY, tab: 'recent' };
    render(<TrainingSearchPage />);
    await screen.findByText('Laufen / Joggen');
    expect(screen.queryByText('Paddeln')).toBeNull();
    await act(() => restoreRecord(db, 'exerciseTypes', id));
    await screen.findByText('Paddeln');
    expect(await titles()).toEqual(['Paddeln']);
    expect(screen.getByRole('button', { name: '„Paddeln“ nicht mehr anpinnen' })).toBeTruthy();
  });

  it('is named when a saved training is logged without it', async () => {
    await deleteRecord(db, 'exerciseTypes', id);
    render(<TrainingLogEditor template={await template()} date={DAY} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Eintragen' }));
    expect(toasts.error).toEqual(['Paddeln gibt es nicht mehr']);
    await waitFor(async () => expect(await db.exerciseEntries.count()).toBe(1));
  });

  it('is named by the tile of "Zuletzt" and by the copy of the saved training', async () => {
    await patchRecord(db, 'exerciseTemplates', templateId, { pinned: true });
    await deleteRecord(db, 'exerciseTypes', id);
    render(<TrainingSuggestions date={DAY} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Seetag/ }));
    await waitFor(() => expect(toasts.error).toEqual(['Paddeln gibt es nicht mehr']));
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    cleanup();
    toasts.error.length = 0;
    render(<TrainingsPage />);
    // The row still says what the training holds.
    await waitFor(() => expect(document.body.textContent).toContain('Laufen · Paddeln'));
    fireEvent.click(await screen.findByRole('button', { name: '„Seetag“ kopieren' }));
    await waitFor(() => expect(toasts.error).toEqual(['Paddeln gibt es nicht mehr']));
    const clip = (await db.kv.get(CLIPBOARD_KEY))!.value as TrainingClipboard;
    expect(clip.parts.map((p) => p.name)).toEqual(['Laufen / Joggen']);
  });

  it('stays in the editor of the saved training with its name, the intensity locked', async () => {
    await deleteRecord(db, 'exerciseTypes', id);
    route.params = { templateId };
    render(<TrainingEditorPage />);
    fireEvent.click((await screen.findByText('Paddeln')).closest('button')!);
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('radio', { name: 'Intensiv' }).disabled).toBe(true),
    );
    expect(screen.queryByRole('button', { name: '„Paddeln“ kopieren' })).toBeNull();
  });

  it('is named by the assistant', async () => {
    await deleteRecord(db, 'exerciseTypes', id);
    const done = await applyOps(
      db,
      [
        {
          kind: 'logTraining',
          date: DAY,
          items: [{ templateId, typeKey: null, minutes: null, intensity: null }],
        },
      ],
      { today: DAY, now: Date.now(), mealNames: [] } as never,
    );
    expect(done.applied[0]!.text).toBe('Training: Seetag (Paddeln gibt es nicht mehr)');
    expect(await db.exerciseEntries.count()).toBe(1);
  });
});
