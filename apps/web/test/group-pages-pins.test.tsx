import { trainingKcal, uuidv7, type FoodEntry } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { logTrainings, saveTraining } from '@/db/entries';
import {
  draftFromEntries,
  groupEntries,
  isGroupDraftStale,
  readGroupDraft,
  saveGroupDraft,
  writeGroupDraft,
} from '@/db/groupDraft';
import { entryPin, groupPin, pinCreating, trainingGroupPin, type PinSource } from '@/db/pins';
import {
  draftFromTrainingEntries,
  isTrainingGroupDraftStale,
  readTrainingGroupDraft,
  trainingGroupEntries,
  writeTrainingGroupDraft,
} from '@/db/trainingGroupDraft';
import { deleteRecord, saveRecord } from '@/db/write';
import { DiaryGroupPage } from '@/features/diary/DiaryGroupPage';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { QuickAddPage } from '@/features/foods/QuickAddPage';

/*
 * Pin plan block 2, the header pins (D11): the meal group page `/diary-group`, the package page
 * `/diary-training` (twins: pin, save, trash in that order) and the quick entry editor; and the known
 * edge of block 1: an open draft of a group follows a pin that attaches its entries.
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
const route = { groupId: '', entryId: '' };
const DAY = '2026-12-20';
const navigated: unknown[] = [];
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
  Navigate: (props: unknown) => {
    navigated.push(props);
    return null;
  },
  useParams: () => ({ groupId: route.groupId }),
  useSearch: () => ({ date: DAY, meal: 0, entryId: route.entryId || undefined }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { location: { state: {} }, go: vi.fn() } }),
  useBlocker: () => ({ status: 'idle', reset: vi.fn(), proceed: vi.fn() }),
}));
const undos = vi.hoisted(() => [] as { message: string; onUndo: () => void }[]);
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: (message: string, onUndo: () => void) => {
      undos.push({ message, onUndo });
      return `undo-${undos.length}`;
    },
    dismiss: () => {},
  });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

let db: UserDb;
beforeEach(() => {
  db = new UserDb(`gpp-${uuidv7()}`);
  undos.length = 0;
  navigated.length = 0;
  route.groupId = '';
  route.entryId = '';
});
afterEach(() => cleanup());

let at = 0;
function food(patch: Partial<FoodEntry> & Pick<FoodEntry, 'name'>): Promise<FoodEntry> {
  return saveRecord(db, 'foodEntries', {
    id: uuidv7(),
    date: DAY,
    meal: 0,
    loggedAt: ++at,
    foodId: `bls:${patch.name}`,
    source: 'bls',
    brand: null,
    grams: 100,
    portionLabel: '100 g',
    portionGrams: 100,
    quantity: 1,
    per100: { ENERCC: 100 },
    nutrients: { ENERCC: 100 },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
    ...patch,
  } as FoodEntry);
}

/** An analysed group without saved meal: "Rührei" with an estimated "Soße". */
async function seedGroup() {
  const group = { groupId: 'g1', groupName: 'Rührei', source: 'ai' as const };
  const ei = await food({ name: 'Ei', ...group });
  const sosse = await food({ name: 'Soße', ...group, foodId: null, per100: { ENERCC: 80 } });
  route.groupId = 'g1';
  return { ei, sosse };
}

/** "Push Day" logged as a package. */
async function seedPackage() {
  const templateId = await saveTraining(db, {
    name: 'Push Day',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
      { typeKey: 'running', typeName: 'Laufen', minutes: 20, intensity: 'light', note: null },
    ],
  });
  const part = (typeKey: string, name: string, minutes: number) => ({
    typeKey,
    name,
    minutes,
    intensity: 'moderate' as const,
    met: 5,
    weightKg: 80,
    kcal: trainingKcal(5, 80, minutes),
    note: null,
    templateId,
    group: 'p',
  });
  const ids = await logTrainings(db, DAY, [
    part('strength', 'Krafttraining', 45),
    part('running', 'Laufen', 20),
  ]);
  route.groupId = (await db.exerciseEntries.get(ids[0]!))!.groupId!;
  return { templateId };
}

/** The header's actions after the back arrow (and the meal page's "Neu analysieren"). */
async function headActions() {
  const header = (await screen.findByRole('banner')) as HTMLElement;
  await within(header).findByRole('button', { name: 'Anpinnen' });
  return within(header)
    .getAllByRole('button')
    .filter((b) => !['Zurück', 'Neu analysieren'].includes(b.getAttribute('aria-label') ?? ''));
}

const kind = (b: HTMLElement) => {
  const label = b.getAttribute('aria-label') ?? '';
  if (label === 'Anpinnen') return 'pin';
  if (label.startsWith('Als ') || label.endsWith(' aktualisieren')) return 'save';
  if (label.endsWith('löschen')) return 'trash';
  return label;
};

describe('the header pins of the two group pages are twins', () => {
  it('both show pin, save, trash in that order, the pin as a pressed toggle', async () => {
    await seedGroup();
    render(<DiaryGroupPage />);
    const meal = await headActions();
    expect(meal.map(kind)).toEqual(['pin', 'save', 'trash']);
    expect(meal[0]!.getAttribute('aria-pressed')).toBe('false');
    const mealClasses = meal.map((b) => b.className);
    cleanup();

    await seedPackage();
    render(<DiaryTrainingPage />);
    const pkg = await headActions();
    expect(pkg.map(kind)).toEqual(['pin', 'save', 'trash']);
    expect(pkg[0]!.getAttribute('aria-pressed')).toBe('false');
    expect(pkg.map((b) => b.className)).toEqual(mealClasses);
  });

  it('the meal group page saves the group as a meal and pins it; an open draft keeps its changes', async () => {
    const { ei, sosse } = await seedGroup();
    const entries = await groupEntries(db, 'g1', DAY);
    await writeGroupDraft(db, { ...draftFromEntries(entries, 'Rührei'), name: 'Rührei mit Speck' });
    render(<DiaryGroupPage />);
    const [pin] = await headActions();
    await act(async () => fireEvent.click(pin!));
    await waitFor(async () => expect(await db.meals.count()).toBe(1));
    expect(undos.at(-1)!.message).toBe('„Rührei“ als Meal gespeichert und angepinnt');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Anpinnen' }).getAttribute('aria-pressed')).toBe('true'),
    );
    // The draft followed: no conflict banner, the typed name stays.
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Rührei mit Speck');
    const meal = (await db.meals.toArray())[0]!;
    expect((await db.foodEntries.get(ei.id))?.mealId).toBe(meal.id);
    expect((await db.foodEntries.get(sosse.id))?.mealId).toBe(meal.id);
  });

  it('the package page restores its deleted saved training and pins it', async () => {
    const { templateId } = await seedPackage();
    await deleteRecord(db, 'exerciseTemplates', templateId);
    render(<DiaryTrainingPage />);
    const [pin] = await headActions();
    await act(async () => fireEvent.click(pin!));
    await waitFor(async () => expect((await db.exerciseTemplates.get(templateId))?.deleted).toBe(false));
    expect((await db.exerciseTemplates.get(templateId))?.pinned).toBe(true);
    expect(undos.at(-1)!.message).toBe('„Push Day“ wiederhergestellt und angepinnt');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Anpinnen' }).getAttribute('aria-pressed')).toBe('true'),
    );
  });
});

/** The save icon of a group page's head: its name, its picture (lucide class) and its classes. */
async function saveIcon() {
  const button = (await headActions()).find((b) => kind(b) === 'save')!;
  const svg = button.querySelector('svg')!.getAttribute('class') ?? '';
  return {
    label: button.getAttribute('aria-label'),
    icon: svg.includes('bookmark-check') ? 'saved' : svg.includes('bookmark-plus') ? 'saveForReuse' : svg,
    // No colour of its own (the AI review's green went, plan D).
    tinted: /\btext-/.test(svg),
    className: button.className,
  };
}

describe('the save icon of the two group pages: one rule (plan D3)', () => {
  it('"Als …" while nothing live is attached, IconSaved "„…“ aktualisieren" when attached, one look', async () => {
    await seedGroup();
    let r = render(<DiaryGroupPage />);
    const mealFree = await saveIcon();
    r.unmount();
    await pinCreating(db, groupPin(await groupEntries(db, 'g1', DAY), undefined, 'Rührei') as PinSource);
    render(<DiaryGroupPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: '„Rührei“ aktualisieren' })).toBeTruthy());
    const mealSaved = await saveIcon();
    cleanup();

    const { templateId } = await seedPackage();
    r = render(<DiaryTrainingPage />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '„Push Day“ aktualisieren' })).toBeTruthy(),
    );
    const pkgSaved = await saveIcon();
    r.unmount();
    await deleteRecord(db, 'exerciseTemplates', templateId);
    render(<DiaryTrainingPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Als Training speichern' })).toBeTruthy());
    const pkgFree = await saveIcon();

    expect(mealFree).toMatchObject({ label: 'Als Meal speichern', icon: 'saveForReuse', tinted: false });
    expect(pkgFree).toMatchObject({ label: 'Als Training speichern', icon: 'saveForReuse', tinted: false });
    expect(mealSaved).toMatchObject({ label: '„Rührei“ aktualisieren', icon: 'saved', tinted: false });
    expect(pkgSaved).toMatchObject({ label: '„Push Day“ aktualisieren', icon: 'saved', tinted: false });
    expect(new Set([mealFree, pkgFree, mealSaved, pkgSaved].map((x) => x.className)).size).toBe(1);
  }, 20_000);
});

/** The visible remove buttons of the parts (ingredient cards, activity rows), not the photos'. */
const partButtons = () =>
  within(screen.getByRole('main'))
    .queryAllByRole('button')
    .filter(
      (b) =>
        / entfernen$/.test(b.getAttribute('aria-label') ?? '') &&
        !/^Foto /.test(b.getAttribute('aria-label') ?? ''),
    ) as HTMLButtonElement[];
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const flush = () => act(async () => new Promise((r) => setTimeout(r, 50)));

/** Removes every part of a group page, one after another, and reads what the page shows then. */
async function emptyGroupPage(opts: { add: string; save: string; trash: string; sums: () => boolean }) {
  await within(await screen.findByRole('banner')).findByRole('button', { name: 'Anpinnen' });
  await waitFor(() => expect(partButtons().length).toBe(2));
  const sumsBefore = opts.sums();
  while (partButtons().length > 0) {
    const [first] = partButtons();
    expect(first!.disabled).toBe(false);
    fireEvent.click(first!);
    await flush();
  }
  return {
    sumsBefore,
    toasts: undos.length,
    add: !!screen.queryByRole('button', { name: opts.add }),
    sums: opts.sums(),
    footer: !button('Änderungen übernehmen').disabled,
    save: !button(opts.save).disabled,
    trash: !button(opts.trash).disabled,
  };
}

describe('removing the last part: the two group pages are twins', () => {
  it('both remove every part with undo; the group stays, its actions wait, the draft keeps the empty list', async () => {
    await seedGroup();
    const g = render(<DiaryGroupPage />);
    const group = await emptyGroupPage({
      add: 'Zutat hinzufügen',
      save: 'Als Meal speichern',
      trash: 'Eintrag löschen',
      sums: () => !!screen.queryByText('Summe'),
    });
    const groupStored = {
      draft: (await readGroupDraft(db, 'g1'))!.items.length,
      entries: (await groupEntries(db, 'g1', DAY)).length,
    };
    g.unmount();
    render(<DiaryGroupPage />);
    await screen.findByRole('button', { name: 'Zutat hinzufügen' });
    const groupReload = { parts: partButtons().length, footer: !button('Änderungen übernehmen').disabled };
    cleanup();
    undos.length = 0;

    await seedPackage();
    const p = render(<DiaryTrainingPage />);
    const kcalInHead = () =>
      !!within(
        screen.getByText('Aktivitäten').closest('section')!.firstElementChild as HTMLElement,
      ).queryByText(/kcal$/);
    const pkg = await emptyGroupPage({
      add: 'Aktivität hinzufügen',
      save: '„Push Day“ aktualisieren',
      trash: 'Training löschen',
      sums: kcalInHead,
    });
    const pkgStored = {
      draft: (await readTrainingGroupDraft(db, route.groupId))!.items.length,
      entries: (await trainingGroupEntries(db, route.groupId, DAY)).length,
    };
    p.unmount();
    render(<DiaryTrainingPage />);
    await screen.findByRole('button', { name: 'Aktivität hinzufügen' });
    const pkgReload = { parts: partButtons().length, footer: !button('Änderungen übernehmen').disabled };

    const expected = {
      sumsBefore: true,
      toasts: 2,
      add: true,
      sums: false,
      footer: false,
      save: false,
      trash: true,
    };
    expect(group).toEqual(expected);
    expect(pkg).toEqual(expected);
    // Nothing is deleted by emptying the list: the entries stay until the head trash.
    expect(groupStored).toEqual({ draft: 0, entries: 2 });
    expect(pkgStored).toEqual({ draft: 0, entries: 2 });
    expect(groupReload).toEqual({ parts: 0, footer: false });
    expect(pkgReload).toEqual({ parts: 0, footer: false });
  }, 20_000);

  it('"Rückgängig" brings the last part back and the page can take over the changes again', async () => {
    await seedGroup();
    render(<DiaryGroupPage />);
    await emptyGroupPage({
      add: 'Zutat hinzufügen',
      save: 'Als Meal speichern',
      trash: 'Eintrag löschen',
      sums: () => !!screen.queryByText('Summe'),
    });
    act(() => undos.at(-1)!.onUndo());
    await flush();
    const group = { parts: partButtons().length, footer: !button('Änderungen übernehmen').disabled };
    cleanup();
    undos.length = 0;

    await seedPackage();
    render(<DiaryTrainingPage />);
    await emptyGroupPage({
      add: 'Aktivität hinzufügen',
      save: '„Push Day“ aktualisieren',
      trash: 'Training löschen',
      sums: () => true,
    });
    act(() => undos.at(-1)!.onUndo());
    await flush();
    const pkg = { parts: partButtons().length, footer: !button('Änderungen übernehmen').disabled };

    expect(group).toEqual({ parts: 1, footer: true });
    expect(pkg).toEqual({ parts: 1, footer: true });
  });
});

describe('the quick entry editor', () => {
  it('pins by saving an own food; the entry then opens the food page', async () => {
    const e = await food({
      name: 'Kaffee to go',
      note: 'Kaffee to go',
      source: 'quick',
      foodId: null,
      grams: null,
      portionLabel: null,
      portionGrams: null,
      per100: null,
      nutrients: { ENERCC: 42 },
    });
    route.entryId = e.id;
    render(<QuickAddPage />);
    const pin = await screen.findByRole('button', { name: 'Anpinnen' });
    const header = screen.getByRole('banner');
    expect(
      within(header)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(['Zurück', 'Anpinnen', 'Eintrag löschen']);
    await act(async () => fireEvent.click(pin));
    await waitFor(async () => expect((await db.foodEntries.get(e.id))?.source).toBe('custom'));
    expect(undos.at(-1)!.message).toBe('„Kaffee to go“ als eigenes Lebensmittel gespeichert und angepinnt');
    await waitFor(() =>
      expect(navigated.at(-1)).toMatchObject({ to: '/entry/$entryId', params: { entryId: e.id } }),
    );
  });
});

describe('an open group draft follows a pin that attaches its entries (block 1 edge)', () => {
  it('pinning an estimated ingredient never lets the draft write foodId null back; undo follows too', async () => {
    const { ei, sosse } = await seedGroup();
    const entries = await groupEntries(db, 'g1', DAY);
    // A changed amount of the egg waits in the draft.
    const start = draftFromEntries(entries, 'Rührei');
    await writeGroupDraft(db, {
      ...start,
      items: start.items.map((i) => (i.entryId === ei.id ? { ...i, quantity: 2, grams: 200 } : i)),
    });
    const done = await pinCreating(db, entryPin(sosse) as PinSource);
    const own = (await db.foodEntries.get(sosse.id))!.foodId!;
    expect(own).toBeTruthy();
    const draft = (await readGroupDraft(db, 'g1'))!;
    expect(draft.items.find((i) => i.entryId === sosse.id)?.foodId).toBe(own);
    expect(draft.items.find((i) => i.entryId === ei.id)?.quantity).toBe(2);
    expect(isGroupDraftStale(draft, await groupEntries(db, 'g1', DAY))).toBe(false);

    // Undo: the entry and the draft go back together, still not stale.
    await done.undo();
    expect((await db.foodEntries.get(sosse.id))?.foodId).toBeNull();
    const back = (await readGroupDraft(db, 'g1'))!;
    expect(back.items.find((i) => i.entryId === sosse.id)?.foodId).toBeNull();
    expect(isGroupDraftStale(back, await groupEntries(db, 'g1', DAY))).toBe(false);

    // Pinned again and saved: the estimate keeps its own food.
    await pinCreating(db, entryPin((await db.foodEntries.get(sosse.id))!) as PinSource);
    expect(await saveGroupDraft(db, (await readGroupDraft(db, 'g1'))!)).toBe(true);
    expect((await db.foodEntries.get(sosse.id))?.foodId).toBeTruthy();
    expect((await db.foodEntries.get(ei.id))?.quantity).toBe(2);
  });

  it('a draft that was already stale keeps its base (the conflict stays the person’s choice)', async () => {
    const { sosse } = await seedGroup();
    const entries = await groupEntries(db, 'g1', DAY);
    await writeGroupDraft(db, { ...draftFromEntries(entries, 'Rührei'), baseUpdatedAt: 1 });
    await pinCreating(db, entryPin(sosse) as PinSource);
    expect((await readGroupDraft(db, 'g1'))!.baseUpdatedAt).toBe(1);
  });
});

describe('an open package draft follows a pin that attaches its saved training', () => {
  it('pinning a package whose saved training was purged keeps the draft fresh; undo follows too', async () => {
    const { templateId } = await seedPackage();
    await saveRecord(db, 'exerciseTemplates', {
      ...(await db.exerciseTemplates.get(templateId))!,
      deleted: true,
      purgedAt: Date.now(),
    });
    const entries = await trainingGroupEntries(db, route.groupId, DAY);
    // A changed duration waits in the draft.
    const start = draftFromTrainingEntries(entries);
    await writeTrainingGroupDraft(db, {
      ...start,
      items: start.items.map((i, k) => (k === 0 ? { ...i, minutes: 50 } : i)),
    });
    const source = trainingGroupPin(entries, undefined, 'Push Day') as PinSource;
    const done = await pinCreating(db, source);
    expect(done.outcome).toBe('created');
    const now = await trainingGroupEntries(db, route.groupId, DAY);
    expect(now.every((e) => e.templateId === done.target.ref)).toBe(true);
    const draft = (await readTrainingGroupDraft(db, route.groupId))!;
    expect(draft.items[0]!.minutes).toBe(50);
    expect(isTrainingGroupDraftStale(draft, now)).toBe(false);

    await done.undo();
    const back = await trainingGroupEntries(db, route.groupId, DAY);
    expect(back.every((e) => e.templateId === templateId)).toBe(true);
    expect(isTrainingGroupDraftStale((await readTrainingGroupDraft(db, route.groupId))!, back)).toBe(false);
  });

  it('a package draft that was already stale keeps its base', async () => {
    const { templateId } = await seedPackage();
    await saveRecord(db, 'exerciseTemplates', {
      ...(await db.exerciseTemplates.get(templateId))!,
      deleted: true,
      purgedAt: Date.now(),
    });
    const entries = await trainingGroupEntries(db, route.groupId, DAY);
    await writeTrainingGroupDraft(db, { ...draftFromTrainingEntries(entries), baseUpdatedAt: 1 });
    await pinCreating(db, trainingGroupPin(entries, undefined, 'Push Day') as PinSource);
    expect((await readTrainingGroupDraft(db, route.groupId))!.baseUpdatedAt).toBe(1);
  });
});
