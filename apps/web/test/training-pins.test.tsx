import { dayId, metFor, pinId, trainingKcal, uuidv7, type ExerciseTemplate, type ISODate } from '@ft/shared';
import { headItem, headItems } from './headMenu';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { getPinMark, rowName } from './fixtures/pin-mark';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIPBOARD_KEY, type TrainingClipboard } from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { logTrainings, saveTraining } from '@/db/entries';
import { setPinned } from '@/db/pins';
import type { TrainingHistory, TrainingSuggestion } from '@/db/trainingSuggestions';
import { saveRecord } from '@/db/write';
import { SportPage } from '@/features/exercise/SportPage';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { TrainingLogEditor } from '@/features/exercise/TrainingLogEditor';
import { TrainingSearchPage, trainingSearchRows } from '@/features/exercise/TrainingSearchPage';
import { TrainingsPage } from '@/features/exercise/TrainingsPage';
import type { TypeOption } from '@/features/exercise/training';

/*
 * Pin plan block 4 (training): the tab rules of the training search (D12) with `comparePinned`, the order
 * snapshot (D5), and the copy and pin of every training list (search, /trainings, the activity rows of the
 * editor and of "Training eintragen") plus the header pins ("Training eintragen", the sport page).
 */

const toasts = vi.hoisted(() => ({
  success: [] as string[],
  plain: [] as string[],
  undo: [] as [string, () => void][],
}));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign((m: string) => void toasts.plain.push(m), {
    success: (m: string) => void toasts.success.push(m),
    error: (m: string) => void toasts.plain.push(`error: ${m}`),
    undo: (m: string, fn: () => void) => void toasts.undo.push([m, fn]),
    dismiss: () => {},
  });
  return { ...real, notify, notifyCopied: (name: string) => notify(`„${name}“ kopiert`) };
});
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, 'aria-label': label }: { children?: ReactNode; 'aria-label'?: string }) => (
    <a href="#" aria-label={label}>
      {children}
    </a>
  ),
  Navigate: () => null,
  useNavigate: () => vi.fn(),
  useParams: () => route.params,
  useSearch: () => route.search,
  useBlocker: () => ({ status: 'idle' }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: '/x', search: {}, state: {} } }),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));

const DAY: ISODate = '2026-12-20';
let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`tpins-${uuidv7()}`);
  toasts.success.length = 0;
  toasts.plain.length = 0;
  toasts.undo.length = 0;
  route.params = {};
  route.search = {};
});
afterEach(() => cleanup());

const clipboard = async () => (await sessionDb.kv.get(CLIPBOARD_KEY))?.value as TrainingClipboard | undefined;
const weigh = (kg: number) =>
  saveRecord(sessionDb, 'weightEntries', { id: dayId.weight(DAY), date: DAY, kg, deleted: false });
const strength = {
  typeKey: 'strength',
  typeName: 'Krafttraining',
  minutes: 30,
  intensity: 'moderate',
  note: null,
} as const;

// ---------------------------------------------------------------- the tab rules, pure

const sport = (key: string, name: string, custom = false): TypeOption => ({
  key,
  name,
  met: { moderate: 5 },
  custom,
});
const OPTIONS = [
  sport('rowing', 'Rudern'),
  sport('running', 'Laufen'),
  sport('swimming', 'Schwimmen'),
  sport('yoga', 'Yoga'),
  sport('own-1', 'Paddeln', true),
  sport('own-2', 'Bouldern', true),
];
const template = (id: string, name: string): ExerciseTemplate =>
  ({
    id,
    name,
    ...strength,
    typeKey: 'running',
    typeName: 'Laufen',
    pinned: null,
    photoId: null,
  }) as ExerciseTemplate;
const TEMPLATES = [template('t1', 'Push Day'), template('t2', 'Armtag')];

const suggestion = (key: string, score: number, count: number, lastDate: ISODate, pinned = false) =>
  ({
    key,
    title: key,
    templateId: null,
    pinned,
    items: [],
    photoId: null,
    count,
    score,
    lastDate,
  }) as TrainingSuggestion;

/** Laufen most used, then Schwimmen; Push Day once, long ago; Rudern and Yoga never logged. */
function history(suggestions: TrainingSuggestion[]): TrainingHistory {
  return {
    suggestions,
    last: new Map(),
    stats: new Map([
      ['running', { count: 5, lastDate: '2026-12-10' }],
      ['swimming', { count: 3, lastDate: '2026-12-19' }],
      ['t:t1', { count: 1, lastDate: '2026-11-25' }],
    ]),
  };
}
const HISTORY = history([
  suggestion('running', 4, 5, '2026-12-10'),
  suggestion('swimming', 3, 3, '2026-12-19'),
  suggestion('t:t1', 0.5, 1, '2026-11-25'),
]);
const names = (rows: { kind: string; training?: { name: string }; type?: { name: string } }[]) =>
  rows.map((r) => (r.kind === 'training' ? r.training!.name : r.type!.name));
const pinsOf = (keys: string[]) => ({ keys: new Set(keys) });

describe('training search tabs (D12)', () => {
  it('"Häufig": every pinned sport and training first by comparePinned, then the suggestions without them', () => {
    const rows = trainingSearchRows(
      OPTIONS,
      TEMPLATES,
      HISTORY,
      80,
      false,
      // Rudern and Armtag were never logged; Schwimmen (3×) and Push Day (1×) were.
      pinsOf(['sport:rowing', 'sport:swimming', 'training:t1', 'training:t2']),
    );
    expect(names(rows.frequent)).toEqual(['Schwimmen', 'Push Day', 'Armtag', 'Rudern', 'Laufen']);
    // "Alle Sportarten" leaves out what stands above.
    expect(names(rows.az.filter((r) => !rows.frequent.some((f) => f.key === r.key)))).toEqual([
      'Bouldern',
      'Paddeln',
      'Yoga',
    ]);
  });

  it('a pin set while the list shows does not move a suggestion: the history ranks by the live pin, the page not', () => {
    // The history already puts the newly pinned Schwimmen first; the snapshot does not know the pin yet.
    const live = history([
      suggestion('swimming', 3, 3, '2026-12-19', true),
      suggestion('running', 4, 5, '2026-12-10'),
    ]);
    const rows = trainingSearchRows(OPTIONS, TEMPLATES, live, 80, false, pinsOf([]));
    expect(names(rows.frequent)).toEqual(['Laufen', 'Schwimmen']);
  });

  it('a pinned saved training never logged joins "Häufig" only as a pin', () => {
    const live = history([suggestion('t:t2', 0, 0, null as unknown as ISODate, true)]);
    expect(names(trainingSearchRows(OPTIONS, TEMPLATES, live, 80, false, pinsOf([])).frequent)).toEqual([]);
  });

  it('"Kürzlich": purely by the last logging, a pinned one keeps its place', () => {
    const rows = trainingSearchRows(OPTIONS, TEMPLATES, HISTORY, 80, false, pinsOf(['training:t1']));
    expect(names(rows.recent)).toEqual(['Schwimmen', 'Laufen', 'Push Day']);
  });

  it('"Eigene": only own pinned things first, then by name; a pinned built-in sport is not added', () => {
    const rows = trainingSearchRows(
      OPTIONS,
      TEMPLATES,
      HISTORY,
      80,
      false,
      pinsOf(['training:t1', 'sport:own-1', 'sport:rowing']),
    );
    expect(names(rows.saved)).toEqual(['Push Day', 'Armtag']);
    expect(names(rows.own)).toEqual(['Paddeln', 'Bouldern']);
  });

  it('typed text: pinned matches first, then by use', () => {
    const rows = trainingSearchRows(OPTIONS, TEMPLATES, HISTORY, 80, false, pinsOf(['sport:rowing']));
    const byUse = [...rows.all].sort((a, b) => b.count - a.count);
    expect(names(rows.pinnedFirst(byUse)).slice(0, 3)).toEqual(['Rudern', 'Laufen', 'Schwimmen']);
  });

  it('adding an activity (sports only): pinned sports first, no saved trainings', () => {
    const rows = trainingSearchRows(
      OPTIONS,
      TEMPLATES,
      HISTORY,
      80,
      true,
      pinsOf(['sport:yoga', 'training:t1']),
    );
    expect(names(rows.frequent)).toEqual(['Yoga', 'Laufen', 'Schwimmen']);
    expect(rows.saved).toEqual([]);
  });
});

// ---------------------------------------------------------------- the pages

/** The row titles of a list, in order. */
const titles = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((li) => rowName(li.querySelector('a')!));

describe('training search: copy, pin, the order settles on the next opening (D5)', () => {
  it('pins a sport from its row: the mark at once, the row stays, first in "Häufig" next time', async () => {
    route.search = { date: DAY };
    const first = render(<TrainingSearchPage />);
    fireEvent.click(await screen.findByRole('button', { name: '„Yoga“ anpinnen' }));
    await waitFor(() => expect(toasts.undo.map((t) => t[0])).toEqual(['„Yoga“ angepinnt']));
    expect((await sessionDb.pins.get(pinId('sport', 'yoga')))?.deleted).toBe(false);
    const all = screen.getByRole('list', { name: 'Alle Sportarten' });
    const yoga = within(all).getByText('Yoga').closest('a')!;
    await waitFor(() => expect(getPinMark(yoga)).toBeTruthy());
    // Still in "Alle Sportarten" while the list shows.
    expect(titles(all)).toContain('Yoga');
    first.unmount();

    render(<TrainingSearchPage />);
    await screen.findByRole('button', { name: '„Yoga“ nicht mehr anpinnen' });
    const lists = screen.getAllByRole('list');
    expect(titles(lists[0]!)).toEqual(['Yoga']);
    // Renders the whole search twice; under the full parallel suite it takes about 6 s.
  }, 15_000);

  it('copies a sport with the row values and the weight of the day', async () => {
    await weigh(90);
    route.search = { date: DAY };
    render(<TrainingSearchPage />);
    fireEvent.click(await screen.findByRole('button', { name: '„Yoga“ kopieren' }));
    await waitFor(() => expect(toasts.plain).toEqual(['„Yoga“ kopiert']));
    const part = (await clipboard())!.parts[0]!;
    expect(part).toMatchObject({ typeKey: 'yoga', minutes: 30, intensity: 'moderate', auto: true });
    expect(part.kcal).toBe(trainingKcal(part.met, 90, 30));
  });

  it('copies and pins a saved training (its field), and shows its mark', async () => {
    const id = await saveTraining(sessionDb, {
      name: 'Zirkel',
      items: [strength, { ...strength, typeKey: 'stretching', typeName: 'Dehnen' }],
    });
    route.search = { date: DAY, tab: 'mine' };
    render(<TrainingSearchPage />);
    fireEvent.click(await screen.findByRole('button', { name: '„Zirkel“ kopieren' }));
    await waitFor(() => expect(toasts.plain).toEqual(['„Zirkel“ kopiert']));
    expect((await clipboard())!.parts.map((p) => [p.typeKey, p.templateId, p.group])).toEqual([
      ['strength', id, id],
      ['stretching', id, id],
    ]);
    fireEvent.click(screen.getByRole('button', { name: '„Zirkel“ anpinnen' }));
    await waitFor(async () => expect((await sessionDb.exerciseTemplates.get(id))?.pinned).toBe(true));
    const row = screen.getByText('Zirkel').closest('a')!;
    await waitFor(() => expect(getPinMark(row)).toBeTruthy());
  });
});

describe('/trainings', () => {
  it('unpins from the row, the order stays until the next visit', async () => {
    await saveTraining(sessionDb, { name: 'Armtag', items: [strength] });
    const z = await saveTraining(sessionDb, { name: 'Zirkel', items: [strength] });
    await setPinned(sessionDb, { kind: 'training', ref: z, name: 'Zirkel' }, true);
    const first = render(<TrainingsPage />);
    const list = await screen.findByRole('list', { name: 'Trainings' });
    await waitFor(() => expect(titles(list)).toEqual(['Zirkel', 'Armtag']));
    fireEvent.click(screen.getByRole('button', { name: '„Zirkel“ nicht mehr anpinnen' }));
    await waitFor(() => expect(toasts.undo.map((t) => t[0])).toEqual(['„Zirkel“ nicht mehr angepinnt']));
    await waitFor(async () => expect((await sessionDb.exerciseTemplates.get(z))?.pinned).toBeNull());
    expect(titles(list)).toEqual(['Zirkel', 'Armtag']);
    first.unmount();
    render(<TrainingsPage />);
    const again = await screen.findByRole('list', { name: 'Trainings' });
    await waitFor(() => expect(titles(again)).toEqual(['Armtag', 'Zirkel']));
  });
});

describe('"Training eintragen": header pin first, activity rows copy and pin', () => {
  it('the header pin pins the saved training; an activity copies its values and pins its sport', async () => {
    await weigh(70);
    const id = await saveTraining(sessionDb, {
      name: 'Zirkel',
      items: [
        { ...strength, minutes: 40 },
        { ...strength, typeKey: 'stretching', typeName: 'Dehnen' },
      ],
    });
    render(<TrainingLogEditor template={(await sessionDb.exerciseTemplates.get(id))!} date={DAY} />);
    await screen.findByRole('button', { name: 'Eintragen' });
    // Plan D1: no save item, the training is saved already ("Bearbeiten" changes it).
    expect((await headItems()).map((i) => i.text)).toEqual(['Bearbeiten', 'Anpinnen']);
    fireEvent.click(await headItem('Anpinnen'));
    await waitFor(async () => expect((await sessionDb.exerciseTemplates.get(id))?.pinned).toBe(true));
    await waitFor(async () => expect((await headItems()).map((i) => i.text)).toContain('Lösen'));

    fireEvent.click(screen.getByRole('button', { name: '„Krafttraining“ kopieren' }));
    await waitFor(() => expect(toasts.plain).toEqual(['„Krafttraining“ kopiert']));
    const part = (await clipboard())!.parts[0]!;
    expect(part).toMatchObject({ typeKey: 'strength', minutes: 40, templateId: null, group: null });
    expect(part.kcal).toBe(trainingKcal(metFor({ met: { moderate: part.met } }, 'moderate'), 70, 40));

    fireEvent.click(screen.getByRole('button', { name: '„Dehnen / Mobility“ anpinnen' }));
    await waitFor(async () =>
      expect((await sessionDb.pins.get(pinId('sport', 'stretching')))?.deleted).toBe(false),
    );
  });
});

describe('training editor: activity rows copy and pin, the head pin pins the training', () => {
  it('copies an activity and pins its sport; the head pin pins the saved training', async () => {
    route.params = { templateId: await saveTraining(sessionDb, { name: 'Zirkel', items: [strength] }) };
    render(<TrainingEditorPage />);
    fireEvent.click(await screen.findByRole('button', { name: '„Krafttraining“ kopieren' }));
    await waitFor(() => expect(toasts.plain).toEqual(['„Krafttraining“ kopiert']));
    expect((await clipboard())!.parts).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '„Krafttraining“ anpinnen' }));
    await waitFor(async () =>
      expect((await sessionDb.pins.get(pinId('sport', 'strength')))?.deleted).toBe(false),
    );
    const row = screen.getByRole('button', { name: /^Krafttraining/, expanded: true });
    await waitFor(() => expect(getPinMark(row)).toBeTruthy());
    // Plan G: the head pin is the saved training's, the editor's row and the list agree.
    fireEvent.click(await headItem('Anpinnen'));
    await waitFor(async () =>
      expect((await sessionDb.exerciseTemplates.get(route.params.templateId!))?.pinned).toBe(true),
    );
    await waitFor(async () => expect((await headItems()).map((i) => i.text)).toContain('Lösen'));
  });
});

describe('sport page: the toast', () => {
  it('a changed entry says "Änderungen übernommen", a new one that it is logged, with "Rückgängig"', async () => {
    const [id] = await logTrainings(sessionDb, DAY, [
      {
        typeKey: 'yoga',
        name: 'Yoga',
        minutes: 30,
        intensity: 'moderate',
        met: 3,
        weightKg: 80,
        kcal: 120,
        note: null,
      },
    ]);
    route.params = { entryId: id! };
    const view = render(<SportPage />);
    const duration = await screen.findByLabelText('Dauer');
    fireEvent.change(duration, { target: { value: '45' } });
    fireEvent.blur(duration);
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(() => expect(toasts.success).toEqual(['Änderungen übernommen']));
    view.unmount();

    route.params = { typeKey: 'yoga' };
    route.search = { date: DAY };
    render(<SportPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Eintragen' }));
    await waitFor(() => expect(toasts.undo.map((t) => t[0])).toEqual(['„Yoga“ eingetragen']));
    expect(toasts.success).toEqual(['Änderungen übernommen']);
  });
});

describe('sport page: the header pin', () => {
  it('/sport pins the sport', async () => {
    route.params = { typeKey: 'yoga' };
    route.search = { date: DAY };
    render(<SportPage />);
    fireEvent.click(await headItem('Anpinnen'));
    await waitFor(async () =>
      expect((await sessionDb.pins.get(pinId('sport', 'yoga')))?.deleted).toBe(false),
    );
    expect(toasts.undo.map((t) => t[0])).toEqual(['„Yoga“ angepinnt']);
  });

  it('a part of a saved training pins its sport, also when it is the only part', async () => {
    const templateId = await saveTraining(sessionDb, { name: 'Zirkel', items: [strength] });
    const row = (typeKey: string, name: string, group?: string) => ({
      typeKey,
      name,
      minutes: 30,
      intensity: 'moderate' as const,
      met: 5,
      weightKg: 80,
      kcal: trainingKcal(5, 80, 30),
      note: null,
      templateId,
      group,
    });
    const [single] = await logTrainings(sessionDb, DAY, [row('strength', 'Krafttraining')]);
    route.params = { entryId: single! };
    const view = render(<SportPage />);
    fireEvent.click(await headItem('Anpinnen'));
    await waitFor(async () =>
      expect((await sessionDb.pins.get(pinId('sport', 'strength')))?.deleted).toBe(false),
    );
    expect((await sessionDb.exerciseTemplates.get(templateId))?.pinned).toBeFalsy();
    view.unmount();

    const [part] = await logTrainings(sessionDb, DAY, [
      row('running', 'Laufen / Joggen', 'p'),
      row('strength', 'Krafttraining', 'p'),
    ]);
    route.params = { entryId: part! };
    render(<SportPage />);
    fireEvent.click(await headItem('Anpinnen'));
    await waitFor(async () =>
      expect((await sessionDb.pins.get(pinId('sport', 'running')))?.deleted).toBe(false),
    );
  });
});
