import { uuidv7, type AiAnalysisResult, type Food } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { prepareMealTarget, readDay } from '@/db/diaryMeals';
import { logFoodEntry, saveTraining } from '@/db/entries';
import { saveRecord } from '@/db/write';
import { PhotoPage } from '@/features/ai/PhotoPage';
import { ResultEditor } from '@/features/ai/ReviewStep';
import { SportPage } from '@/features/exercise/SportPage';
import { TrainingLogEditor } from '@/features/exercise/TrainingLogEditor';
import { AddFoodPage } from '@/features/foods/AddFoodPage';
import { FoodLogPage } from '@/features/foods/FoodLogPage';
import { MealLogEditor } from '@/features/meals/MealLogEditor';

/**
 * Every way of logging says "„X“ eingetragen" (without kcal) with "Rückgängig", which takes back exactly
 * the entries of that log (`lib/notifyLogged.ts`).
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
const toasts = vi.hoisted(() => ({ undo: [] as { message: string; onUndo: () => void }[] }));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: (message: string, onUndo: () => void) => void toasts.undo.push({ message, onUndo }),
    dismiss: () => {},
  });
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

beforeEach(async () => {
  sessionDb = new UserDb(`logged-undo-${uuidv7()}`);
  route.params = {};
  route.search = {};
  route.navigations = [];
  toasts.undo.length = 0;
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

const meal = async (id: string) => (await sessionDb.meals.get(id))!;
const footerButton = () => document.querySelector<HTMLButtonElement>('[data-page-footer] button')!;
const live = async () =>
  [...(await sessionDb.foodEntries.toArray()), ...(await sessionDb.exerciseEntries.toArray())]
    .filter((e) => !e.deleted)
    .map((e) => e.id)
    .sort();

const press = async () => {
  await waitFor(() => expect(footerButton().disabled).toBe(false), LIVE);
  await act(async () => fireEvent.click(footerButton()));
};

/** Logs through `open`, checks the toast and takes it back: the diary is as before. */
async function logsAndTakesBack(open: () => Promise<unknown>, message: string | RegExp) {
  const before = await live();
  await open();
  await waitFor(() => expect(toasts.undo).toHaveLength(1), LIVE);
  expect(toasts.undo[0]!.message).toMatch(message);
  expect((await live()).length).toBeGreaterThan(before.length);
  await act(async () => toasts.undo[0]!.onUndo());
  await waitFor(async () => expect(await live()).toEqual(before), LIVE);
}

describe('logging from a page: „X“ eingetragen, and "Rückgängig" takes exactly it back', () => {
  it('the food page', () =>
    logsAndTakesBack(async () => {
      route.params = { foodId: ids.food };
      route.search = { date: DAY, meal: 1, dm: day.lunch };
      render(<FoodLogPage />);
      await press();
    }, /^„Proteinriegel“ eingetragen$/));

  it('"Meal eintragen", also into a new meal: that one is empty again', async () => {
    await logsAndTakesBack(async () => {
      render(<MealLogEditor meal={await meal(ids.meal)} date={DAY} mealIndex={2} dm="new" />);
      await press();
    }, /^„Bowl“ eingetragen$/);
    expect((await readDay(sessionDb, DAY)).map((m) => m.name)).toEqual(['Frühstück', 'Mittagessen']);
  });

  it('"Training eintragen"', () =>
    logsAndTakesBack(async () => {
      render(
        <TrainingLogEditor template={(await sessionDb.exerciseTemplates.get(ids.training))!} date={DAY} />,
      );
      await press();
    }, /^„Beintag“ eingetragen$/));

  it('the sport page', () =>
    logsAndTakesBack(async () => {
      route.params = { typeKey: 'running' };
      route.search = { date: DAY };
      render(<SportPage />);
      await press();
    }, /^„[^“]+“ eingetragen$/));

  it('the quick entry of the camera page', () =>
    logsAndTakesBack(async () => {
      route.search = { date: DAY, meal: 1, dm: day.lunch, form: true };
      render(<PhotoPage />);
      const kcal = await screen.findByLabelText('Kalorien', {}, LIVE);
      fireEvent.change(kcal, { target: { value: '950' } });
      fireEvent.blur(kcal);
      await press();
    }, /^950 kcal eingetragen$/));

  it('"+" in the search: the same words and way back', () =>
    logsAndTakesBack(async () => {
      route.search = { date: DAY, meal: 1, dm: day.lunch, tab: 'recent' };
      render(<AddFoodPage />);
      const plus = await screen.findByRole('button', { name: 'Ei mit gleicher Menge eintragen' }, LIVE);
      await act(async () => fireEvent.click(plus));
    }, /^„Ei“ eingetragen$/));

  it('the AI review', () =>
    logsAndTakesBack(async () => {
      const item = (await sessionDb.aiQueue.get(ids.localId))!;
      render(<ResultEditor item={item} busy={false} onClose={() => {}} />);
      await press();
    }, /^„Nudeln“ eingetragen$/));

  it('the AI review of replaced entries: they come back', async () => {
    const [old] = await live();
    await sessionDb.aiQueue.update(ids.localId, { replaces: [old!] });
    const before = await live();
    render(
      <ResultEditor item={(await sessionDb.aiQueue.get(ids.localId))!} busy={false} onClose={() => {}} />,
    );
    await press();
    await waitFor(() => expect(toasts.undo).toHaveLength(1), LIVE);
    expect(await live()).not.toContain(old);
    await act(async () => toasts.undo[0]!.onUndo());
    await waitFor(async () => expect(await live()).toEqual(before), LIVE);
  });

  it('an analysis logged by itself', () =>
    logsAndTakesBack(async () => {
      await sessionDb.aiQueue.update(ids.localId, { deferred: true });
      const queue = await vi.importActual<typeof import('@/features/ai/queue')>('@/features/ai/queue');
      await queue.processQueue(sessionDb);
    }, /^„Nudeln“ analysiert und eingetragen$/));
});
