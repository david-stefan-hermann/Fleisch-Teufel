import { uuidv7, type ExerciseEntry, type FoodEntry, type ISODate } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDay } from '@/db/diaryMeals';
import { UserDb } from '@/db/dexie';
import { logTrainings } from '@/db/entries';
import { saveRecord } from '@/db/write';
import { DiaryDnd } from '@/features/diary/DiaryDnd';
import { REORDERED } from '@/features/diary/DiarySortable';
import { ExerciseCard } from '@/features/diary/ExerciseCard';
import { MealCard } from '@/features/diary/MealCard';

/**
 * The twin test of the diary's sorting (the owner's rule: the same kind of thing behaves the same,
 * nothing built twice). The meal card's rows (inside `DiaryDnd`, where the same drag also moves a row to
 * another meal) and the training card's rows (its own `SortableDndContext`) are the same `SortableRows` /
 * `SortableRow`: a long press and a drag onto the next row swap them, the new order shows at once (before
 * the data follows), the toast says "Reihenfolge geändert" with "Rückgängig", undo puts the old order
 * back, and the dragged row's running name stands still during the drag and rests after it. The gesture
 * runs through dnd-kit's real mouse sensor; jsdom has no layout, so rows get boxes 60 px apart.
 */

const toasts = vi.hoisted(() => ({ plain: [] as string[], undo: [] as [string, () => void][] }));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign((m: string) => void toasts.plain.push(m), {
    success: (m: string) => void toasts.plain.push(m),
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
vi.mock('@/hooks/data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/data')>()),
  useTrainingWeight: () => ({ kg: 80, standard: false }),
  useDayExercises: () => [],
}));
vi.mock('@/lib/steps', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/steps')>()),
  useStepsRefreshAvailable: () => false,
}));
vi.mock('@/features/exercise/TrainingSuggestions', () => ({ TrainingSuggestions: () => null }));
vi.mock('@/features/diary/MealSuggestions', () => ({ MealSuggestions: () => null }));
vi.mock('@/features/diary/PendingAnalysisRow', () => ({ PendingAnalysisRow: () => null }));

const DATE = '2026-12-01' as ISODate;
const LONG = 'Haferflocken mit Beeren und viel Joghurt';
const LONG_TRAINING = 'Krafttraining Oberkörper mit Zusatzgewicht';
const ROW = 60;

/** Boxes for jsdom: each card at its `data-top`, its rows 60 px apart; text as wide as 8 px a letter. */
function layout() {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const card = this.closest('[data-top]');
    const base = card ? Number(card.getAttribute('data-top')) : 0;
    const box = (top: number, height: number, width = 390) =>
      ({ x: 0, y: top, top, left: 0, width, height, right: width, bottom: top + height }) as DOMRect;
    if (this.classList.contains('marquee')) return box(base, 20, 100);
    // dnd-kit's overlay stands where the lifted row stood (its own style, before its transform).
    const fixed = (this.matches('[data-drag-preview]') ? this.parentElement : this) as HTMLElement | null;
    if (fixed?.style.position === 'fixed')
      return box(parseFloat(fixed.style.top), parseFloat(fixed.style.height));
    if (this.matches('li[data-row]')) {
      const rows = [...this.parentElement!.children].filter((c) => c.matches('li[data-row]'));
      return box(base + 50 + rows.indexOf(this) * ROW, ROW);
    }
    const rows = this.querySelectorAll(':scope > li[data-row]').length;
    if (rows) return box(base + 50, rows * ROW);
    if (this.hasAttribute('data-top') || this.hasAttribute('data-meal')) return box(base, 400);
    return box(base, 0, (this.textContent ?? '').length * 8);
  });
}

function food(id: string, name: string, loggedAt: number, over: Partial<FoodEntry> = {}) {
  return {
    id,
    date: DATE,
    meal: 0,
    loggedAt,
    foodId: 'bls:X912033',
    source: 'bls',
    name,
    brand: null,
    grams: 100,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: { ENERCC: 100 },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
    ...over,
  } satisfies Omit<FoodEntry, 'updatedAt' | 'deleted'>;
}

const T0 = new Date('2026-12-01T08:00:00').getTime();

beforeEach(() => {
  sessionDb = new UserDb(`sort-${uuidv7()}`);
  toasts.plain.length = 0;
  toasts.undo.length = 0;
  sessionStorage.clear();
  layout();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function inRouter(ui: ReactNode) {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => ui });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

/** Both cards: a meal (a long-named entry, a group, a short entry), a second meal, and the training card. */
async function renderCards() {
  await saveRecord(sessionDb, 'foodEntries', food('a', LONG, T0));
  await saveRecord(
    sessionDb,
    'foodEntries',
    food('r', 'Reis', T0 + 60_000, { groupId: 'g', groupName: 'Bowl' }),
  );
  await saveRecord(
    sessionDb,
    'foodEntries',
    food('h', 'Huhn', T0 + 60_001, { groupId: 'g', groupName: 'Bowl' }),
  );
  await saveRecord(sessionDb, 'foodEntries', food('k', 'Kaffee', T0 + 120_000));
  await saveRecord(sessionDb, 'foodEntries', food('s', 'Suppe', T0 + 5 * 3600_000, { meal: 1 }));
  const row = (typeKey: string, name: string) => ({
    typeKey,
    name,
    minutes: 30,
    intensity: 'moderate' as const,
    met: 6,
    weightKg: 80,
    kcal: 200,
    note: null,
  });
  await logTrainings(sessionDb, DATE, [row('strength', LONG_TRAINING), row('running', 'Laufen')]);
  const exercises = await sessionDb.exerciseEntries.where('date').equals(DATE).sortBy('loggedAt');
  const meals = await readDay(sessionDb, DATE);
  inRouter(
    <>
      <DiaryDnd date={DATE} meals={meals}>
        <div data-testid="meal" data-top="0">
          <MealCard meal={meals[0]!} />
        </div>
        <div data-testid="lunch" data-top="500">
          <MealCard meal={meals[1]!} />
        </div>
      </DiaryDnd>
      <div data-testid="training" data-top="1000">
        <ExerciseCard date={DATE} exercises={exercises as ExerciseEntry[]} clipboard={null} />
      </div>
    </>,
  );
  await screen.findByText(LONG_TRAINING);
  await act(async () => {});
  return meals;
}

const rowsOf = (testId: string) =>
  [...screen.getByTestId(testId).querySelectorAll(':scope li[data-row]')].filter(
    (li) => !li.parentElement!.closest('li[data-row]'),
  ) as HTMLElement[];
const orderOf = (testId: string) => rowsOf(testId).map((li) => li.getAttribute('data-row'));
const marqueeOf = (li: Element, text: string) =>
  [...li.querySelectorAll('.marquee')].find((m) => m.textContent === text)!;
const sleep = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

/** A long press on `li` and a drag `dy` px down; `during` runs while the row is lifted. */
async function drag(li: HTMLElement, dy: number, during?: () => void) {
  const y = li.getBoundingClientRect().top + ROW / 2;
  const target = li.querySelector('a') ?? li;
  fireEvent.mouseDown(target, { clientX: 100, clientY: y, button: 0 });
  await sleep(350);
  for (const step of [0.25, 0.5, 0.75, 1]) {
    fireEvent.mouseMove(document, { clientX: 100, clientY: y + dy * step });
    await act(async () => {});
  }
  during?.();
  fireEvent.mouseUp(document, { clientX: 100, clientY: y + dy });
  await act(async () => {});
}

const CARDS = {
  meal: {
    testId: 'meal',
    long: LONG,
    swapped: ['Reis', 'Huhn', LONG, 'Kaffee'],
    stored: async () => (await readDay(sessionDb, DATE))[0]!.entries.map((e) => e.name),
  },
  training: {
    testId: 'training',
    long: LONG_TRAINING,
    swapped: ['Laufen', LONG_TRAINING],
    stored: async () =>
      (await sessionDb.exerciseEntries.where('date').equals(DATE).sortBy('loggedAt')).map((e) => e.name),
  },
} as const;

describe('sorting rows: the meal card and the training card are twins', () => {
  it.each(Object.entries(CARDS))(
    '%s: a drag onto the next row swaps them at once, toast with undo, the name still while lifted',
    async (_, card) => {
      await renderCards();
      const before = orderOf(card.testId);
      const storedBefore = await card.stored();
      const first = rowsOf(card.testId)[0]!;
      expect(marqueeOf(first, card.long).hasAttribute('data-running')).toBe(true);

      let lifted: { dragging: boolean; running: boolean } | undefined;
      await drag(first, ROW, () => {
        lifted = {
          dragging: first.hasAttribute('data-dragging'),
          running: marqueeOf(first, card.long).hasAttribute('data-running'),
        };
      });
      expect(lifted).toEqual({ dragging: true, running: false });
      // The new order shows at once (the cards' props have not changed: the list holds the drop).
      expect(orderOf(card.testId)).toEqual([before[1], before[0], ...before.slice(2)]);
      // The name rests after the drop.
      expect(marqueeOf(first, card.long).hasAttribute('data-running')).toBe(false);

      await waitFor(() => expect(toasts.undo.map(([m]) => m)).toEqual([REORDERED]));
      expect(await card.stored()).toEqual(card.swapped);
      await act(async () => toasts.undo[0]![1]());
      await waitFor(async () => expect(await card.stored()).toEqual(storedBefore));
      expect(toasts.plain).toEqual([]);
    },
  );

  it('the meal: a group moves as one unit (with its parts), a drop on another meal still moves there', async () => {
    const meals = await renderCards();
    expect(orderOf('meal')).toEqual(['a', 'group:g', 'k']);
    // The group onto the last row.
    await drag(rowsOf('meal')[1]!, ROW);
    expect(orderOf('meal')).toEqual(['a', 'k', 'group:g']);
    await waitFor(async () =>
      expect((await readDay(sessionDb, DATE))[0]!.entries.map((e) => e.name)).toEqual([
        LONG,
        'Kaffee',
        'Reis',
        'Huhn',
      ]),
    );
    expect(toasts.undo.map(([m]) => m)).toEqual([REORDERED]);

    // The short entry into the second meal (500 px below this card's top).
    const kaffee = rowsOf('meal').find((li) => li.getAttribute('data-row') === 'k')!;
    await drag(kaffee, 500 - kaffee.getBoundingClientRect().top + 100);
    await waitFor(() =>
      expect(toasts.undo.map(([m]) => m)).toEqual([REORDERED, `„Kaffee“ zu ${meals[1]!.name} verschoben`]),
    );
    const day = await readDay(sessionDb, DATE);
    expect(day.find((m) => m.id === meals[1]!.id)!.entries.map((e) => e.name)).toContain('Kaffee');
  });

  it('a drop on the same place writes nothing and says nothing', async () => {
    await renderCards();
    for (const testId of ['meal', 'training']) {
      await drag(rowsOf(testId)[0]!, 5);
    }
    await sleep(50);
    expect(toasts.undo).toEqual([]);
  });
});
