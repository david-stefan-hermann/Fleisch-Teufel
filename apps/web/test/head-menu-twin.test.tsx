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
import { anatomy, closeMenu, lucideOf, openMenu } from './headMenu';
import type { ReactNode } from 'react';
import { IconAdd, IconCopy, IconDelete, IconHistory, IconPaste, IconSaveForReuse } from '@/components/icons';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyToClipboard, copyTrainingToClipboard, foodClipboard, trainingClipboard } from '@/db/clipboard';
import { readDay, type DiaryDayMeal } from '@/db/diaryMeals';
import { UserDb } from '@/db/dexie';
import { logTrainings, MAX_TRAINING_ITEMS, type TrainingToLog } from '@/db/entries';
import { saveRecord } from '@/db/write';
import { DiaryDnd } from '@/features/diary/DiaryDnd';
import { DiaryMealPage } from '@/features/diary/DiaryMealPage';
import { ExerciseCard } from '@/features/diary/ExerciseCard';
import { MealCard } from '@/features/diary/MealCard';
import { useClipboard, useDayExercises, useDaySuggestions } from '@/hooks/data';

/**
 * The twin test of the diary heads' one ⋯ (plan 2026-12-koepfe-ein-menue, H1; the owner's rule: the same
 * kind of thing looks and behaves the same, nothing built twice). The meal card, the meal page and the
 * training card open one `HeadMenu` with the items in its kind order: add first ("Essen eintragen" /
 * "Training eintragen", a link to the page the "+" opened), "Wie gestern eintragen" (only while the card
 * has records and the day before has something), „„…“ einfügen“ (only while the clipboard holds what the
 * card takes), copy, save, a separator and the red delete word. The same icon per kind, the same disabled
 * and hidden states, the same toast for the same kind of action (copy `notifyCopied`, save a success after
 * its dialog, yesterday, paste and delete at once with undo; nothing asks first). The menu is always there
 * (H1-a): a card without records (an empty training card, steps only, a meal of waiting analyses only, an
 * emptied meal page) holds add and paste only.
 *
 * Left different, with the reason: the words that name the card's thing ("Essen" / "Training", "Meal" /
 * "Training", "Mahlzeit löschen" / "Alle Trainings löschen") and the paste toast's target (a meal names
 * its meal, the training card is the one place of the day: „„…“ eingetragen“).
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
// The days whose trainings a card has read. The training card reads yesterday's after it shows, so its
// "Wie gestern eintragen" comes later than the card, and no item at all says whether it was read.
const answered = vi.hoisted(() => new Set<string>());
vi.mock('@/hooks/data', async (orig) => {
  const real = await orig<typeof import('@/hooks/data')>();
  const useDayExercises = (date: ISODate) => {
    const result = real.useDayExercises(date);
    if (result) answered.add(date);
    return result;
  };
  return { ...real, useDayExercises };
});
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
  const clipboard = useClipboard();
  const meals = useDayMealsOnce();
  if (!exercises || !suggestions || !meals || clipboard === undefined) return null;
  return (
    <DiaryDnd date={DAY} meals={meals}>
      {meals.map((meal) => (
        <div key={meal.id} data-testid="meal">
          <MealCard meal={meal} suggestions={suggestions.get(meal.id)} clipboard={foodClipboard(clipboard)} />
        </div>
      ))}
      <div data-testid="training">
        <ExerciseCard date={DAY} exercises={exercises} clipboard={trainingClipboard(clipboard)} />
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
  answered.clear();
  render(<RouterProvider router={router} />);
  if (path === '/') await waitFor(() => expect(answered).toContain(YESTERDAY));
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

/** The words that name the card's thing differ by design; everything else is the same. */
const neutral = (items: ReturnType<typeof anatomy>) =>
  items.map((i) => ({
    ...i,
    text: i.text
      ?.replace(/^(Essen|Training) eintragen$/, '… eintragen')
      .replace(/^„.*“ einfügen$/, '„…“ einfügen')
      .replace(/Als (Meal|Training) speichern/, 'Als … speichern')
      .replace(/^(Mahlzeit|Alle Trainings) löschen$/, '… löschen'),
  }));

const mealCard = () => screen.getByTestId('meal');
const trainingCard = () => screen.getByTestId('training');

const MEAL_MENU = /^Aktionen für (?!Training$)/;
const TRAINING_MENU = /^Aktionen für Training$/;

/** Copies the day's first food entry (a single row, swipe right). */
async function copyFood() {
  const [e] = (await sessionDb.foodEntries.where('date').equals(DAY).toArray()).filter((x) => !x.deleted);
  await copyToClipboard(sessionDb, 'entry', e!.name, [e!]);
  return e!.name;
}

/** Copies the day's first training (a single row, swipe right). */
async function copyTraining() {
  const [e] = (await sessionDb.exerciseEntries.where('date').equals(DAY).sortBy('loggedAt')).filter(
    (x) => !x.deleted && !x.groupId,
  );
  await copyTrainingToClipboard(sessionDb, 'Laufen', [e!]);
  return 'Laufen';
}

describe('one ⋯ for the diary heads', () => {
  it('meal card, meal page and training card: the same items, order, icons, separator and states', async () => {
    await fillDays();
    await renderAt('/');
    const meal = anatomy(await openMenu(mealCard(), MEAL_MENU));
    await closeMenu();
    const training = anatomy(await openMenu(trainingCard(), TRAINING_MENU));
    expect(meal.map((i) => i.text)).toEqual([
      'Essen eintragen',
      'Wie gestern eintragen',
      'Kopieren',
      'Als Meal speichern',
      undefined,
      'Mahlzeit löschen',
    ]);
    expect(training.map((i) => i.text)).toEqual([
      'Training eintragen',
      'Wie gestern eintragen',
      'Kopieren',
      'Als Training speichern',
      undefined,
      'Alle Trainings löschen',
    ]);
    expect(neutral(training)).toEqual(neutral(meal));
    // The icons of `components/icons.ts` by kind.
    expect(meal.map((i) => i.icon)).toEqual([
      lucideOf(<IconAdd />),
      lucideOf(<IconHistory />),
      lucideOf(<IconCopy />),
      lucideOf(<IconSaveForReuse />),
      undefined,
      lucideOf(<IconDelete />),
    ]);
    expect(meal.filter((i) => i.red).map((i) => i.text)).toEqual(['Mahlzeit löschen']);
    expect(meal.every((i) => !i.disabled)).toBe(true);
    cleanup();

    const dm = shownMeals[0]!;
    await renderAt(`/diary-meal?date=${DAY}&meal=${dm.slot}&dm=${dm.id}`);
    await openMenu(document.body, MEAL_MENU);
    // The page reads yesterday's meal after its rows; the open menu takes it over.
    await waitFor(() => expect(anatomy(screen.getByRole('menu'))).toEqual(meal));
  });

  it('add first: a link to the page the "+" opened, for this meal or this day', async () => {
    await fillDays();
    await renderAt('/');
    const dm = shownMeals[0]!;
    const mealAdd = within(await openMenu(mealCard(), MEAL_MENU)).getAllByRole('menuitem')[0]!;
    expect(mealAdd.tagName).toBe('A');
    expect(mealAdd.getAttribute('href')).toBe(
      `/photo?date=${DAY}&meal=${dm.slot}&dm=${encodeURIComponent(dm.id)}`,
    );
    await closeMenu();
    const trainingAdd = within(await openMenu(trainingCard(), TRAINING_MENU)).getAllByRole('menuitem')[0]!;
    expect(trainingAdd.tagName).toBe('A');
    expect(trainingAdd.getAttribute('href')).toBe(`/exercise?date=${DAY}`);
    await closeMenu();
    cleanup();

    await renderAt(`/diary-meal?date=${DAY}&meal=${dm.slot}&dm=${dm.id}`);
    const pageAdd = within(await openMenu(document.body, MEAL_MENU)).getAllByRole('menuitem')[0]!;
    expect(pageAdd.getAttribute('href')).toBe(mealAdd.getAttribute('href'));
  });

  it('"Wie gestern eintragen" only when the day before has something, in both cards', async () => {
    await fillDays({ yesterday: false });
    await renderAt('/');
    for (const [card, label] of [
      [mealCard(), MEAL_MENU],
      [trainingCard(), TRAINING_MENU],
    ] as const) {
      const menu = await openMenu(card, label);
      expect(within(menu).queryByText('Wie gestern eintragen')).toBeNull();
      expect(anatomy(menu).map((i) => i.kind)).toEqual([
        'menuitem',
        'menuitem',
        'menuitem',
        'separator',
        'menuitem',
      ]);
      await closeMenu();
    }
  });

  it('paste: hidden while nothing fits, the same item where it fits, at once with undo', async () => {
    await fillDays();
    await renderAt('/');
    const pasteOf = async (card: HTMLElement, label: RegExp) => {
      const items = anatomy(await openMenu(card, label));
      await closeMenu();
      return items.filter((i) => i.text?.endsWith('einfügen'));
    };
    expect(await pasteOf(mealCard(), MEAL_MENU)).toEqual([]);
    expect(await pasteOf(trainingCard(), TRAINING_MENU)).toEqual([]);

    // Food copied: only the meal takes it, third after add and yesterday.
    const food = await copyFood();
    await waitFor(async () => expect(await pasteOf(mealCard(), MEAL_MENU)).toHaveLength(1));
    const mealPaste = (await pasteOf(mealCard(), MEAL_MENU))[0]!;
    expect(mealPaste).toMatchObject({
      text: `„${food}“ einfügen`,
      icon: lucideOf(<IconPaste />),
      red: false,
    });
    expect(await pasteOf(trainingCard(), TRAINING_MENU)).toEqual([]);
    const mealItems = anatomy(await openMenu(mealCard(), MEAL_MENU));
    expect(mealItems.findIndex((i) => i.text === mealPaste.text)).toBe(2);
    fireEvent.click(within(screen.getByRole('menu')).getByText(`„${food}“ einfügen`));
    await waitFor(() => expect(toasts.undo).toHaveLength(1));

    // Trainings copied: only the training card takes them, at the same place.
    const sport = await copyTraining();
    await waitFor(async () => expect(await pasteOf(trainingCard(), TRAINING_MENU)).toHaveLength(1));
    expect(await pasteOf(mealCard(), MEAL_MENU)).toEqual([]);
    const trainingItems = anatomy(await openMenu(trainingCard(), TRAINING_MENU));
    expect(neutral(trainingItems)).toEqual(neutral(mealItems));
    fireEvent.click(within(screen.getByRole('menu')).getByText(`„${sport}“ einfügen`));
    await waitFor(() => expect(toasts.undo).toHaveLength(2));

    expect(toasts.undo.map(([m]) => m)).toEqual([
      `„${food}“ in ${shownMeals[0]!.name} eingetragen`,
      `„${sport}“ eingetragen`,
    ]);
    const live = async () => ({
      food: (await sessionDb.foodEntries.where('date').equals(DAY).toArray()).filter((e) => !e.deleted)
        .length,
      trainings: (await sessionDb.exerciseEntries.where('date').equals(DAY).toArray()).filter(
        (e) => !e.deleted,
      ).length,
    });
    expect(await live()).toEqual({ food: 2, trainings: 4 });
    toasts.undo[0]![1]();
    toasts.undo[1]![1]();
    await waitFor(async () => expect(await live()).toEqual({ food: 1, trainings: 3 }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the meal page pastes like the meal card', async () => {
    await fillDays();
    const food = await copyFood();
    const dm = shownMeals[0] ?? (await readDay(sessionDb, DAY))[0]!;
    await renderAt(`/diary-meal?date=${DAY}&meal=${dm.slot}&dm=${dm.id}`);
    const menu = await openMenu(document.body, MEAL_MENU);
    await waitFor(() => expect(within(menu).getByText(`„${food}“ einfügen`)).toBeTruthy());
    fireEvent.click(within(menu).getByText(`„${food}“ einfügen`));
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    expect(toasts.undo[0]![0]).toBe(`„${food}“ in ${dm.name} eingetragen`);
  });

  it('copy: the same plain toast „…“ kopiert, nothing asked', async () => {
    await fillDays();
    await renderAt('/');
    fireEvent.click(within(await openMenu(mealCard(), MEAL_MENU)).getByText('Kopieren'));
    await waitFor(() => expect(toasts.plain).toHaveLength(1));
    fireEvent.click(within(await openMenu(trainingCard(), TRAINING_MENU)).getByText('Kopieren'));
    await waitFor(() => expect(toasts.plain).toHaveLength(2));
    expect(toasts.plain).toEqual([`„${shownMeals[0]!.name}“ kopiert`, '„Training 10.12.2026“ kopiert']);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toasts.undo).toEqual([]);
  });

  it('save: the twin name dialogs (name only, no sentence), then a success toast; the entries stay', async () => {
    await fillDays();
    await renderAt('/');
    const before = await sessionDb.exerciseEntries.toArray();

    fireEvent.click(within(await openMenu(mealCard(), MEAL_MENU)).getByText('Als Meal speichern'));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText(/wird|werden/)).toBeNull();
    expect((within(dialog).getByRole('textbox') as HTMLInputElement).value).toBe(
      `${shownMeals[0]!.name} 10.12.2026`,
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Meal speichern' }));
    await waitFor(() => expect(toasts.success).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(
      within(await openMenu(trainingCard(), TRAINING_MENU)).getByText('Als Training speichern'),
    );
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText(/wird|werden/)).toBeNull();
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

    fireEvent.click(within(await openMenu(mealCard(), MEAL_MENU)).getByText('Wie gestern eintragen'));
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    fireEvent.click(within(await openMenu(trainingCard(), TRAINING_MENU)).getByText('Wie gestern eintragen'));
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
    // "Alle Trainings löschen" takes what the card shows: its single training and its package again.
    await waitFor(() => expect(trainingCard().querySelectorAll('[data-row]')).toHaveLength(2));
    toasts.undo.length = 0;

    fireEvent.click(within(await openMenu(mealCard(), MEAL_MENU)).getByText('Mahlzeit löschen'));
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    fireEvent.click(
      within(await openMenu(trainingCard(), TRAINING_MENU)).getByText('Alle Trainings löschen'),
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
    const items = anatomy(await openMenu(trainingCard(), TRAINING_MENU));
    expect(items.find((i) => i.text === 'Als Training speichern')?.disabled).toBe(true);
    expect(items.filter((i) => i.disabled).map((i) => i.text)).toEqual(['Als Training speichern']);
  });

  it('an empty training card and one with steps only: the menu with add alone, "Wie gestern" the chip', async () => {
    await logTrainings(sessionDb, YESTERDAY, [sport('running')]);
    await renderAt('/');
    await within(trainingCard()).findByRole('button', { name: /^Wie gestern, / });
    expect(anatomy(await openMenu(trainingCard(), TRAINING_MENU)).map((i) => i.text)).toEqual([
      'Training eintragen',
    ]);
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
      groupName: null,
      photoIds: null,
      steps: 8000,
      distanceM: 6000,
    });
    await renderAt('/');
    await within(trainingCard()).findByRole('button', { name: /^Wie gestern, / });
    expect(anatomy(await openMenu(trainingCard(), TRAINING_MENU)).map((i) => i.text)).toEqual([
      'Training eintragen',
    ]);
  });

  it('a meal of waiting analyses only: the menu with add alone, no link to a meal page', async () => {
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
    expect(anatomy(await openMenu(mealCard(), MEAL_MENU)).map((i) => i.text)).toEqual(['Essen eintragen']);
    expect(within(mealCard()).queryByRole('link', { name: /kcal$/ })).toBeNull();
  });

  it('an emptied meal page: the menu with add alone, like an empty card', async () => {
    await fillDays();
    const dm = (await readDay(sessionDb, DAY))[0]!;
    await renderAt(`/diary-meal?date=${DAY}&meal=${dm.slot}&dm=${dm.id}`);
    await openMenu(document.body, MEAL_MENU);
    await waitFor(() => expect(anatomy(screen.getByRole('menu'))).toHaveLength(6));
    await closeMenu();
    for (const e of await sessionDb.foodEntries.where('date').equals(DAY).toArray())
      await sessionDb.foodEntries.update(e.id, { deleted: true });
    await waitFor(() => expect(screen.getByText('Noch nichts eingetragen')).toBeTruthy());
    expect(anatomy(await openMenu(document.body, MEAL_MENU)).map((i) => i.text)).toEqual(['Essen eintragen']);
  });
});
