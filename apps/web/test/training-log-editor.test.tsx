import { dayId, metFor, trainingKcal, uuidv7, type ExerciseTemplate } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { readTrainingDraft } from '@/db/trainingDraft';
import { addActivityToTrainingLog } from '@/db/trainingLogDraft';
import { patchRecord, saveRecord } from '@/db/write';
import { entryTypeOption } from '@/features/exercise/training';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { openTarget, parseInto } from '@/lib/into';
import { writeLogVisit } from '@/lib/logVisit';
import { headItem } from './headMenu';
import { renameTo, shownName } from './rename';

/**
 * "Eintragen" of a saved training, the training editor in its second mode (`TrainingLogEditor`), the twin of
 * `meal-log-editor.test.tsx`. The records written are held in `training-log-draft.test.ts`, what both share in
 * `log-views-twin.test.tsx`.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
type Next = { pathname: string; search: Record<string, unknown> };
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
  /** The key of the history entry the page stands on. */
  entry: 'a',
  blocker: { status: 'idle' as 'idle' | 'blocked', reset: vi.fn(), proceed: vi.fn() },
  shouldBlock: null as null | ((to: { next: Next }) => boolean),
  navigate: vi.fn(),
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => route.navigate,
  useParams: () => route.params,
  useSearch: () => route.search,
  useRouter: () => ({
    history: { length: 1, back: vi.fn(), go: vi.fn(), location: { state: {} } },
    // The way back to the diary never ends here: the page stays as it is while it runs.
    navigate: () => new Promise(() => {}),
  }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({
      location: {
        pathname: `/trainings/${route.params.templateId}`,
        search: route.search,
        state: { __TSR_key: route.entry },
      },
    }),
  useBlocker: ({ shouldBlockFn }: { shouldBlockFn: typeof route.shouldBlock }) => {
    route.shouldBlock = shouldBlockFn;
    return route.blocker;
  },
}));
vi.mock('@/components/NotFoundPage', () => ({ NotFoundPage: () => <p>nicht gefunden</p> }));

const DAY = '2026-12-20';
const HOME: Next = { pathname: '/', search: {} };
const activity = (typeKey: string, typeName: string, minutes = 30) => ({
  typeKey,
  typeName,
  minutes,
  intensity: 'moderate' as const,
  note: null,
});
const swim = activity('swimming', 'Schwimmen', 20);
const kcalOf = (typeKey: string, kg: number, minutes: number) =>
  trainingKcal(metFor(entryTypeOption({ typeKey, name: '', met: 0 }), 'moderate'), kg, minutes);

let sessionDb: UserDb;
let id: string;
let stored: ExerciseTemplate;
beforeEach(async () => {
  sessionDb = new UserDb(`training-log-editor-${uuidv7()}`);
  sessionStorage.clear();
  vi.clearAllMocks();
  route.blocker.status = 'idle';
  route.shouldBlock = null;
  route.entry = 'a';
  id = await saveTraining(sessionDb, {
    name: 'Beintag',
    items: [activity('strength', 'Krafttraining'), activity('running', 'Laufen / Joggen')],
  });
  stored = (await sessionDb.exerciseTemplates.get(id))!;
  route.params = { templateId: id };
  route.search = { date: DAY };
});
afterEach(() => cleanup());

const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));
async function open() {
  const view = render(<TrainingEditorPage />);
  await screen.findByRole('button', { name: 'Eintragen' });
  await settle();
  return view;
}
const footer = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Eintragen' });
const removeActivity = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: `${name} entfernen` }));
  await settle();
};
const activities = () =>
  [...screen.getByRole('main').querySelectorAll('button[aria-label$=" entfernen"]')].map((b) =>
    b.getAttribute('aria-label')!.replace(/ entfernen$/, ''),
  );
const minutes = async (value: string) => {
  fireEvent.change(screen.getByLabelText('Dauer'), { target: { value } });
  await settle();
};
const asks = (next: Next) => route.shouldBlock!({ next });
const draftKeys = async () =>
  (await sessionDb.kv.toCollection().primaryKeys()).filter((k) => /Draft/.test(k));
const entries = async () =>
  (await sessionDb.exerciseEntries.toArray()).sort((a, b) => a.loggedAt - b.loggedAt);
/** The target of "Aktivität hinzufügen", as the page hands it to the search. */
const targetOf = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Aktivität hinzufügen' }));
  const to = route.navigate.mock.calls.at(-1)![0] as { to: string; search: Record<string, unknown> };
  expect(to.to).toBe('/exercise');
  expect(to.search.date).toBe(DAY);
  const into = to.search.into as string;
  const target = parseInto(into)!;
  if (target.kind !== 'trainingLog') throw new Error('not the entry');
  return { into, target };
};

describe('"Eintragen": the training editor for one entry', () => {
  it('leaving asks after a change, not after a look; the untouched page leaves no draft', async () => {
    const view = await open();
    expect(asks(HOME)).toBe(false);
    await settle();
    expect(await draftKeys()).toEqual([]);
    view.unmount();

    route.entry = 'b';
    await open();
    await minutes('45');
    expect(asks(HOME)).toBe(true);
    // The editor of the saved training is another page: "Bearbeiten" leaves the entry.
    expect(asks({ pathname: `/trainings/${id}`, search: { from: 'log' } })).toBe(true);
    const { into } = targetOf();
    expect(asks({ pathname: '/exercise', search: { into } })).toBe(false);
    expect(asks({ pathname: '/sport/running', search: { into } })).toBe(false);
    expect(asks({ pathname: '/exercise', search: { into: `training:${id}` } })).toBe(true);
    expect(asks({ pathname: '/exercise', search: {} })).toBe(true);
    // The same page for another training is another page: these changes would be gone without a word.
    expect(asks({ pathname: `/trainings/${uuidv7()}`, search: { date: DAY } })).toBe(true);
  });

  it('logs once, also when the training changed elsewhere and the form starts anew behind the tap', async () => {
    await open();
    await minutes('45');
    await act(async () => void (await patchRecord(sessionDb, 'exerciseTemplates', id, { name: 'Neu' })));
    await screen.findByRole('button', { name: 'Neu laden' });
    fireEvent.click(footer());
    await waitFor(async () => expect(await entries()).toHaveLength(2));
    await settle();
    // The page still shows until the diary is there: a second tap must not log the training again.
    fireEvent.click(footer());
    await settle();
    expect(await entries()).toHaveLength(2);
    expect((await entries()).map((e) => e.minutes)).toEqual([45, 30]);
  });

  it('a page open for more than a day keeps the changes of its own visit on the way back', async () => {
    const visit = uuidv7(Date.now() - 25 * 60 * 60 * 1000);
    writeLogVisit(visit, route.entry);
    await addActivityToTrainingLog(sessionDb, id, visit, swim);
    await open();
    expect(activities()).toEqual(['Krafttraining', 'Laufen / Joggen', 'Schwimmen']);
    expect(await draftKeys()).toHaveLength(1);
  });

  it('logged unchanged from the page, a duration finer than the field shows stays as the training has it', async () => {
    const saved = [
      { ...activity('strength', 'Krafttraining', 100 / 3), note: 'Kniebeugen' },
      activity('running', 'Laufen / Joggen', 22.75),
    ];
    id = await saveTraining(sessionDb, { name: 'Genau', items: saved });
    route.params = { templateId: id };
    await open();
    expect(asks(HOME)).toBe(false);
    fireEvent.click(footer());
    await waitFor(async () => expect(await entries()).toHaveLength(2));
    const kg = (await entries())[0]!.weightKg!;
    expect(await entries()).toMatchObject(
      saved.map((i) => ({
        typeKey: i.typeKey,
        minutes: i.minutes,
        intensity: i.intensity,
        note: i.note,
        kcal: kcalOf(i.typeKey, kg, i.minutes),
        groupName: null,
      })),
    );
  });

  it('opened again it starts from the training; the same history entry (a reload) keeps the changes', async () => {
    const first = await open();
    await removeActivity('Laufen / Joggen');
    first.unmount();
    const reloaded = await open();
    expect(activities()).toEqual(['Krafttraining']);
    reloaded.unmount();
    route.entry = 'b';
    await open();
    expect(activities()).toEqual(['Krafttraining', 'Laufen / Joggen']);
    expect(asks(HOME)).toBe(false);
  });

  it('an activity from the search lands in the entry, open, never in the training or its editor', async () => {
    const view = await open();
    const { target } = targetOf();
    view.unmount();
    await addActivityToTrainingLog(sessionDb, target.templateId, target.visit, swim);
    // The search was opened by its address: it opens the page under a new history entry.
    const navigate = vi.fn();
    openTarget(navigate as never, target, DAY, 0);
    expect(navigate).toHaveBeenCalledWith(
      expect.objectContaining({ to: '/trainings/$templateId', search: { date: DAY } }),
    );
    route.entry = 'c';
    await open();
    expect(activities()).toEqual(['Krafttraining', 'Laufen / Joggen', 'Schwimmen']);
    expect(screen.getByRole('button', { name: /^Schwimmen/, expanded: true })).toBeTruthy();
    fireEvent.click(footer());
    await waitFor(async () => expect(await entries()).toHaveLength(3));
    expect((await entries()).map((e) => [e.typeKey, e.minutes])).toEqual([
      ['strength', 30],
      ['running', 30],
      ['swimming', 20],
    ]);
    expect(await sessionDb.exerciseTemplates.toArray()).toEqual([stored]);
    expect(await readTrainingDraft(sessionDb, id)).toBeNull();
    await settle();
    expect(await draftKeys()).toEqual([]);
  });

  it('name, note, intensity and typed kcal go into the entry with the weight of its day', async () => {
    await saveRecord(sessionDb, 'weightEntries', {
      id: dayId.weight(DAY),
      date: DAY,
      kg: 90,
      deleted: false,
    });
    await open();
    await renameTo('Beintag kurz');
    await minutes('45');
    fireEvent.click(screen.getByRole('button', { name: /^Laufen/, expanded: false }));
    fireEvent.click(screen.getByRole('radio', { name: 'Intensiv' }));
    fireEvent.change(screen.getByLabelText('Notiz (optional)'), { target: { value: 'im Regen' } });
    const kcal = screen.getByLabelText('Verbrauch');
    fireEvent.change(kcal, { target: { value: '612' } });
    fireEvent.blur(kcal);
    await settle();
    const sum = kcalOf('strength', 90, 45) + 612;
    expect(screen.getByText('Verbrauch gesamt').closest('section')!.textContent).toContain(
      new Intl.NumberFormat('de-DE').format(sum),
    );
    fireEvent.click(footer());
    await waitFor(async () => expect(await entries()).toHaveLength(2));
    const [strength, running] = await entries();
    expect(strength).toMatchObject({
      groupName: 'Beintag kurz',
      templateId: id,
      minutes: 45,
      weightKg: 90,
      kcal: kcalOf('strength', 90, 45),
    });
    expect(running).toMatchObject({ intensity: 'vigorous', note: 'im Regen', kcal: 612 });
    expect(await sessionDb.exerciseTemplates.toArray()).toEqual([stored]);
  });

  it('refused kcal, an empty duration or no activity: "Eintragen" waits', async () => {
    await open();
    const kcal = screen.getByLabelText('Verbrauch');
    fireEvent.change(kcal, { target: { value: '30000' } });
    fireEvent.blur(kcal);
    await waitFor(() => expect(footer().disabled).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: /^Berechneten Wert verwenden/ }));
    await waitFor(() => expect(footer().disabled).toBe(false));
    await minutes('');
    expect(footer().disabled).toBe(true);
    await minutes('30');
    expect(footer().disabled).toBe(false);
    await removeActivity('Krafttraining');
    await removeActivity('Laufen / Joggen');
    expect(footer().disabled).toBe(true);
  });

  it('the leave dialog logs or drops the changes', async () => {
    const view = await open();
    await removeActivity('Laufen / Joggen');
    route.blocker.status = 'blocked';
    view.rerender(<TrainingEditorPage />);
    let dialog = await screen.findByRole('dialog', { name: 'Änderungen verwerfen?' });
    expect(dialog.textContent).toContain('Du hast Beintag für diesen Eintrag geändert.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Verwerfen' }));
    await waitFor(() => expect(route.blocker.proceed).toHaveBeenCalledTimes(1));
    expect(await entries()).toEqual([]);
    expect(await draftKeys()).toEqual([]);
    view.unmount();

    route.blocker.status = 'idle';
    route.entry = 'b';
    const again = await open();
    await removeActivity('Laufen / Joggen');
    route.blocker.status = 'blocked';
    again.rerender(<TrainingEditorPage />);
    dialog = await screen.findByRole('dialog', { name: 'Änderungen verwerfen?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Eintragen' }));
    await waitFor(() => expect(route.blocker.proceed).toHaveBeenCalledTimes(2));
    expect((await entries()).map((e) => e.typeKey)).toEqual(['strength']);
    expect(await sessionDb.exerciseTemplates.toArray()).toEqual([stored]);
  });

  it('"Wiederherstellen" brings the missing activity back beside an added one, the open one stays open', async () => {
    const view = await open();
    await removeActivity('Krafttraining');
    const { target } = targetOf();
    view.unmount();
    await addActivityToTrainingLog(sessionDb, id, target.visit, swim);
    await open();
    expect(activities()).toEqual(['Laufen / Joggen', 'Schwimmen']);
    fireEvent.click(await headItem('Wiederherstellen'));
    await waitFor(() => expect(activities()).toEqual(['Krafttraining', 'Laufen / Joggen', 'Schwimmen']));
    expect(screen.getByRole('button', { name: /^Schwimmen/, expanded: true })).toBeTruthy();
  });

  it('a training changed elsewhere is taken over untouched', async () => {
    await open();
    await act(async () => void (await patchRecord(sessionDb, 'exerciseTemplates', id, { name: 'Neu' })));
    await waitFor(async () => expect(await shownName()).toBe('Neu'));
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
  });

  it('a pin is no change; a training changed elsewhere asks after a change', async () => {
    await open();
    await minutes('45');
    await act(async () => void (await patchRecord(sessionDb, 'exerciseTemplates', id, { name: 'Neu' })));
    await screen.findByRole('button', { name: 'Neu laden' });
    expect(await shownName()).toBe('Beintag');
    fireEvent.click(screen.getByRole('button', { name: 'Meine Änderungen behalten' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull());
    expect((screen.getByLabelText('Dauer') as HTMLInputElement).value).not.toBe('');
    // The pin of the head while the entry holds a change.
    fireEvent.click(await headItem('Anpinnen'));
    await waitFor(async () => expect((await sessionDb.exerciseTemplates.get(id))?.pinned).toBe(true));
    await settle();
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
  });
});
