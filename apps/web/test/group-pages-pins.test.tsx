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
import { readDay } from '@/db/diaryMeals';
import { entryPin, groupPin, pinCreating, trainingGroupPin, type PinSource } from '@/db/pins';
import {
  draftFromTrainingEntries,
  isTrainingGroupDraftStale,
  readTrainingGroupDraft,
  trainingGroupEntries,
  writeTrainingGroupDraft,
} from '@/db/trainingGroupDraft';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import { DiaryGroupPage } from '@/features/diary/DiaryGroupPage';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { QuickAddPage } from '@/features/foods/QuickAddPage';
import { SportPage } from '@/features/exercise/SportPage';
import {
  IconDelete,
  IconPinned,
  IconReanalyze,
  IconRestore,
  IconSaved,
  IconSaveForReuse,
} from '@/components/icons';
import { anatomy, closeMenu, headControls, lucideOf, openMenu } from './headMenu';
import { findNameTitle } from './rename';

/*
 * Pin plan block 2, the header pins (D11), in the head's one ⋯ (plan 2026-12-koepfe-ein-menue, H1): the meal
 * group page `/diary-group`, the package page `/diary-training` and the sport page of a logged training
 * `/exercise-entry` (twins: save, pin, a separator and the red delete in the menu's kind order) and the quick
 * entry editor ([picker] [⋯]); the picker of the group page, which moves the whole group; and the known edge of block 1: an open draft of a group follows a pin that
 * attaches its entries.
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
  useParams: () => ({ groupId: route.groupId, entryId: route.entryId || undefined }),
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

const MENU = /^Aktionen für /;
/** The head's ⋯ item by item, once it is there; the menu is closed again. */
async function headMenu() {
  const header = (await screen.findByRole('banner')) as HTMLElement;
  const menu = await openMenu(header, MENU);
  const rows = anatomy(menu);
  await closeMenu();
  return rows;
}
/** Waits until the head's ⋯ holds an item with these words (a menu opened per try, never inside `waitFor`). */
async function menuShows(text: string) {
  let last: string[] = [];
  for (let tries = 0; tries < 30; tries++) {
    try {
      last = (await headMenu()).map((r) => r.text ?? '|');
      if (last.includes(text)) return;
    } catch (e) {
      // The page may mount its head again while a pin settles (the draft follows): try once more.
      last = [String(e).slice(0, 60)];
    }
    await act(async () => new Promise((r) => setTimeout(r, 50)));
  }
  expect(last).toContain(text);
}
/** The head's ⋯ once its words read `texts` (the page reads its saved thing and pins after its rows). */
async function menuReads(texts: (string | undefined)[]) {
  let rows = await headMenu();
  for (
    let tries = 0;
    tries < 40 && JSON.stringify(rows.map((r) => r.text)) !== JSON.stringify(texts);
    tries++
  ) {
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    rows = await headMenu();
  }
  expect(rows.map((r) => r.text)).toEqual(texts);
  return rows;
}
/** Taps an item of the head's ⋯. */
async function tapItem(text: string | RegExp) {
  const menu = await openMenu(screen.getByRole('banner'), MENU);
  await act(async () => fireEvent.click(within(menu).getByText(text)));
}

const kind = (row: { kind: string | null; text?: string }) => {
  if (row.kind === 'separator') return 'separator';
  const label = row.text ?? '';
  if (label === 'Anpinnen' || label === 'Lösen') return 'pin';
  if (label.startsWith('Als ') || label.endsWith(' aktualisieren')) return 'save';
  if (label.endsWith('löschen')) return 'delete';
  return label;
};
/** The words that name the thing differ by design; the rest of a row is the same. */
const neutral = (rows: Awaited<ReturnType<typeof headMenu>>) =>
  rows.map((r) => ({ ...r, text: r.text && kind(r) }));

describe('the header pins of the two group pages are twins', () => {
  it('group page, package page and sport page: one ⋯ with save, pin, a separator and delete', async () => {
    await seedGroup();
    render(<DiaryGroupPage />);
    // "Analysieren" leads a meal group's menu (H3, also without a photo); a package has no analysis, so
    // the twins are compared from the save item on.
    const withAnalyse = await menuReads([
      'Analysieren',
      'Als Meal speichern',
      'Anpinnen',
      undefined,
      'Eintrag löschen',
    ]);
    // The diary meal the group is in stands left of the ⋯ (its picker moves the whole group).
    expect(headControls()).toEqual(['picker', 'menu']);
    expect(withAnalyse[0]!.icon).toBe(lucideOf(<IconReanalyze />));
    const meal = withAnalyse.slice(1);
    expect(meal.map((r) => r.icon)).toEqual([
      lucideOf(<IconSaveForReuse />),
      lucideOf(<IconPinned />),
      undefined,
      lucideOf(<IconDelete />),
    ]);
    expect(meal.filter((r) => r.red).map((r) => r.text)).toEqual(['Eintrag löschen']);
    cleanup();

    await seedPackage();
    render(<DiaryTrainingPage />);
    // Attached to a changed saved training: the update and "Als neues Training speichern" (B), then the rest
    // as on the group page that is not attached.
    const both = await menuReads([
      '„Push Day“ aktualisieren',
      'Als neues Training speichern',
      'Anpinnen',
      undefined,
      'Eintrag löschen',
    ]);
    const pkg = both.filter((r) => r.text !== 'Als neues Training speichern');
    expect(neutral(pkg).map((r) => ({ ...r, icon: undefined }))).toEqual(
      neutral(meal).map((r) => ({ ...r, icon: undefined })),
    );
    cleanup();

    // A single logged training on its sport page: the same three kinds, the same order.
    const [single] = await logTrainings(db, DAY, [
      {
        typeKey: 'running',
        name: 'Laufen',
        minutes: 30,
        intensity: 'moderate',
        met: 6,
        weightKg: 80,
        kcal: 400,
        note: null,
      },
    ]);
    route.entryId = single!;
    render(<SportPage />);
    const sport = await menuReads(['Als Training speichern', 'Anpinnen', undefined, 'Eintrag löschen']);
    expect(neutral(sport)).toEqual(neutral(meal));
  });

  it('a group with photos: "Neu analysieren" first, as on the AI review (refresh before save)', async () => {
    const group = { groupId: 'g2', groupName: 'Bowl', source: 'ai' as const, photoIds: ['photo-1'] };
    await food({ name: 'Reis', ...group });
    route.groupId = 'g2';
    render(<DiaryGroupPage />);
    const rows = await menuReads([
      'Neu analysieren',
      'Als Meal speichern',
      'Anpinnen',
      undefined,
      'Eintrag löschen',
    ]);
    expect(rows[0]!.icon).toBe(lucideOf(<IconReanalyze />));
  });

  it('the meal group page saves the group as a meal and pins it; an open draft keeps its changes', async () => {
    const { ei, sosse } = await seedGroup();
    const entries = await groupEntries(db, 'g1', DAY);
    await writeGroupDraft(db, { ...draftFromEntries(entries, 'Rührei'), name: 'Rührei mit Speck' });
    render(<DiaryGroupPage />);
    await headMenu();
    await tapItem('Anpinnen');
    await waitFor(async () => expect(await db.meals.count()).toBe(1));
    expect(undos.at(-1)!.message).toBe('„Rührei“ als Meal gespeichert und angepinnt');
    await menuShows('Lösen');
    // The draft followed: no conflict banner, the typed name stays.
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull();
    expect((await findNameTitle()).getAttribute('aria-label')).toBe('Rührei mit Speck, Name ändern');
    const meal = (await db.meals.toArray())[0]!;
    expect((await db.foodEntries.get(ei.id))?.mealId).toBe(meal.id);
    expect((await db.foodEntries.get(sosse.id))?.mealId).toBe(meal.id);
  });

  it('the package page restores its deleted saved training and pins it', async () => {
    const { templateId } = await seedPackage();
    await deleteRecord(db, 'exerciseTemplates', templateId);
    render(<DiaryTrainingPage />);
    await headMenu();
    await tapItem('Anpinnen');
    await waitFor(async () => expect((await db.exerciseTemplates.get(templateId))?.deleted).toBe(false));
    expect((await db.exerciseTemplates.get(templateId))?.pinned).toBe(true);
    expect(undos.at(-1)!.message).toBe('„Push Day“ wiederhergestellt und angepinnt');
    await menuShows('Lösen');
  });
});

/** The save item of a group page's ⋯: its words and its picture (lucide class); null when there is none. */
async function saveItem() {
  const row = (await headMenu()).find((r) => kind(r) === 'save');
  return row
    ? {
        label: row.text,
        icon:
          row.icon === lucideOf(<IconSaved />)
            ? 'saved'
            : row.icon === lucideOf(<IconSaveForReuse />)
              ? 'saveForReuse'
              : row.icon,
        red: row.red,
      }
    : null;
}
/** Waits until the save item reads `label` (a menu opened per try, never inside `waitFor`). */
async function saveReads(label: string) {
  for (let tries = 0; tries < 30 && (await saveItem())?.label !== label; tries++) await flush();
  expect((await saveItem())?.label).toBe(label);
}

describe('the save icon of the two group pages: one rule (plan D3)', () => {
  it('"Als …" while nothing live is attached, IconSaved "„…“ aktualisieren" when attached, one look', async () => {
    const { sosse } = await seedGroup();
    let r = render(<DiaryGroupPage />);
    const mealFree = await saveItem();
    r.unmount();
    await pinCreating(db, groupPin(await groupEntries(db, 'g1', DAY), undefined, 'Rührei') as PinSource);
    // Equal to its saved meal: no save item at all (plan 2026-12-koepfe-ein-menue, H2).
    r = render(<DiaryGroupPage />);
    await menuShows('Lösen');
    expect(await saveItem()).toBeNull();
    r.unmount();
    // A changed amount differs: the update is offered.
    await patchRecord(db, 'foodEntries', sosse.id, { grams: 150 });
    render(<DiaryGroupPage />);
    await saveReads('„Rührei“ aktualisieren');
    const mealSaved = await saveItem();
    cleanup();

    const { templateId } = await seedPackage();
    r = render(<DiaryTrainingPage />);
    await saveReads('„Push Day“ aktualisieren');
    const pkgSaved = await saveItem();
    r.unmount();
    await deleteRecord(db, 'exerciseTemplates', templateId);
    render(<DiaryTrainingPage />);
    await saveReads('Als Training speichern');
    const pkgFree = await saveItem();

    expect(mealFree).toEqual({ label: 'Als Meal speichern', icon: 'saveForReuse', red: false });
    expect(pkgFree).toEqual({ label: 'Als Training speichern', icon: 'saveForReuse', red: false });
    expect(mealSaved).toEqual({ label: '„Rührei“ aktualisieren', icon: 'saved', red: false });
    expect(pkgSaved).toEqual({ label: '„Push Day“ aktualisieren', icon: 'saved', red: false });
  }, 20_000);
});

describe('updating the saved meal from a logged portion', () => {
  it('asks before it changes the total amount, with the old and the new one', async () => {
    const { ei, sosse } = await seedGroup();
    await pinCreating(db, groupPin(await groupEntries(db, 'g1', DAY), undefined, 'Rührei') as PinSource);
    const mealId = (await db.foodEntries.get(ei.id))!.mealId!;
    const grams = async () => (await db.meals.get(mealId))!.items.map((i) => i.grams);
    await patchRecord(db, 'foodEntries', ei.id, { grams: 50, quantity: 0.5 });
    await patchRecord(db, 'foodEntries', sosse.id, { grams: 30, quantity: 0.3 });
    render(<DiaryGroupPage />);
    await saveReads('„Rührei“ aktualisieren');
    await tapItem('„Rührei“ aktualisieren');
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading').textContent).toBe('„Rührei“ aktualisieren?');
    expect(dialog.textContent!.replace(/\u00a0/g, ' ')).toContain(
      'Die Gesamtmenge ändert sich von 200 g auf 80 g.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await grams()).toEqual([100, 100]);
    await tapItem('„Rührei“ aktualisieren');
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Aktualisieren' }));
    await waitFor(async () => expect(await grams()).toEqual([50, 30]));
  });

  it('a small change acts at once', async () => {
    const { ei } = await seedGroup();
    await pinCreating(db, groupPin(await groupEntries(db, 'g1', DAY), undefined, 'Rührei') as PinSource);
    const mealId = (await db.foodEntries.get(ei.id))!.mealId!;
    await patchRecord(db, 'foodEntries', ei.id, { grams: 120, quantity: 1.2 });
    render(<DiaryGroupPage />);
    await saveReads('„Rührei“ aktualisieren');
    await tapItem('„Rührei“ aktualisieren');
    await waitFor(async () => expect((await db.meals.get(mealId))!.items[0]!.grams).toBe(120));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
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
const menuTrigger = () => within(screen.getByRole('banner')).getByRole('button', { name: MENU });
const flush = () => act(async () => new Promise((r) => setTimeout(r, 50)));

/** Removes every part of a group page, one after another, and reads what the page shows then. */
async function emptyGroupPage(opts: { add: string; save: string; trash: string; sums: () => boolean }) {
  await within(await screen.findByRole('banner')).findByRole('button', { name: MENU });
  await waitFor(() => expect(partButtons().length).toBe(2));
  const sumsBefore = opts.sums();
  while (partButtons().length > 0) {
    const [first] = partButtons();
    expect(first!.disabled).toBe(false);
    fireEvent.click(first!);
    await flush();
  }
  const menu = await headMenu();
  const enabled = (text: string) => menu.some((r) => r.text === text && !r.disabled);
  return {
    sumsBefore,
    toasts: undos.length,
    add: !!screen.queryByRole('button', { name: opts.add }),
    sums: opts.sums(),
    footer: !button('Änderungen übernehmen').disabled,
    save: enabled(opts.save),
    trash: enabled(opts.trash),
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
      trash: 'Eintrag löschen',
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
      trash: 'Eintrag löschen',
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
    // The entry's meal left of the one ⋯ (H7), then "Anpinnen", a separator and the red delete.
    await within(await screen.findByRole('banner')).findByRole('button', { name: /^Mahlzeit: / });
    expect(headControls()).toEqual(['picker', 'menu']);
    await menuReads(['Anpinnen', undefined, 'Eintrag löschen']);
    await tapItem('Anpinnen');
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
    expect(await saveGroupDraft(db, (await readGroupDraft(db, 'g1'))!)).toBeTruthy();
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

/** The names of the parts in the page's order (their remove buttons name them). */
const partNames = () =>
  partButtons().map((b) => b.getAttribute('aria-label')!.replace(/^„(.*)“ entfernen$/, '$1'));

/**
 * "Wiederherstellen" in the ⋯ of the group page and the package page, as on
 * "Meal eintragen" and "Training eintragen", only while a logged part is removed in the open draft.
 */
async function restoreRun(toast: string) {
  await within(await screen.findByRole('banner')).findByRole('button', { name: MENU });
  await waitFor(() => expect(partButtons().length).toBe(2));
  const names = partNames();
  const before = (await headMenu()).some((r) => r.text === 'Wiederherstellen');
  fireEvent.click(partButtons()[0]!);
  await flush();
  await menuShows('Wiederherstellen');
  const item = (await headMenu()).find((r) => r.text === 'Wiederherstellen')!;
  const menu = await openMenu(screen.getByRole('banner'), MENU);
  await act(async () => fireEvent.click(within(menu).getByText('Wiederherstellen')));
  await flush();
  const back = partNames();
  const after = (await headMenu()).some((r) => r.text === 'Wiederherstellen');
  // Applied: the removal is the logged state, nothing left to restore.
  fireEvent.click(partButtons()[0]!);
  await flush();
  const form = menuTrigger();
  await act(async () => fireEvent.click(button('Änderungen übernehmen')));
  // The saved entries have a new version: the page mounts its form again, and a menu opened before that goes with
  // the old head. (In the app the page closes with the save.)
  await waitFor(() => {
    expect(form.isConnected).toBe(false);
    menuTrigger();
  });
  await flush();
  const applied = (await headMenu()).some((r) => r.text === 'Wiederherstellen');
  return {
    before,
    icon: item.icon === lucideOf(<IconRestore />),
    red: item.red,
    back: JSON.stringify(back) === JSON.stringify(names),
    toast: undos.some((u) => u.message === toast),
    after,
    applied,
  };
}

describe('restoring removed parts: the two group pages are twins', () => {
  it('"Wiederherstellen" in the ⋯ while a part is removed; brings it back at its place; gone once applied', async () => {
    await seedGroup();
    const g = render(<DiaryGroupPage />);
    const group = await restoreRun('Zutaten wiederhergestellt');
    g.unmount();
    cleanup();
    undos.length = 0;
    await seedPackage();
    render(<DiaryTrainingPage />);
    const pkg = await restoreRun('Aktivitäten wiederhergestellt');
    const expected = {
      before: false,
      icon: true,
      red: false,
      back: true,
      toast: true,
      after: false,
      applied: false,
    };
    expect(group).toEqual(expected);
    expect(pkg).toEqual(expected);
  }, 20_000);
});

describe('the picker in the head of the group page moves the whole group (owner 2026-12-21, E)', () => {
  const picker = () => screen.getByRole('button', { name: /^Mahlzeit: / });
  /** Opens the picker and taps an item (a meal or a name: `menuitemcheckbox`, "Eigener Name": `menuitem`). */
  async function pick(name: RegExp, role: 'menuitemcheckbox' | 'menuitem' = 'menuitemcheckbox') {
    await waitFor(() => expect(picker()).toBeTruthy());
    fireEvent.pointerDown(picker(), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole(role, { name }));
  }
  const mealOfGroup = async () => {
    const day = await readDay(db, DAY);
    const ids = (await groupEntries(db, 'g1', DAY)).map((e) => e.diaryMealId);
    return day.find((m) => m.id === ids[0])?.name;
  };

  it('into a meal of the day and into a new meal with an own name, each with "Rückgängig"; the draft follows', async () => {
    const { ei } = await seedGroup();
    await food({ name: 'Apfel', meal: 1 });
    // A changed amount waits in the draft: the move neither drops it nor raises the conflict banner.
    const start = draftFromEntries(await groupEntries(db, 'g1', DAY), 'Rührei');
    await writeGroupDraft(db, {
      ...start,
      items: start.items.map((i) => (i.entryId === ei.id ? { ...i, quantity: 2, grams: 200 } : i)),
    });
    render(<DiaryGroupPage />);
    await waitFor(() => expect(picker().getAttribute('aria-label')).toMatch(/^Mahlzeit: Frühstück/));

    await pick(/^Mittagessen/);
    await waitFor(async () => expect(await mealOfGroup()).toBe('Mittagessen'));
    // The toast comes after the write is done, so it can lag behind the stored meal.
    await waitFor(() => expect(undos.at(-1)?.message).toBe('„Rührei“ zu Mittagessen verschoben'));
    const draft = (await readGroupDraft(db, 'g1'))!;
    expect(draft.items.find((i) => i.entryId === ei.id)?.quantity).toBe(2);
    expect(isGroupDraftStale(draft, await groupEntries(db, 'g1', DAY))).toBe(false);
    await act(async () => undos.at(-1)!.onUndo());
    await waitFor(async () => expect(await mealOfGroup()).toBe('Frühstück'));

    await waitFor(() => expect(picker().getAttribute('aria-label')).toMatch(/^Mahlzeit: Frühstück/));
    await pick(/Eigener Name/, 'menuitem');
    const dialog = await screen.findByRole('dialog', { name: 'Eigener Name' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Kuchen bei Oma' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await waitFor(async () => expect(await mealOfGroup()).toBe('Kuchen bei Oma'));
    // The toast comes after the write is done, so it can lag behind the stored meal.
    await waitFor(() =>
      expect(undos.at(-1)?.message).toBe('„Rührei“ in neue Mahlzeit „Kuchen bei Oma“ verschoben'),
    );
    // Kept for the pickers like a name typed in the meal's name picker.
    expect((await db.settings.toArray())[0]?.customMealNames).toEqual(['Kuchen bei Oma']);
    const after = (await readGroupDraft(db, 'g1'))!;
    expect(isGroupDraftStale(after, await groupEntries(db, 'g1', DAY))).toBe(false);
  });
});
