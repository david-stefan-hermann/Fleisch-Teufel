import { trainingKcal, uuidv7, type FoodEntry } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { logTrainings, saveTraining } from '@/db/entries';
import { foodDrafts, startNewFood } from '@/db/foodDraft';
import { groupEntries, groupName, readGroupDraft } from '@/db/groupDraft';
import { addItemsToMealDraft, newMealPlaceholder, readMealDraft, startNewMeal } from '@/db/mealDraft';
import { addActivityToTraining, readTrainingDraft, startNewTraining } from '@/db/trainingDraft';
import { packageName, readTrainingGroupDraft, trainingGroupEntries } from '@/db/trainingGroupDraft';
import { patchRecord, saveRecord } from '@/db/write';
import { DiaryGroupPage } from '@/features/diary/DiaryGroupPage';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { trainingGroupTitle } from '@/features/diary/ExerciseCard';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { CustomFoodPage } from '@/features/foods/CustomFoodPage';
import { foodStart } from '@/features/foods/customFoodForm';
import { MealEditor } from '@/features/meals/MealEditor';
import { confirmName, findNameTitle, openRename, renameTo, shownName } from './rename';

/*
 * Plan 2026-12-koepfe-ein-menue, H4: one way to rename for the whole family. The meal editor, the training
 * editor, the own food editor, the diary group page and the package page show the name as the title of the
 * page head (`NameTitle`); a tap opens "Umbenennen", an empty name cannot be confirmed, "Abbrechen" keeps
 * the name, "Übernehmen" writes the page's draft (never the record), the page's own action stores it and
 * the lists show it afterwards. A new record asks for its name on "Speichern" (the same dialog, worded
 * "<Ding> speichern").
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
vi.mock('@/hooks/useAiStatus', () => ({ useAiStatus: () => 'off' }));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
const DAY = '2026-12-20';
const route: { params: Record<string, string>; search: Record<string, unknown> } = { params: {}, search: {} };
type Block = (a: { current: { pathname: string }; next: { pathname: string; search: object } }) => boolean;
const blocker = {
  status: 'idle' as 'idle' | 'blocked',
  reset: vi.fn(),
  proceed: vi.fn(),
  block: null as Block | null,
};
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a>{children}</a>,
  useParams: () => route.params,
  useSearch: () => route.search,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn(), location: { state: {} } } }),
  useBlocker: (opts: { shouldBlockFn: Block }) => {
    blocker.block = opts.shouldBlockFn;
    return blocker;
  },
}));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, { success: () => 0, error: () => 0, undo: () => 0, dismiss: () => {} });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

let db: UserDb;
const ids = { meal: '', training: '', food: '', group: 'g1', package: '', template: '' };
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

beforeEach(async () => {
  db = new UserDb(`ntt-${uuidv7()}`);
  blocker.status = 'idle';
  blocker.block = null;
  route.params = {};
  route.search = {};
  ids.meal = uuidv7();
  await saveRecord(db, 'meals', {
    id: ids.meal,
    name: 'Overnight Oats',
    items: [
      {
        foodId: 'bls:hafer',
        source: 'bls',
        name: 'Hafer',
        brand: null,
        grams: 60,
        portionLabel: '100 g',
        portionGrams: 100,
        quantity: 0.6,
        per100: { ENERCC: 350 },
        nutrients: { ENERCC: 210 },
      },
    ],
    photoId: null,
    cookedGrams: null,
  });
  ids.training = await saveTraining(db, {
    name: 'Beintag',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
    ],
  });
  ids.food = uuidv7();
  await saveRecord(db, 'customFoods', {
    id: ids.food,
    name: 'Magerquark',
    brand: null,
    barcode: null,
    unit: 'g',
    nutrients: { ENERCC: 67 },
    portions: [],
  });
  // A diary group of an analysis ("Rührei") and a package of the saved training "Push Day".
  const group = { groupId: ids.group, groupName: 'Rührei', source: 'ai' as const };
  await food({ name: 'Ei', ...group });
  await food({ name: 'Speck', ...group });
  ids.template = await saveTraining(db, {
    name: 'Push Day',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
    ],
  });
  const logged = await logTrainings(db, DAY, [
    {
      typeKey: 'strength',
      name: 'Krafttraining',
      minutes: 45,
      intensity: 'moderate',
      met: 5,
      weightKg: 80,
      kcal: trainingKcal(5, 80, 45),
      note: null,
      templateId: ids.template,
      group: 'p',
    },
  ]);
  ids.package = (await db.exerciseEntries.get(logged[0]!))!.groupId!;
});
afterEach(() => cleanup());

interface Place {
  name: string;
  /** The title of the page head: the kind of page, never the name. */
  head: string;
  open: () => Promise<unknown>;
  /** The footer that stores the page. */
  save: string;
  /** The name the page's draft holds. */
  draft: () => Promise<string | undefined>;
  /** The name the lists show (the saved record, the diary row). */
  listed: () => Promise<string>;
}

const places: Record<'meal' | 'training' | 'food' | 'group' | 'package', Place> = {
  meal: {
    name: 'Overnight Oats',
    head: 'Meal',
    open: async () => render(<MealEditor meal={(await db.meals.get(ids.meal))!} />),
    save: 'Speichern',
    draft: async () => (await readMealDraft(db, ids.meal))?.name,
    listed: async () => (await db.meals.get(ids.meal))!.name,
  },
  training: {
    name: 'Beintag',
    head: 'Training',
    open: async () => {
      route.params = { templateId: ids.training };
      return render(<TrainingEditorPage />);
    },
    save: 'Speichern',
    draft: async () => (await readTrainingDraft(db, ids.training))?.name,
    listed: async () => (await db.exerciseTemplates.get(ids.training))!.name,
  },
  food: {
    name: 'Magerquark',
    head: 'Eigenes Lebensmittel',
    open: async () => {
      route.params = { id: ids.food };
      return render(<CustomFoodPage />);
    },
    save: 'Speichern',
    draft: async () => (await foodDrafts.read(db, ids.food))?.name,
    listed: async () => (await db.customFoods.get(ids.food))!.name,
  },
  group: {
    name: 'Rührei',
    head: 'Eintrag bearbeiten',
    open: async () => {
      route.params = { groupId: ids.group };
      route.search = { date: DAY };
      return render(<DiaryGroupPage />);
    },
    save: 'Änderungen übernehmen',
    draft: async () => (await readGroupDraft(db, ids.group))?.name,
    // The diary row's name (`MealCard` reads `groupName`).
    listed: async () => groupName(db, await groupEntries(db, ids.group, DAY)),
  },
  package: {
    name: 'Push Day',
    head: 'Eintrag bearbeiten',
    open: async () => {
      route.params = { groupId: ids.package };
      route.search = { date: DAY };
      return render(<DiaryTrainingPage />);
    },
    save: 'Änderungen übernehmen',
    draft: async () => (await readTrainingGroupDraft(db, ids.package))?.name,
    // The training card's row title.
    listed: async () => {
      const entries = await trainingGroupEntries(db, ids.package, DAY);
      const t = await db.exerciseTemplates.get(ids.template);
      return trainingGroupTitle(ids.template, entries, new Map([[t!.id, t!.name]]));
    },
  },
};
const KINDS = Object.keys(places) as (keyof typeof places)[];
const settle = () => act(async () => new Promise((r) => setTimeout(r, 60)));
const leaving = () =>
  blocker.block!({ current: { pathname: '/x' }, next: { pathname: '/more', search: {} } });

describe('the five places rename by a tap on the title in the content', () => {
  it.each(KINDS)('%s: the title is the name, no name field in the page', async (kind) => {
    await places[kind].open();
    expect(await shownName()).toBe(places[kind].name);
    expect(screen.queryByRole('textbox', { name: /^Name/ })).toBeNull();
    expect(screen.queryByLabelText(/^Name/)).toBeNull();
    // The name stands in the content (`RecordTitle`, above the first card, it wraps); the head names
    // the kind of page and holds no name.
    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('heading', { level: 1 }).textContent).toBe(places[kind].head);
    expect(within(banner).queryByRole('button', { name: /, Name ändern$/ })).toBeNull();
    const title = (await findNameTitle()).closest('[data-record-title]')!;
    expect(title.querySelector('h2')).toBeTruthy();
    expect(title.querySelector('.marquee')).toBeNull();
    const main = screen.getByRole('main');
    const firstCard = main.querySelector('section');
    if (firstCard)
      expect(title.compareDocumentPosition(firstCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(KINDS)(
    '%s: the dialog: prefilled, an empty name is refused, "Abbrechen" keeps it',
    async (kind) => {
      await places[kind].open();
      const dialog = await openRename();
      const field = within(dialog).getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
      expect(field.value).toBe(places[kind].name);
      const confirm = within(dialog).getByRole('button', { name: 'Übernehmen' }) as HTMLButtonElement;
      fireEvent.change(field, { target: { value: '   ' } });
      expect(confirm.disabled).toBe(true);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Umbenennen' })).toBeNull());
      await settle();
      expect(await shownName()).toBe(places[kind].name);
      expect(await places[kind].draft()).not.toBe('   ');
      expect(leaving()).toBe(false);
    },
  );

  it.each(KINDS)(
    '%s: "Übernehmen" writes the draft, not the record; the page stores it; the lists show it',
    async (kind) => {
      const p = places[kind];
      await p.open();
      await findNameTitle();
      await renameTo(`${p.name} neu`);
      await settle();
      expect(await shownName()).toBe(`${p.name} neu`);
      // The draft follows, the record and the list still read the old name,
      // and leaving now asks (the blocker counts the name).
      expect(await p.draft()).toBe(`${p.name} neu`);
      expect(await p.listed()).toBe(p.name);
      expect(leaving()).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: p.save }));
      await waitFor(async () => expect(await p.listed()).toBe(`${p.name} neu`));
    },
  );
});

describe('group page and package page name alike (H4-b)', () => {
  it('the own name lands on every entry; the default name again clears it', async () => {
    await places.group.open();
    await renameTo('Frühstück');
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(async () =>
      expect((await groupEntries(db, ids.group, DAY)).map((e) => e.groupName)).toEqual([
        'Frühstück',
        'Frühstück',
      ]),
    );
    cleanup();

    await places.package.open();
    await renameTo('Beine am Montag');
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(async () =>
      expect((await trainingGroupEntries(db, ids.package, DAY)).map((e) => e.groupName)).toEqual([
        'Beine am Montag',
      ]),
    );
    cleanup();
    // Renamed back to the saved training's name: no own name, the row follows the training again.
    await places.package.open();
    expect(await shownName()).toBe('Beine am Montag');
    await renameTo('Push Day');
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(async () =>
      expect((await trainingGroupEntries(db, ids.package, DAY)).map((e) => e.groupName)).toEqual([null]),
    );
    await patchRecord(db, 'exerciseTemplates', ids.template, { name: 'Push Day neu' });
    expect(await places.package.listed()).toBe('Push Day neu');
  });

  it.each(['group', 'package'] as const)('%s: "Änderungen verwerfen?" names the new name', async (kind) => {
    await places[kind].open();
    const dialog = await openRename();
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), { target: { value: 'Neu' } });
    // The way back is held from here on: the page draws the question with the rename.
    blocker.status = 'blocked';
    fireEvent.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));
    const question = await screen.findByRole('dialog', { name: 'Änderungen verwerfen?' });
    expect(question.textContent).toContain('Neu');
    expect(question.textContent).not.toContain(places[kind].name);
  });

  it.each(['group', 'package'] as const)(
    '%s: a renamed draft meets a change from another device: the conflict banner',
    async (kind) => {
      const view = await places[kind].open();
      await renameTo('Mein Name');
      await settle();
      (view as { unmount: () => void }).unmount();
      // Another device changed the entries meanwhile.
      if (kind === 'group') {
        const [first] = await groupEntries(db, ids.group, DAY);
        await patchRecord(db, 'foodEntries', first!.id, { grams: 120, quantity: 1.2 });
      } else {
        const [first] = await trainingGroupEntries(db, ids.package, DAY);
        await patchRecord(db, 'exerciseEntries', first!.id, { note: 'Gerät B' });
      }
      await places[kind].open();
      expect(await screen.findByRole('button', { name: 'Neu laden' })).toBeTruthy();
      expect(await shownName()).toBe('Mein Name');
    },
  );

  it('the package name of an older draft without a name field is the package name', async () => {
    const entries = await trainingGroupEntries(db, ids.package, DAY);
    expect(packageName('Push Day', entries)).toBe('Push Day');
    expect(packageName(null, entries)).toBe('Krafttraining');
    expect(packageName('Push Day', [{ ...entries[0]!, groupName: 'Eigen' }])).toBe('Eigen');
  });
});

describe('a new record asks for its name on "Speichern"', () => {
  it('meal: "Meal speichern" names and stores it; "Abbrechen" stores nothing', async () => {
    const id = await startNewMeal(db);
    await addItemsToMealDraft(db, id, (await db.meals.get(ids.meal))!.items);
    render(<MealEditor meal={newMealPlaceholder(id)} />);
    expect(await shownName()).toBe('Neues Meal');
    const save = await screen.findByRole('button', { name: 'Speichern' });
    fireEvent.click(save);
    const dialog = await screen.findByRole('dialog', { name: 'Meal speichern' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    await settle();
    expect(await db.meals.get(id)).toBeUndefined();
    fireEvent.click(save);
    await confirmName('Bircher', 'Meal speichern', 'Meal speichern');
    await waitFor(async () => expect((await db.meals.get(id))?.name).toBe('Bircher'));
  });

  it('training: "Training speichern" names and stores it', async () => {
    const id = await startNewTraining(db);
    await addActivityToTraining(db, id, {
      typeKey: 'strength',
      typeName: 'Krafttraining',
      minutes: 30,
      intensity: 'moderate',
      note: null,
    });
    route.params = { templateId: id };
    render(<TrainingEditorPage />);
    expect(await shownName()).toBe('Neues Training');
    fireEvent.click(await screen.findByRole('button', { name: 'Speichern' }));
    await confirmName('Gym', 'Training speichern', 'Training speichern');
    await waitFor(async () => expect((await db.exerciseTemplates.get(id))?.name).toBe('Gym'));
  });

  it('own food: "Lebensmittel speichern" names and stores it', async () => {
    route.params = { id: await startNewFood(db, foodStart(null)) };
    render(<CustomFoodPage />);
    expect(await shownName()).toBe('Neues Lebensmittel');
    fireEvent.change(screen.getByLabelText('Kalorien'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await confirmName('Omas Kuchen', 'Lebensmittel speichern', 'Lebensmittel speichern');
    await waitFor(async () =>
      expect((await db.customFoods.toArray()).map((f) => f.name).sort()).toEqual([
        'Magerquark',
        'Omas Kuchen',
      ]),
    );
  });

  it('a new record renamed by the title saves at once on "Speichern"', async () => {
    const id = await startNewMeal(db);
    await addItemsToMealDraft(db, id, (await db.meals.get(ids.meal))!.items);
    render(<MealEditor meal={newMealPlaceholder(id)} />);
    await renameTo('Porridge');
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(async () => expect((await db.meals.get(id))?.name).toBe('Porridge'));
    expect(screen.queryByRole('dialog', { name: 'Meal speichern' })).toBeNull();
  });
});
