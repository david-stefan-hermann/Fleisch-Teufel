import { readFileSync } from 'node:fs';
import {
  dayId,
  pinId,
  uuidv7,
  type ExerciseEntry,
  type FoodEntry,
  type Intensity,
  type ISODate,
} from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { pinMark } from './fixtures/pin-mark';
import { useLiveQuery } from 'dexie-react-hooks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { logTrainings, saveTraining } from '@/db/entries';
import { setPinned } from '@/db/pins';
import { deleteRecord, saveRecord } from '@/db/write';
import { ExerciseCard } from '@/features/diary/ExerciseCard';
import { DiaryRows } from '@/features/diary/MealCard';
import { SortableDndContext } from '@/features/diary/DiarySortable';

/*
 * Pin plan block 2 (docs/plans/2026-12-anpinnen-wischen-suche.md, "Every list of the app", diary rows):
 * every diary row that copies also pins for the search (the hidden keyboard button of `SwipeRow` runs
 * the same `pin.onToggle` as the swipe), a pinned row shows `PinMark`, a saved training shows its
 * picture; the steps row, a pending analysis and the bolus row neither copy nor pin.
 */

vi.mock('@/app/session', () => ({ useDb: () => db, useFeatures: () => ({ bolus: false }) }));
vi.mock('@/hooks/data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/data')>()),
  useTrainingWeight: () => ({ kg: 80, standard: false }),
  useDayExercises: () => [],
}));
vi.mock('@/lib/steps', () => ({ useStepsRefreshAvailable: () => false }));
vi.mock('@/lib/logFlow', () => ({ useRememberLogStart: () => vi.fn() }));
vi.mock('@/features/exercise/TrainingSuggestions', () => ({ TrainingSuggestions: () => null }));
vi.mock('@/features/diary/TrainingCardMenu', () => ({ TrainingCardMenu: () => null }));
const toasts = vi.hoisted(() => ({ undo: [] as [string, () => void][], error: [] as string[] }));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign(() => 0, {
    success: () => 0,
    error: (m: string) => void toasts.error.push(m),
    undo: (m: string, fn: () => void) => void toasts.undo.push([m, fn]),
    dismiss: () => {},
  });
  return { ...real, notify, notifyCopied: () => 0 };
});

let db: UserDb;
beforeEach(() => {
  db = new UserDb(`dpins-${uuidv7()}`);
  sessionStorage.clear();
  toasts.undo.length = 0;
  toasts.error.length = 0;
});
afterEach(cleanup);

const DATE = '2026-12-20' as ISODate;
let at = 0;

async function food(patch: Partial<FoodEntry> & Pick<FoodEntry, 'name'>): Promise<FoodEntry> {
  return saveRecord(db, 'foodEntries', {
    id: uuidv7(),
    date: DATE,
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

function LiveMeal() {
  const entries = useLiveQuery(
    () =>
      db.foodEntries
        .where('date')
        .equals(DATE)
        .filter((e) => !e.deleted)
        .sortBy('loggedAt'),
    [],
  );
  return entries ? (
    <SortableDndContext>
      <DiaryRows entries={entries} date={DATE} meal={0} mealId="m" />
    </SortableDndContext>
  ) : null;
}

function LiveTraining() {
  const exercises = useLiveQuery(
    () =>
      db.exerciseEntries
        .where('date')
        .equals(DATE)
        .filter((e) => !e.deleted)
        .toArray(),
    [],
  );
  return exercises ? <ExerciseCard date={DATE} exercises={exercises} clipboard={null} /> : null;
}

async function renderPage(children: React.ReactNode, ready: string) {
  const root = createRootRoute();
  const leaf = (path: string) => createRoute({ getParentRoute: () => root, path, component: () => path });
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => children });
  const router = createRouter({
    routeTree: root.addChildren([
      page,
      leaf('/diary-group/$groupId'),
      leaf('/diary-training/$groupId'),
      leaf('/entry/$entryId'),
      leaf('/exercise-entry/$entryId'),
      leaf('/quick-add'),
      leaf('/exercise'),
      leaf('/steps'),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(<RouterProvider router={router} />);
  await router.load();
  await screen.findByRole('button', { name: ready });
}

// Found, not got: the button's name follows the pins table through a live query, a moment after a write.
const pinButton = (name: string) => screen.findByRole('button', { name: `„${name}“ anpinnen` });
const unpinButton = (name: string) => screen.findByRole('button', { name: `„${name}“ nicht mehr anpinnen` });
/** Clicks the button once it is there and lets its async handler finish. */
async function tap(button: Promise<HTMLElement>) {
  const el = await button;
  await act(async () => fireEvent.click(el));
}
const rowOf = (id: string) => document.querySelector(`li[data-row="${id}"]`) as HTMLElement;
const markIn = (el: HTMLElement) => pinMark(el);

describe('diary food rows pin for the search', () => {
  it('a food entry pins its food; the mark shows once pinned and the label turns', async () => {
    const e = await food({ name: 'Haferflocken' });
    await renderPage(<LiveMeal />, '„Haferflocken“ anpinnen');
    expect(markIn(rowOf(e.id))).toBeNull();
    await tap(pinButton('Haferflocken'));
    await waitFor(() => expect(markIn(rowOf(e.id))).toBeTruthy());
    expect((await db.pins.get(pinId('food', 'bls:Haferflocken')))?.deleted).toBe(false);
    expect(toasts.undo.at(-1)![0]).toBe('„Haferflocken“ angepinnt');
    await tap(unpinButton('Haferflocken'));
    await waitFor(() => expect(markIn(rowOf(e.id))).toBeNull());
    expect((await db.pins.get(pinId('food', 'bls:Haferflocken')))?.deleted).toBe(true);
  });

  it('a food pinned elsewhere (the search) shows the mark in the diary', async () => {
    const e = await food({ name: 'Skyr' });
    await setPinned(db, { kind: 'food', ref: 'bls:Skyr', name: 'Skyr' }, true);
    await renderPage(<LiveMeal />, '„Skyr“ nicht mehr anpinnen');
    expect(markIn(rowOf(e.id))).toBeTruthy();
  });

  it('a quick entry and an AI estimate are saved as own foods when pinned', async () => {
    const quick = await food({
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
    const est = await food({ name: 'Soße', source: 'ai', foodId: null, per100: { ENERCC: 80 } });
    await renderPage(<LiveMeal />, '„Kaffee to go“ anpinnen');
    await tap(pinButton('Kaffee to go'));
    await waitFor(async () => expect((await db.foodEntries.get(quick.id))?.source).toBe('custom'));
    expect(toasts.undo.at(-1)![0]).toBe('„Kaffee to go“ als eigenes Lebensmittel gespeichert und angepinnt');
    await tap(pinButton('Soße'));
    await waitFor(async () => expect((await db.foodEntries.get(est.id))?.foodId).toBeTruthy());
    const own = await db.customFoods.toArray();
    expect(own.map((c) => c.name).sort()).toEqual(['Kaffee to go', 'Soße']);
    await waitFor(() => expect(markIn(rowOf(est.id))).toBeTruthy());
    expect(markIn(rowOf(quick.id))).toBeTruthy();
  });

  it('a photo analysis group is saved as a meal once on pinning; unpinning keeps the meal', async () => {
    const group = { groupId: 'g1', groupName: 'Rührei mit Speck', source: 'ai' as const };
    const a = await food({ name: 'Ei', ...group });
    await food({ name: 'Speck', ...group });
    await renderPage(<LiveMeal />, '„Rührei mit Speck“ anpinnen');
    const row = () => rowOf('group:g1');
    await tap(pinButton('Rührei mit Speck'));
    await waitFor(() => expect(markIn(row())).toBeTruthy());
    expect(toasts.undo.at(-1)![0]).toBe('„Rührei mit Speck“ als Meal gespeichert und angepinnt');
    const meals = await db.meals.toArray();
    expect(meals).toHaveLength(1);
    expect(meals[0]).toMatchObject({ name: 'Rührei mit Speck', deleted: false });
    expect((await db.foodEntries.get(a.id))?.mealId).toBe(meals[0]!.id);
    // Now a group of a live saved meal: its picture shows.
    expect(row().querySelector('svg.lucide-utensils')).toBeTruthy();

    await tap(unpinButton('Rührei mit Speck'));
    await waitFor(() => expect(markIn(row())).toBeNull());
    expect(toasts.undo.at(-1)![0]).toBe('„Rührei mit Speck“ nicht mehr angepinnt');
    expect((await db.meals.get(meals[0]!.id))?.deleted).toBe(false);
    expect((await db.foodEntries.get(a.id))?.mealId).toBe(meals[0]!.id);

    // Pinned again: the same meal, no second one.
    await tap(pinButton('Rührei mit Speck'));
    await waitFor(() => expect(markIn(row())).toBeTruthy());
    expect(await db.meals.count()).toBe(1);
  });

  it('a group of a saved meal pins that meal, a deleted one is restored; its parts pin their foods', async () => {
    const meal = await saveRecord(db, 'meals', {
      id: uuidv7(),
      name: 'Bowl',
      items: [
        {
          foodId: 'bls:Reis',
          source: 'bls',
          name: 'Reis',
          brand: null,
          grams: 100,
          portionLabel: '100 g',
          portionGrams: 100,
          quantity: 1,
          per100: { ENERCC: 100 },
          nutrients: { ENERCC: 100 },
        },
      ],
      photoId: null,
      cookedGrams: null,
    });
    const group = { groupId: 'g2', mealId: meal.id };
    await food({ name: 'Reis', ...group });
    await food({ name: 'Huhn', ...group });
    await renderPage(<LiveMeal />, '„Bowl“ anpinnen');
    await tap(pinButton('Bowl'));
    await waitFor(async () => expect((await db.pins.get(pinId('meal', meal.id)))?.deleted).toBe(false));
    expect(await db.meals.count()).toBe(1);

    fireEvent.click(within(rowOf('group:g2')).getByRole('button', { name: /Zutaten von Bowl$/ }));
    const parts = screen.getByRole('list', { name: 'Zutaten von Bowl' });
    expect(within(parts).getByRole('button', { name: '„Reis“ anpinnen' })).toBeTruthy();
    expect(within(parts).getByRole('button', { name: '„Huhn“ anpinnen' })).toBeTruthy();

    // The meal deleted: the group's pin restores it (no new meal).
    await tap(unpinButton('Bowl'));
    await deleteRecord(db, 'meals', meal.id);
    await waitFor(() => expect(rowOf('group:g2').querySelector('svg.lucide-utensils')).toBeNull());
    await tap(pinButton('Bowl'));
    await waitFor(async () => expect((await db.meals.get(meal.id))?.deleted).toBe(false));
    expect(toasts.undo.at(-1)![0]).toBe('„Bowl“ wiederhergestellt und angepinnt');
    expect(await db.meals.count()).toBe(1);
  });
});

const STRENGTH = { typeKey: 'strength', name: 'Krafttraining', minutes: 45, intensity: 'moderate' as const };
type TrainingRow = Omit<typeof STRENGTH, 'intensity'> & { intensity: Intensity };
const row = (r: TrainingRow, extra: Partial<ExerciseEntry> & { group?: string } = {}) => ({
  ...r,
  met: 5,
  weightKg: 80,
  kcal: 300,
  note: null,
  ...extra,
});

describe('diary training rows pin for the search', () => {
  it('a single training without saved training pins its sport and shows no picture', async () => {
    const [id] = await logTrainings(db, DATE, [row(STRENGTH)]);
    await renderPage(<LiveTraining />, '„Krafttraining“ anpinnen');
    expect(rowOf(id!).querySelector('svg.lucide-dumbbell')).toBeNull();
    await tap(pinButton('Krafttraining'));
    await waitFor(() => expect(markIn(rowOf(id!))).toBeTruthy());
    expect((await db.pins.get(pinId('sport', 'strength')))?.deleted).toBe(false);
  });

  it('a saved training logged with one activity is a package row: its picture, it pins that training', async () => {
    const templateId = await saveTraining(db, {
      name: 'Beine',
      items: [
        { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
      ],
    });
    // Without a package id, as entries logged before packages had one.
    const [id] = await logTrainings(db, DATE, [row(STRENGTH, { templateId })]);
    await renderPage(<LiveTraining />, '„Beine“ anpinnen');
    const li = () => document.querySelector(`li[data-rows~="${id}"]`) as HTMLElement;
    expect(li().querySelector('svg.lucide-dumbbell')).toBeTruthy();
    expect(within(li()).getByRole('button', { name: /^1\sAktivität/ })).toBeTruthy();
    await tap(pinButton('Beine'));
    await waitFor(() => expect(markIn(li())).toBeTruthy());
    expect((await db.exerciseTemplates.get(templateId))?.pinned).toBe(true);
    expect(await db.pins.count()).toBe(0);
  });

  it('a package of a deleted saved training restores it on pinning; its parts pin their sports', async () => {
    const templateId = await saveTraining(db, {
      name: 'Push Day',
      items: [
        { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
        { typeKey: 'running', typeName: 'Laufen', minutes: 20, intensity: 'light', note: null },
      ],
    });
    const ids = await logTrainings(db, DATE, [
      row(STRENGTH, { templateId, group: 'p' }),
      row(
        { typeKey: 'running', name: 'Laufen', minutes: 20, intensity: 'light' },
        { templateId, group: 'p' },
      ),
    ]);
    await deleteRecord(db, 'exerciseTemplates', templateId);
    await renderPage(<LiveTraining />, '„Push Day“ anpinnen');
    const groupId = (await db.exerciseEntries.get(ids[0]!))!.groupId!;
    const li = () => document.querySelector(`li[data-rows~="${ids[0]}"]`) as HTMLElement;
    // A deleted saved training: no picture, as a training without one.
    expect(li().querySelector('svg.lucide-dumbbell')).toBeNull();
    await tap(pinButton('Push Day'));
    await waitFor(async () => expect((await db.exerciseTemplates.get(templateId))?.deleted).toBe(false));
    expect(toasts.undo.at(-1)![0]).toBe('„Push Day“ wiederhergestellt und angepinnt');
    await waitFor(() => expect(markIn(li())).toBeTruthy());
    expect(li().querySelector('svg.lucide-dumbbell')).toBeTruthy();

    fireEvent.click(within(li()).getByRole('button', { name: /^2\sAktivitäten/ }));
    const parts = screen.getByRole('list', { name: 'Aktivitäten von Push Day' });
    expect(within(parts).getByRole('button', { name: '„Laufen“ anpinnen' })).toBeTruthy();
    await act(async () => fireEvent.click(within(parts).getByRole('button', { name: '„Laufen“ anpinnen' })));
    await waitFor(async () => expect((await db.pins.get(pinId('sport', 'running')))?.deleted).toBe(false));
    expect(groupId).toBeTruthy();
  });

  it('the steps row neither copies nor pins', async () => {
    await saveRecord(db, 'exerciseEntries', {
      id: dayId.steps(DATE),
      date: DATE,
      typeKey: 'steps',
      name: 'Schritte',
      minutes: 76,
      intensity: 'light',
      met: 3.5,
      weightKg: 80,
      kcal: 120,
      note: null,
      loggedAt: 1,
      groupId: null,
      groupName: null,
      templateId: null,
      steps: 8000,
      distanceM: 6000,
    } as never);
    await logTrainings(db, DATE, [row(STRENGTH)]);
    await renderPage(<LiveTraining />, '„Krafttraining“ anpinnen');
    const steps = rowOf(dayId.steps(DATE));
    expect(steps).toBeTruthy();
    expect(within(steps).queryByRole('button', { name: /anpinnen|kopieren/ })).toBeNull();
    expect(markIn(steps)).toBeNull();
    expect(screen.getAllByRole('button', { name: /anpinnen$/ })).toHaveLength(1);
  });
});

describe('rows that neither copy nor pin (D9)', () => {
  it.each([
    ['pending analysis', 'src/features/diary/PendingAnalysisRow.tsx'],
    ['bolus row', 'src/features/diary/bolus/BolusRow.tsx'],
  ])('the %s swipes left only', (_, file) => {
    const source = readFileSync(file, 'utf8');
    expect(source).toContain('<SwipeRow');
    expect(source).not.toMatch(/onCopy|pin=|usePinAction|PinMark/);
  });
});
