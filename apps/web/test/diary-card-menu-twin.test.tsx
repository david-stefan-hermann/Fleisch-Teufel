import { addDays, uuidv7, type FoodEntry, type ISODate } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { IconCopy, IconDelete, IconHistory, IconSaveForReuse } from '@/components/icons';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDay, type DiaryDayMeal } from '@/db/diaryMeals';
import { UserDb } from '@/db/dexie';
import { logTrainings, MAX_TRAINING_ITEMS, type TrainingToLog } from '@/db/entries';
import { saveRecord } from '@/db/write';
import { DiaryDnd } from '@/features/diary/DiaryDnd';
import { DiaryMealPage } from '@/features/diary/DiaryMealPage';
import { ExerciseCard } from '@/features/diary/ExerciseCard';
import { MealCard } from '@/features/diary/MealCard';
import { useDayExercises, useDaySuggestions } from '@/hooks/data';

/**
 * The twin test of the diary cards' ⋯ menu (plan 2026-12-tagebuch-koepfe, point 2; the owner's rule: the
 * same kind of thing looks and behaves the same, nothing built twice). The meal card, the meal page and
 * the training card open one `DiaryCardMenu`: the same items in the same order with the same icons and
 * the separator before the red delete word, "Wie gestern eintragen" only when the day before has
 * something, the same disabled states, and the same toast for the same kind of action (copy
 * `notifyCopied`, save a success after its dialog, yesterday and delete at once with undo; nothing asks
 * first). No menu on a card without its own records (an empty training card, steps only, a meal of
 * waiting analyses only).
 */

const toasts = vi.hoisted(() => ({
  plain: [] as string[],
  success: [] as string[],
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
let sessionDb: UserDb;
vi.mock('@/app/session', () => ({
  useDb: () => sessionDb,
  useFeatures: () => ({ bolus: false }),
  useSession: () => ({ db: sessionDb, sync: null }),
}));
vi.mock('@/lib/steps', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/steps')>()),
  useStepsRefreshAvailable: () => false,
}));
vi.mock('@/lib/logFlow', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/logFlow')>()),
  useRememberLogStart: () => vi.fn(),
}));
// Only the leading chip ("Wie gestern" of an empty card) of the training suggestions.
vi.mock('@/features/exercise/TrainingSuggestions', () => ({
  TrainingSuggestions: ({ leading }: { leading?: ReactNode }) => <ul>{leading}</ul>,
}));
vi.mock('@/features/diary/PendingAnalysisRow', () => ({ PendingAnalysisRow: () => null }));

const DAY = '2026-12-10' as ISODate;
const YESTERDAY = addDays(DAY, -1);

beforeEach(() => {
  sessionDb = new UserDb(`menu-twin-${uuidv7()}`);
  sessionStorage.clear();
  toasts.plain.length = 0;
  toasts.success.length = 0;
  toasts.undo.length = 0;
});
afterEach(cleanup);

async function logFood(date: ISODate, name: string, loggedAt: number) {
  await saveRecord(sessionDb, 'foodEntries', {
    id: uuidv7(),
    date,
    meal: 0,
    loggedAt,
    foodId: 'bls:X912033',
    source: 'bls',
    name,
    brand: null,
    grams: null,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: { ENERCC: 300 },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
  } satisfies Omit<FoodEntry, 'updatedAt' | 'deleted'>);
}

const sport = (typeKey: string, extra: Partial<TrainingToLog> = {}): TrainingToLog => ({
  typeKey,
  name: typeKey === 'strength' ? 'Krafttraining' : typeKey === 'stretching' ? 'Dehnen' : 'Laufen',
  minutes: 30,
  intensity: 'moderate',
  met: 6,
  weightKg: 80,
  kcal: 400,
  note: null,
  ...extra,
});

const at = (date: ISODate, hour: number) =>
  new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`).getTime();

/** The day's diary cards (meal and training) and, on `/diary-meal`, the meal page. */
function Diary() {
  const exercises = useDayExercises(DAY);
  const suggestions = useDaySuggestions(DAY);
  const meals = useDayMealsOnce();
  if (!exercises || !suggestions || !meals) return null;
  return (
    <DiaryDnd date={DAY} meals={meals}>
      {meals.map((meal) => (
        <div key={meal.id} data-testid="meal">
          <MealCard meal={meal} suggestions={suggestions.get(meal.id)} />
        </div>
      ))}
      <div data-testid="training">
        <ExerciseCard date={DAY} exercises={exercises} clipboard={null} />
      </div>
    </DiaryDnd>
  );
}

let shownMeals: DiaryDayMeal[] = [];
const useDayMealsOnce = () => shownMeals;

async function renderAt(path: string) {
  shownMeals = (await readDay(sessionDb, DAY)).filter((m) => m.entries.length + m.pending.length > 0);
  const root = createRootRoute({ component: Outlet });
  const authed = createRoute({ getParentRoute: () => root, id: 'authed', component: Outlet });
  const diary = createRoute({ getParentRoute: () => authed, path: '/', component: Diary });
  const mealPage = createRoute({
    getParentRoute: () => authed,
    path: 'diary-meal',
    validateSearch: (s: Record<string, unknown>) => ({
      date: String(s.date),
      meal: Number(s.meal),
      dm: s.dm ? String(s.dm) : undefined,
    }),
    component: DiaryMealPage,
  });
  const router = createRouter({
    routeTree: root.addChildren([authed.addChildren([diary, mealPage])]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router} />);
  if (path === '/') await screen.findByTestId('training', {}, { timeout: 5000 });
  return router;
}

/** Both days filled: a meal and trainings (a single one and a package) today and yesterday. */
async function fillDays({ yesterday = true } = {}) {
  await logFood(DAY, 'Apfel', at(DAY, 8));
  await logTrainings(sessionDb, DAY, [
    sport('running'),
    sport('strength', { group: 'p' }),
    sport('stretching', { group: 'p', minutes: 10 }),
  ]);
  if (yesterday) {
    await logFood(YESTERDAY, 'Brot', at(YESTERDAY, 8));
    // A computed one ((6 - 1) x 70 kg x 1 h) and a typed one.
    await logTrainings(sessionDb, YESTERDAY, [
      sport('running', { minutes: 60, weightKg: 70, kcal: 350 }),
      sport('stretching', { minutes: 20, kcal: 999 }),
    ]);
  }
}

async function openMenu(scope: HTMLElement, label: RegExp) {
  const trigger = await within(scope).findByRole('button', { name: label });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  return screen.findByRole('menu');
}

/** Item by item: what it is, its words, its icon (the lucide class), red or not, disabled or not. */
function anatomy(menu: HTMLElement) {
  return [...menu.children].map((el) => {
    if (el.getAttribute('role') === 'separator') return { kind: 'separator' };
    const icon = [...(el.querySelector('svg')?.classList ?? [])].find((c) => c.startsWith('lucide-'));
    return {
      kind: el.getAttribute('role'),
      text: el.textContent?.trim(),
      icon,
      red: el.getAttribute('data-variant') === 'destructive',
      disabled: el.hasAttribute('data-disabled'),
    };
  });
}

/** The words that name the card's thing differ by design; everything else is the same. */
const neutral = (items: ReturnType<typeof anatomy>) =>
  items.map((i) => ({
    ...i,
    text: i.text
      ?.replace(/Als (Meal|Training) speichern/, 'Als … speichern')
      .replace(/^(Mahlzeit|Alle Trainings) löschen$/, '… löschen'),
  }));

/** The lucide class of an icon of `components/icons.ts`. */
function lucideOf(icon: ReactElement) {
  const box = document.createElement('div');
  const root = createRoot(box);
  flushSync(() => root.render(icon));
  const name = [...(box.querySelector('svg')?.classList ?? [])].find((c) => c.startsWith('lucide-'));
  root.unmount();
  return name;
}

const mealCard = () => screen.getByTestId('meal');
const trainingCard = () => screen.getByTestId('training');

describe('one ⋯ menu for the diary cards', () => {
  it('meal card, meal page and training card: the same items, order, icons, separator and states', async () => {
    await fillDays();
    await renderAt('/');
    const meal = anatomy(await openMenu(mealCard(), /^Aktionen für /));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    const training = anatomy(await openMenu(trainingCard(), /^Aktionen für Training$/));
    expect(meal.map((i) => i.text)).toEqual([
      'Kopieren',
      'Als Meal speichern',
      'Wie gestern eintragen',
      undefined,
      'Mahlzeit löschen',
    ]);
    expect(training.map((i) => i.text)).toEqual([
      'Kopieren',
      'Als Training speichern',
      'Wie gestern eintragen',
      undefined,
      'Alle Trainings löschen',
    ]);
    expect(neutral(training)).toEqual(neutral(meal));
    // The icons of `components/icons.ts` by meaning.
    expect(meal.map((i) => i.icon)).toEqual([
      lucideOf(<IconCopy />),
      lucideOf(<IconSaveForReuse />),
      lucideOf(<IconHistory />),
      undefined,
      lucideOf(<IconDelete />),
    ]);
    expect(meal.filter((i) => i.red).map((i) => i.text)).toEqual(['Mahlzeit löschen']);
    expect(meal.every((i) => !i.disabled)).toBe(true);
    cleanup();

    const dm = shownMeals[0]!;
    await renderAt(`/diary-meal?date=${DAY}&meal=${dm.slot}&dm=${dm.id}`);
    const page = anatomy(await openMenu(document.body, /^Aktionen für /));
    expect(page).toEqual(meal);
  });

  it('"Wie gestern eintragen" only when the day before has something, in both cards', async () => {
    await fillDays({ yesterday: false });
    await renderAt('/');
    for (const [card, label] of [
      [mealCard(), /^Aktionen für /],
      [trainingCard(), /^Aktionen für Training$/],
    ] as const) {
      const menu = await openMenu(card, label);
      expect(within(menu).queryByText('Wie gestern eintragen')).toBeNull();
      expect(anatomy(menu).map((i) => i.kind)).toEqual(['menuitem', 'menuitem', 'separator', 'menuitem']);
      fireEvent.keyDown(menu, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    }
  });

  it('copy: the same plain toast „…“ kopiert, nothing asked', async () => {
    await fillDays();
    await renderAt('/');
    fireEvent.click(within(await openMenu(mealCard(), /^Aktionen für /)).getByText('Kopieren'));
    await waitFor(() => expect(toasts.plain).toHaveLength(1));
    fireEvent.click(within(await openMenu(trainingCard(), /^Aktionen für Training$/)).getByText('Kopieren'));
    await waitFor(() => expect(toasts.plain).toHaveLength(2));
    expect(toasts.plain).toEqual([`„${shownMeals[0]!.name}“ kopiert`, '„Training 10.12.2026“ kopiert']);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toasts.undo).toEqual([]);
  });

  it('save: the twin dialogs with the count line, then a success toast; the entries stay', async () => {
    await fillDays();
    await renderAt('/');
    const before = await sessionDb.exerciseEntries.toArray();

    fireEvent.click(within(await openMenu(mealCard(), /^Aktionen für /)).getByText('Als Meal speichern'));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/^1 Zutat wird/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Meal speichern' }));
    await waitFor(() => expect(toasts.success).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(
      within(await openMenu(trainingCard(), /^Aktionen für Training$/)).getByText('Als Training speichern'),
    );
    dialog = await screen.findByRole('dialog');
    // Three activities: the package taken apart.
    expect(
      within(dialog).getByText('Alle 3 Aktivitäten werden als wiederverwendbares Training gespeichert.'),
    ).toBeTruthy();
    expect((within(dialog).getByRole('textbox') as HTMLInputElement).value).toBe('Training 10.12.2026');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Training speichern' }));
    await waitFor(() => expect(toasts.success).toHaveLength(2));

    expect(toasts.success).toEqual([
      `„${shownMeals[0]!.name} 10.12.2026“ gespeichert`,
      '„Training 10.12.2026“ gespeichert',
    ]);
    const saved = (await sessionDb.exerciseTemplates.toArray()).filter((t) => !t.deleted);
    expect(saved.map((t) => [t.typeKey, ...(t.extraItems ?? []).map((i) => i.typeKey)])).toEqual([
      ['running', 'strength', 'stretching'],
    ]);
    expect(await sessionDb.exerciseEntries.toArray()).toEqual(before);
    expect(toasts.undo).toEqual([]);
  });

  it('yesterday and delete: at once with an undo toast, undo takes it back, in both cards', async () => {
    await fillDays();
    await saveRecord(sessionDb, 'weightEntries', { id: `w:${DAY}`, date: DAY, kg: 90 });
    await renderAt('/');
    const liveFood = async () =>
      (await sessionDb.foodEntries.where('date').equals(DAY).toArray()).filter((e) => !e.deleted);
    const liveTrainings = async () =>
      (await sessionDb.exerciseEntries.where('date').equals(DAY).toArray()).filter((e) => !e.deleted);

    fireEvent.click(within(await openMenu(mealCard(), /^Aktionen für /)).getByText('Wie gestern eintragen'));
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    fireEvent.click(
      within(await openMenu(trainingCard(), /^Aktionen für Training$/)).getByText('Wie gestern eintragen'),
    );
    await waitFor(() => expect(toasts.undo).toHaveLength(2));
    expect(toasts.undo.map(([m]) => m.endsWith('von gestern eingetragen'))).toEqual([true, true]);
    expect((await liveFood()).map((e) => e.name).sort()).toEqual(['Apfel', 'Brot']);
    // Computed kcal again with the weight of this day: 90 kg instead of yesterday's 70.
    const copied = await liveTrainings();
    expect(copied.find((e) => e.minutes === 60)).toMatchObject({ weightKg: 90, kcal: 450 });
    // Typed kcal stay as typed.
    expect(copied.find((e) => e.minutes === 20)).toMatchObject({ kcal: 999 });
    toasts.undo[0]![1]();
    toasts.undo[1]![1]();
    await waitFor(async () => expect(await liveFood()).toHaveLength(1));
    await waitFor(async () => expect(await liveTrainings()).toHaveLength(3));
    toasts.undo.length = 0;

    fireEvent.click(within(await openMenu(mealCard(), /^Aktionen für /)).getByText('Mahlzeit löschen'));
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    fireEvent.click(
      within(await openMenu(trainingCard(), /^Aktionen für Training$/)).getByText('Alle Trainings löschen'),
    );
    await waitFor(() => expect(toasts.undo).toHaveLength(2));
    expect(toasts.undo.map(([m]) => m)).toEqual([
      `„${shownMeals[0]!.name}“ gelöscht`,
      'Alle Trainings gelöscht',
    ]);
    expect(await liveFood()).toEqual([]);
    expect(await liveTrainings()).toEqual([]);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    toasts.undo[0]![1]();
    toasts.undo[1]![1]();
    await waitFor(async () => expect(await liveFood()).toHaveLength(1));
    await waitFor(async () => expect(await liveTrainings()).toHaveLength(3));
  });

  it(`"Als Training speichern" is disabled above ${MAX_TRAINING_ITEMS} activities`, async () => {
    await logTrainings(
      sessionDb,
      DAY,
      Array.from({ length: MAX_TRAINING_ITEMS + 1 }, () => sport('running')),
    );
    await renderAt('/');
    const items = anatomy(await openMenu(trainingCard(), /^Aktionen für Training$/));
    expect(items.find((i) => i.text === 'Als Training speichern')?.disabled).toBe(true);
    expect(items.filter((i) => i.disabled).map((i) => i.text)).toEqual(['Als Training speichern']);
  });

  it('no menu on an empty training card or one with steps only; "Wie gestern" is the chip there', async () => {
    await logTrainings(sessionDb, YESTERDAY, [sport('running')]);
    await renderAt('/');
    await within(trainingCard()).findByRole('button', { name: /^Wie gestern, / });
    expect(within(trainingCard()).queryByRole('button', { name: /^Aktionen für/ })).toBeNull();
    cleanup();

    await saveRecord(sessionDb, 'exerciseEntries', {
      id: `s:${DAY}`,
      date: DAY,
      typeKey: 'steps',
      name: 'Schritte',
      minutes: 60,
      intensity: 'light',
      met: 3,
      weightKg: 80,
      kcal: 150,
      note: null,
      loggedAt: 1,
      templateId: null,
      groupId: null,
      steps: 8000,
      distanceM: 6000,
    });
    await renderAt('/');
    await within(trainingCard()).findByRole('button', { name: /^Wie gestern, / });
    expect(within(trainingCard()).queryByRole('button', { name: /^Aktionen für/ })).toBeNull();
  });

  it('no menu on a meal of waiting analyses only', async () => {
    await renderAt('/');
    cleanup();
    shownMeals = [
      {
        id: `dm:${DAY}:0`,
        date: DAY,
        slot: 0,
        name: 'Frühstück',
        eatenAt: at(DAY, 8),
        night: false,
        entries: [],
        pending: [{ localId: 'waiting' }],
      } as unknown as DiaryDayMeal,
    ];
    const root = createRootRoute({ component: Diary });
    render(
      <RouterProvider
        router={createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) })}
      />,
    );
    await within(await screen.findByTestId('meal')).findByText('Frühstück');
    expect(within(mealCard()).queryByRole('button', { name: /^Aktionen für/ })).toBeNull();
    expect(within(mealCard()).queryByRole('link', { name: /kcal$/ })).toBeNull();
  });
});
