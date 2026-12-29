import { uuidv7, type AiAnalysisResult, type Food, type Meal } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { prepareMealTarget, readDay } from '@/db/diaryMeals';
import { logFoodEntry, logQuickEntry, saveTraining } from '@/db/entries';
import { saveRecord } from '@/db/write';
import { PhotoPage } from '@/features/ai/PhotoPage';
import { ResultEditor } from '@/features/ai/ReviewStep';
import { SportPage } from '@/features/exercise/SportPage';
import { TrainingLogEditor } from '@/features/exercise/TrainingLogEditor';
import { AddFoodPage } from '@/features/foods/AddFoodPage';
import { FoodLogPage } from '@/features/foods/FoodLogPage';
import { QuickAddPage } from '@/features/foods/QuickAddPage';
import { settledMenu } from './headMenu';
import { MealAddView } from '@/features/meals/MealAddView';
import { MealLogEditor } from '@/features/meals/MealLogEditor';

/**
 * Twins of logging (plan `2026-12-zwischenablage-pins-zielmahlzeit.md`, F, F1 to F5; owner: "the same
 * kind of thing looks and behaves the same"):
 *
 * - The diary meal a page logs into shows in its head with `HeaderMealPicker` (plan
 *   `2026-12-koepfe-ein-menue.md`, H7), left of the ⋯ or last when it is alone: the camera page (`/photo`,
 *   also its form "Eingeben"), the food search (`/add`), the food page (`/food`), "Meal eintragen" and the
 *   AI review. A pick changes the target of this log (the URL with replace, the review's draft); the
 *   search carries it on in every row's link. On `/entry` and `/quick-add` it shows the entry's meal and a
 *   pick moves the entry there on "Änderungen übernehmen". Never a "Mahlzeit" field in a card. Adding to a
 *   meal, a diary group or an analysis (`into`) involves no diary meal; trainings have none.
 * - Every footer button that logs reads exactly "Eintragen" (no kcal, no meal name): food page, "Meal
 *   eintragen", "Training eintragen", the sport page, the AI review, the camera form.
 * - Every footer button that adds to a meal, a diary group, an analysis or a training (`into`) reads
 *   exactly "Hinzufügen" (no count, no noun).
 * - Decided earlier: an emptied list keeps "Eintragen" and only disables it; a meal of 0 kcal that has
 *   parts stays loggable.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb, useSessionContext: () => ({ serverInfo: null }) }));
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
  navigations: [] as Record<string, unknown>[],
}));
vi.mock('@tanstack/react-router', () => ({
  // A link says where it goes: the target in `href`, its search params as JSON.
  Link: ({
    children,
    to,
    params,
    search,
    'aria-label': label,
  }: {
    children?: ReactNode;
    to?: string;
    params?: Record<string, string>;
    search?: unknown;
    'aria-label'?: string;
  }) => (
    <a
      href={Object.entries(params ?? {}).reduce((s, [k, v]) => s.replace(`$${k}`, v), to ?? '#')}
      aria-label={label}
      data-search={JSON.stringify(search ?? null)}
    >
      {children}
    </a>
  ),
  Navigate: () => null,
  // Applies a search update to the mocked URL, as the router does.
  useNavigate:
    () =>
    async ({ search }: { search?: unknown }) => {
      if (typeof search === 'function') route.search = search(route.search) as Record<string, unknown>;
      else if (search) route.search = search as Record<string, unknown>;
      route.navigations.push(route.search);
    },
  useParams: () => route.params,
  useSearch: () => route.search,
  useBlocker: () => ({ status: 'idle' }),
  useRouter: () => ({
    history: { length: 1, back: vi.fn(), go: vi.fn() },
    navigate: vi.fn(),
    state: { location: { pathname: '/x', state: {} } },
  }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: '/x', state: {} } }),
}));
vi.mock('@/lib/logFlow', async (orig) => ({
  ...(await orig<typeof import('@/lib/logFlow')>()),
  useReturnToDiary: () => async () => {},
}));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
vi.mock('@/features/ai/CameraStep', () => ({ CameraCapture: () => null }));
vi.mock('@/features/ai/useAiImage', () => ({ useAiImages: () => [] }));
vi.mock('@/features/ai/queue', async (orig) => ({
  ...(await orig<typeof import('@/features/ai/queue')>()),
  processQueue: async () => {},
}));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  endpoints: {
    aiStatus: () => Promise.resolve({ enabled: false }),
    aiChoices: () => Promise.resolve(),
  },
}));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, { success: () => 0, error: () => 0, undo: () => 0, dismiss: () => {} });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

const DAY = '2026-12-18';
const LIVE = { timeout: 5_000 };

let sessionDb: UserDb;
/** The two diary meals of the day: Frühstück (slot 0, 8:00) and Mittagessen (slot 1, 19:00). */
const day = { breakfast: '', lunch: '' };
const ids = { food: '', meal: '', zeroMeal: '', training: '', localId: 0 };

const egg = {
  foodId: 'bls:E',
  source: 'bls' as const,
  name: 'Ei',
  brand: null,
  grams: 60,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 60,
  per100: { ENERCC: 150 },
  nutrients: { ENERCC: 90 },
};

async function logInto(slot: number, hour: number) {
  const target = await prepareMealTarget(
    sessionDb,
    { date: DAY, meal: slot, dm: 'new' },
    Date.parse(`${DAY}T${String(hour).padStart(2, '0')}:00:00`),
  );
  await logFoodEntry(sessionDb, { ...egg, meal: slot, mealId: null, aiAnalysisId: null }, DAY, target);
}

async function saveMeal(name: string, kcal: number) {
  const id = uuidv7();
  await saveRecord(sessionDb, 'meals', {
    id,
    name,
    photoId: null,
    cookedGrams: null,
    items: [{ ...egg, name: 'Wasser', nutrients: { ENERCC: kcal } }],
  });
  return id;
}

const nudeln: Food = {
  id: 'bls:N',
  source: 'bls',
  sourceId: 'bls:N',
  name: 'Nudeln gekocht',
  nameEn: null,
  brand: null,
  group: null,
  unit: 'g',
  nutrients: { ENERCC: 150 },
  portions: [],
};
const result: AiAnalysisResult = {
  analysisId: 'a1',
  dishName: 'Nudeln',
  items: [
    {
      name: 'Nudeln',
      grams: 200,
      confidence: 'high',
      preparation: null,
      packaged: false,
      searchTerms: [],
      candidates: [{ food: nudeln, score: 1 }],
    },
  ],
  notes: null,
  model: 'claude-opus-5-5',
  usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
};
const reviewItem = async (): Promise<AiQueueItem> => (await sessionDb.aiQueue.get(ids.localId))!;

beforeEach(async () => {
  sessionDb = new UserDb(`log-target-${uuidv7()}`);
  route.params = {};
  route.search = {};
  route.navigations = [];
  await logInto(0, 8);
  await logInto(1, 19);
  const meals = await readDay(sessionDb, DAY);
  day.breakfast = meals.find((m) => m.name === 'Frühstück')!.id;
  day.lunch = meals.find((m) => m.name === 'Mittagessen')!.id;
  ids.food = uuidv7();
  await saveRecord(sessionDb, 'customFoods', {
    id: ids.food,
    name: 'Proteinriegel',
    brand: null,
    barcode: null,
    unit: 'g',
    nutrients: { ENERCC: 400 },
    portions: [{ label: 'Riegel', grams: 45 }],
  });
  ids.meal = await saveMeal('Bowl', 90);
  ids.zeroMeal = await saveMeal('Wasserglas', 0);
  ids.training = await saveTraining(sessionDb, {
    name: 'Beintag',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
    ],
  });
  ids.localId = (await sessionDb.aiQueue.add({
    createdAt: 1,
    date: DAY,
    meal: 0,
    diaryMealId: day.breakfast,
    text: '',
    status: 'done',
    result,
    draft: {
      meal: 0,
      mealName: 'Nudeln',
      savedMealId: null,
      rows: [
        {
          key: 'ai-0',
          name: 'Nudeln',
          grams: 200,
          confidence: 'high',
          candidates: [nudeln],
          foodId: 'bls:N',
        },
      ],
    },
  } as AiQueueItem)) as number;
});
afterEach(() => cleanup());

const meal = async (id: string) => (await sessionDb.meals.get(id)) as Meal;
const picker = () => screen.queryByRole('button', { name: /^Mahlzeit: / });
const footer = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[data-page-footer] button')].map((b) => ({
    text: b.textContent!.trim(),
    disabled: b.disabled,
  }));
/** The last control of the page head's title row (its right end; the search field lies below it). */
const headEnd = () => {
  const controls = document.querySelector('header h1')!.parentElement!.querySelectorAll('button, a');
  return controls[controls.length - 1];
};
const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));

/** Every page that logs into the diary (or adds to a target), as the router would show it. */
const pages = {
  photo: () => {
    route.search = { date: DAY, meal: 1, dm: day.lunch, form: true };
    return render(<PhotoPage />);
  },
  search: (search: Record<string, unknown> = {}) => {
    route.search = { date: DAY, meal: 1, dm: day.lunch, tab: 'mine', ...search };
    return render(<AddFoodPage />);
  },
  food: (search: Record<string, unknown> = {}) => {
    route.params = { foodId: ids.food };
    route.search = { date: DAY, meal: 1, dm: day.lunch, ...search };
    return render(<FoodLogPage />);
  },
  mealLog: async (id = ids.meal) =>
    render(<MealLogEditor meal={await meal(id)} date={DAY} mealIndex={1} dm={day.lunch} />),
  mealInto: async (into: Parameters<typeof MealAddView>[0]['into']) =>
    render(<MealAddView meal={await meal(ids.meal)} date={DAY} mealIndex={1} dm={day.lunch} into={into} />),
  trainingLog: async () =>
    render(
      <TrainingLogEditor template={(await sessionDb.exerciseTemplates.get(ids.training))!} date={DAY} />,
    ),
  sport: (search: Record<string, unknown> = {}) => {
    route.params = { typeKey: 'running' };
    route.search = { date: DAY, ...search };
    return render(<SportPage />);
  },
  review: async () => render(<ResultEditor item={await reviewItem()} busy={false} onClose={() => {}} />),
};

describe('the target diary meal is chosen at the right end of the head, before the pages that log', () => {
  it('camera page, search, food page, "Meal eintragen" and review: the picker in the head, left of the ⋯ or last', async () => {
    const placed: Record<string, string> = {};
    for (const [name, open] of [
      ['photo', pages.photo],
      ['search', () => pages.search()],
      ['food', () => pages.food()],
      ['mealLog', () => pages.mealLog()],
      ['review', pages.review],
    ] as const) {
      await open();
      await waitFor(() => expect(picker()).not.toBeNull(), LIVE);
      const controls = [...document.querySelector('header h1')!.parentElement!.querySelectorAll('button, a')];
      const at = controls.indexOf(picker()!);
      const after = controls[at + 1]?.getAttribute('aria-label') ?? '';
      placed[name] =
        headEnd() === picker()
          ? 'last'
          : after.startsWith('Aktionen für ') && at === controls.length - 2
            ? 'menu'
            : '?';
      // Never a "Mahlzeit" field in a card.
      expect(screen.queryByText('Mahlzeit', { exact: true })).toBeNull();
      cleanup();
    }
    expect(placed).toEqual({ photo: 'last', search: 'last', food: 'menu', mealLog: 'menu', review: 'menu' });
  });

  it('the food page of an own food and "Meal eintragen": the same ⋯ ("Bearbeiten", "Anpinnen"); an entry adds delete', async () => {
    const menuOf = async () => {
      const header = await screen.findByRole('banner');
      await waitFor(() => expect(header.querySelector('[aria-label^="Aktionen für "]')).not.toBeNull(), LIVE);
      return settledMenu(header, /^Aktionen für /);
    };
    pages.food();
    const food = await menuOf();
    cleanup();
    await pages.mealLog();
    const mealLog = await menuOf();
    cleanup();
    const egg = (await sessionDb.foodEntries.toArray())[0]!;
    route.params = { entryId: egg.id };
    route.search = {};
    render(<FoodLogPage />);
    const entry = await menuOf();
    expect(food).toEqual(mealLog);
    expect(food.map((r) => r.text)).toEqual(['Bearbeiten', 'Anpinnen']);
    // A BLS food has nothing to edit; its entry: the pin, a separator and the red delete.
    expect(entry.map((r) => r.text)).toEqual(['Anpinnen', undefined, 'Eintrag löschen']);
    expect(entry[2]!.red).toBe(true);
  });

  it('"Training eintragen" and the sport page show no picker and no "Mahlzeit" field', async () => {
    const shown: Record<string, boolean> = {};
    for (const [name, open, ready] of [
      ['trainingLog', pages.trainingLog, 'Aktivitäten'],
      ['sport', () => pages.sport(), 'Eintragen'],
    ] as const) {
      await open();
      await screen.findAllByText(ready, {}, LIVE);
      await settle();
      shown[name] =
        picker() !== null ||
        screen.queryByText('Mahlzeit', { exact: true }) !== null ||
        screen.queryByRole('combobox') !== null;
      cleanup();
    }
    expect(shown).toEqual({ trainingLog: false, sport: false });
  });

  it('adding to a meal, a group or an analysis (`into`) has no picker; the search is then "Zutat hinzufügen"', async () => {
    pages.search({ into: `meal:${ids.meal}` });
    await screen.findByRole('heading', { level: 1, name: 'Zutat hinzufügen' });
    await screen.findByText('Proteinriegel', {}, LIVE);
    expect(picker()).toBeNull();
    cleanup();
    pages.food({ into: `group:${uuidv7()}` });
    await screen.findByText('Proteinriegel', {}, LIVE);
    expect(picker()).toBeNull();
    cleanup();
    await pages.mealInto({ kind: 'ai', localId: ids.localId });
    await screen.findByText('Zutaten');
    expect(picker()).toBeNull();
  });

  it('the search is titled "Suchen"; coming from the "+" of a diary meal its picker shows that meal', async () => {
    pages.search();
    expect(await screen.findByRole('heading', { level: 1, name: 'Suchen' })).toBeTruthy();
    await waitFor(
      () => expect(picker()?.getAttribute('aria-label')).toBe('Mahlzeit: Mittagessen, 19:00'),
      LIVE,
    );
  });

  it('the search shows the picker on every way into it: dm new, a meal id, a stale id, another day, none (H7)', async () => {
    const shown: Record<string, string | null> = {};
    for (const [name, dm] of [
      ['new', 'new'],
      ['meal', day.lunch],
      ['stale', 'gibt-es-nicht'],
      ['otherDay', 'dm_2026-01-01_1'],
      ['none', undefined],
    ] as const) {
      pages.search({ dm });
      await waitFor(() => expect(picker()).not.toBeNull(), LIVE);
      shown[name] = picker()!.getAttribute('aria-label');
      cleanup();
    }
    expect(shown).toEqual({
      new: 'Mahlzeit: Abendessen, Neu',
      meal: 'Mahlzeit: Mittagessen, 19:00',
      stale: expect.stringMatching(/^Mahlzeit: /),
      otherDay: expect.stringMatching(/^Mahlzeit: /),
      none: expect.stringMatching(/^Mahlzeit: /),
    });
  });

  it('a pick on the search goes into its URL, and every row links on with it', async () => {
    const { rerender } = pages.search();
    await waitFor(() => expect(picker()).not.toBeNull(), LIVE);
    const rowSearch = (name: string) =>
      JSON.parse(
        within(screen.getAllByRole('list').find((l) => within(l).queryByText(name))!)
          .getByText(name)
          .closest('a')!
          .getAttribute('data-search')!,
      ) as Record<string, unknown>;
    await screen.findByText('Proteinriegel', {}, LIVE);
    expect(rowSearch('Proteinriegel')).toMatchObject({ meal: 1, dm: day.lunch });

    fireEvent.pointerDown(picker()!, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: /^Frühstück/ }));
    await waitFor(() => expect(route.navigations).toHaveLength(1));
    expect(route.search).toMatchObject({ date: DAY, meal: 0, dm: day.breakfast, tab: 'mine' });
    rerender(<AddFoodPage />);
    await waitFor(() => expect(picker()?.getAttribute('aria-label')).toMatch(/^Mahlzeit: Frühstück/), LIVE);
    expect(rowSearch('Proteinriegel')).toMatchObject({ meal: 0, dm: day.breakfast });
    // The saved meal leads to "Meal eintragen" with the same target.
    expect(screen.getByText('Bowl').closest('a')!.getAttribute('href')).toBe(`/meals/${ids.meal}`);
    expect(rowSearch('Bowl')).toMatchObject({ meal: 0, dm: day.breakfast });
  });
});

describe('the pages behind the picker log into the meal of their URL', () => {
  const inMeal = async (dm: string) =>
    (await sessionDb.foodEntries.toArray())
      .filter((e) => !e.deleted && e.diaryMealId === dm)
      .map((e) => e.name);

  it('the food page', async () => {
    pages.food();
    fireEvent.click(await screen.findByRole('button', { name: 'Eintragen' }, LIVE));
    await waitFor(async () => expect(await inMeal(day.lunch)).toEqual(['Ei', 'Proteinriegel']));
  });

  /** Picks a meal in the head's picker by the start of its name. */
  async function pick(name: RegExp) {
    await waitFor(() => expect(picker()).not.toBeNull(), LIVE);
    fireEvent.pointerDown(picker()!, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name }));
  }

  it('the food page and "Meal eintragen": a pick in the head goes into the URL and logs there', async () => {
    const { rerender } = pages.food();
    await pick(/^Frühstück/);
    await waitFor(() => expect(route.navigations).toHaveLength(1));
    expect(route.search).toMatchObject({ date: DAY, meal: 0, dm: day.breakfast });
    rerender(<FoodLogPage />);
    await waitFor(() => expect(picker()?.getAttribute('aria-label')).toMatch(/^Mahlzeit: Frühstück/), LIVE);
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }));
    await waitFor(async () => expect(await inMeal(day.breakfast)).toEqual(['Ei', 'Proteinriegel']));
    cleanup();

    route.search = { date: DAY, meal: 1, dm: day.lunch };
    route.navigations = [];
    await pages.mealLog();
    await pick(/^Frühstück/);
    await waitFor(() => expect(route.navigations).toHaveLength(1));
    expect(route.search).toMatchObject({ meal: 0, dm: day.breakfast });
  });

  it('the food page: a name picked for a new meal goes into the URL (`mn`) and the meal gets it', async () => {
    const { rerender } = pages.food();
    // The day has Frühstück and Mittagessen: "Snacks" is a name for a new meal.
    await pick(/^Snacks/);
    await waitFor(() => expect(route.navigations).toHaveLength(1));
    expect(route.search).toMatchObject({ date: DAY, dm: 'new', mn: 'Snacks' });
    rerender(<FoodLogPage />);
    await waitFor(() => expect(picker()?.getAttribute('aria-label')).toBe('Mahlzeit: Snacks, Neu'), LIVE);
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }));
    await waitFor(async () =>
      expect((await readDay(sessionDb, DAY)).map((m) => m.name)).toEqual([
        'Frühstück',
        'Snacks',
        'Mittagessen',
      ]),
    );
  });

  it('`/entry` and `/quick-add`: the entry\'s meal in the head, a pick moves it on "Änderungen übernehmen"', async () => {
    const egg = (await sessionDb.foodEntries.toArray()).find((e) => e.diaryMealId === day.lunch)!;
    route.params = { entryId: egg.id };
    route.search = {};
    render(<FoodLogPage />);
    await waitFor(
      () => expect(picker()?.getAttribute('aria-label')).toBe('Mahlzeit: Mittagessen, 19:00'),
      LIVE,
    );
    await pick(/^Frühstück/);
    // Nothing moves before "Änderungen übernehmen"; the URL stays.
    await waitFor(() => expect(picker()?.getAttribute('aria-label')).toMatch(/^Mahlzeit: Frühstück/), LIVE);
    expect(route.navigations).toEqual([]);
    expect((await sessionDb.foodEntries.get(egg.id))!.diaryMealId).toBe(day.lunch);
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(async () =>
      expect((await sessionDb.foodEntries.get(egg.id))!.diaryMealId).toBe(day.breakfast),
    );
    expect((await sessionDb.foodEntries.get(egg.id))!.meal).toBe(0);
    cleanup();

    const target = await prepareMealTarget(sessionDb, { date: DAY, meal: 1, dm: day.lunch });
    const quick = await logQuickEntry(
      sessionDb,
      DAY,
      { meal: 1, text: 'Kaffee', kcal: 40, proteinG: null, carbsG: null, fatG: null },
      target,
    );
    route.search = { entryId: quick };
    render(<QuickAddPage />);
    await waitFor(
      () => expect(picker()?.getAttribute('aria-label')).toBe('Mahlzeit: Mittagessen, 19:00'),
      LIVE,
    );
    await pick(/^Frühstück/);
    await waitFor(() => expect(picker()?.getAttribute('aria-label')).toMatch(/^Mahlzeit: Frühstück/), LIVE);
    expect((await sessionDb.foodEntries.get(quick))!.diaryMealId).toBe(day.lunch);
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' }));
    await waitFor(async () =>
      expect((await sessionDb.foodEntries.get(quick))!.diaryMealId).toBe(day.breakfast),
    );
    // The values stay as typed.
    expect((await sessionDb.foodEntries.get(quick))!.nutrients).toMatchObject({ ENERCC: 40 });
  });

  it('`/entry` and `/quick-add` of a part of a group show no picker: a group moves only as a whole', async () => {
    const egg = (await sessionDb.foodEntries.toArray()).find((e) => e.diaryMealId === day.lunch)!;
    await sessionDb.foodEntries.update(egg.id, { groupId: 'g1', groupName: 'Bowl' });
    route.params = { entryId: egg.id };
    route.search = {};
    render(<FoodLogPage />);
    await screen.findByRole('button', { name: 'Änderungen übernehmen' }, LIVE);
    await screen.findByRole('button', { name: /^Aktionen für / }, LIVE);
    // The picker of a loose entry shows once the day's meals are read; give that read its time.
    await new Promise((r) => setTimeout(r, 400));
    expect(picker()).toBeNull();
    cleanup();

    const target = await prepareMealTarget(sessionDb, { date: DAY, meal: 1, dm: day.lunch });
    const quick = await logQuickEntry(
      sessionDb,
      DAY,
      { meal: 1, text: 'Kaffee', kcal: 40, proteinG: null, carbsG: null, fatG: null },
      target,
    );
    await sessionDb.foodEntries.update(quick, { groupId: 'g1', groupName: 'Bowl' });
    route.search = { entryId: quick };
    render(<QuickAddPage />);
    await screen.findByRole('button', { name: /^Aktionen für / }, LIVE);
    // The picker of a loose entry shows once the day's meals are read; give that read its time.
    await new Promise((r) => setTimeout(r, 400));
    expect(picker()).toBeNull();
  });

  it('"Meal eintragen"', async () => {
    await pages.mealLog();
    fireEvent.click(await screen.findByRole('button', { name: 'Eintragen' }));
    await waitFor(async () => expect(await inMeal(day.lunch)).toEqual(['Ei', 'Wasser']));
  });

  it('the AI review, after a pick in its head', async () => {
    await pages.review();
    await waitFor(() => expect(picker()?.getAttribute('aria-label')).toMatch(/^Mahlzeit: Frühstück/), LIVE);
    fireEvent.pointerDown(picker()!, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: /^Mittagessen/ }));
    await waitFor(async () => expect((await reviewItem()).draft?.diaryMealId).toBe(day.lunch));
    await waitFor(() => expect(picker()?.getAttribute('aria-label')).toMatch(/^Mahlzeit: Mittagessen/), LIVE);
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }));
    await waitFor(async () => expect(await inMeal(day.lunch)).toEqual(['Ei', 'Nudeln gekocht']));
  });
});

describe('footer words: "Eintragen" for every log, "Hinzufügen" for every `into`', () => {
  it('every footer that logs reads exactly "Eintragen"', async () => {
    const labels: Record<string, string[]> = {};
    for (const [name, open, ready] of [
      ['food page', () => pages.food(), 'Proteinriegel'],
      ['Meal eintragen', () => pages.mealLog(), 'Zutat hinzufügen'],
      ['Training eintragen', pages.trainingLog, 'Aktivitäten'],
      ['sport page', () => pages.sport(), 'Laufen / Joggen'],
      ['AI review', pages.review, 'Summe'],
      ['camera form', pages.photo, 'Was hast du gegessen?'],
    ] as const) {
      await open();
      await screen.findAllByText(ready, {}, LIVE);
      labels[name] = footer().map((b) => b.text);
      cleanup();
    }
    expect(labels).toEqual({
      'food page': ['Eintragen'],
      'Meal eintragen': ['Eintragen'],
      'Training eintragen': ['Eintragen'],
      'sport page': ['Eintragen'],
      'AI review': ['Eintragen'],
      'camera form': ['Eintragen'],
    });
  });

  it('every footer that adds to a meal, a group, an analysis or a training reads exactly "Hinzufügen"', async () => {
    const labels: Record<string, string[]> = {};
    for (const [name, open, ready] of [
      ['food page into meal', () => pages.food({ into: `meal:${ids.meal}` }), 'Proteinriegel'],
      ['food page into group', () => pages.food({ into: `group:${uuidv7()}` }), 'Proteinriegel'],
      ['food page into analysis', () => pages.food({ into: `ai:${ids.localId}` }), 'Proteinriegel'],
      ['meal into meal', () => pages.mealInto({ kind: 'meal', mealId: ids.zeroMeal }), 'Zutaten'],
      ['meal into group', () => pages.mealInto({ kind: 'group', groupId: uuidv7() }), 'Zutaten'],
      ['meal into analysis', () => pages.mealInto({ kind: 'ai', localId: ids.localId }), 'Zutaten'],
      ['sport into training', () => pages.sport({ into: `training:${ids.training}` }), 'Laufen / Joggen'],
      [
        'sport into logged training',
        () => pages.sport({ into: `tlog:${ids.training}:${uuidv7()}` }),
        'Laufen / Joggen',
      ],
      ['sport into package', () => pages.sport({ into: `tgroup:${uuidv7()}` }), 'Laufen / Joggen'],
    ] as const) {
      await open();
      await screen.findAllByText(ready, {}, LIVE);
      labels[name] = footer().map((b) => b.text);
      cleanup();
    }
    expect(Object.values(labels).every((l) => l.length === 1 && l[0] === 'Hinzufügen')).toBe(true);
    expect(Object.keys(labels)).toHaveLength(9);
  });

  it('an emptied "Meal eintragen" keeps "Eintragen", disabled; a meal of 0 kcal with parts stays loggable', async () => {
    await pages.mealLog(ids.zeroMeal);
    await screen.findByText('Zutat hinzufügen');
    expect(footer()).toEqual([{ text: 'Eintragen', disabled: false }]);
    fireEvent.click(screen.getByRole('button', { name: 'Wasser entfernen' }));
    await waitFor(() => expect(footer()).toEqual([{ text: 'Eintragen', disabled: true }]));
  });
});
