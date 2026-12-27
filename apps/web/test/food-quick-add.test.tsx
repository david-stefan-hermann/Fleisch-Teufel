import { uuidv7, type Food } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { logItems } from '@/db/entries';
import { setPinned } from '@/db/pins';
import { saveRecord } from '@/db/write';
import { AddFoodPage } from '@/features/foods/AddFoodPage';
import { today } from '@/lib/day';

/** The "+" of the food search while it runs, and how often a saved meal was logged on its row. */

let db: UserDb;
const server = vi.hoisted(() => ({ answer: null as null | (() => void) }));
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
// The full food comes from the server: it answers when the test says so.
vi.mock('@/foods/foodService', async (orig) => {
  const real = await orig<typeof import('@/foods/foodService')>();
  return {
    ...real,
    getFood: async (...args: Parameters<typeof real.getFood>): Promise<Food | null | undefined> => {
      await new Promise<void>((done) => (server.answer = done));
      return real.getFood(...args);
    },
  };
});

const item = (name: string) => ({
  foodId: null,
  source: 'custom' as const,
  name,
  brand: null,
  grams: 100,
  portionLabel: null,
  portionGrams: null,
  quantity: 1,
  per100: { ENERCC: 67 },
  nutrients: { ENERCC: 67 },
});

beforeEach(async () => {
  db = new UserDb(`quick-${uuidv7()}`);
  for (const [id, name] of [
    ['cf1', 'Magerquark'],
    ['cf2', 'Skyr'],
  ] as const) {
    const food = { barcode: null, brand: null, unit: 'g', nutrients: { ENERCC: 67 }, portions: [] };
    await saveRecord(db, 'customFoods', { ...food, id, name } as never);
    await setPinned(db, { kind: 'food', ref: id, name }, true);
  }
  await saveRecord(db, 'meals', {
    id: 'm1',
    name: 'Quarkspeise',
    items: [item('Quark'), item('Beeren')],
    photoId: null,
    cookedGrams: null,
  });
  await setPinned(db, { kind: 'meal', ref: 'm1', name: 'Quarkspeise' }, true);
});
afterEach(() => cleanup());

function openSearch(query = '') {
  const root = createRootRoute();
  const authed = createRoute({ getParentRoute: () => root, id: 'authed' });
  const add = createRoute({
    getParentRoute: () => authed,
    path: '/add',
    validateSearch: (s: Record<string, unknown>) => s,
    component: AddFoodPage,
  });
  const router = createRouter({
    routeTree: root.addChildren([authed.addChildren([add])]),
    history: createMemoryHistory({ initialEntries: [`/add?date=${today()}&meal=0${query}`] }),
  });
  render(<RouterProvider router={router as never} />);
}
const plus = (name: string) => screen.getByRole('button', { name: `${name} eintragen` }) as HTMLButtonElement;

it('the pressed "+" shows the spinner, the others wait; afterwards all are free again', async () => {
  openSearch();
  fireEvent.click(await screen.findByRole('button', { name: 'Skyr eintragen' }));
  await waitFor(() => expect(plus('Skyr').getAttribute('aria-busy')).toBe('true'));
  expect(plus('Skyr').querySelector('[data-slot=spinner]')).toBeTruthy();
  for (const other of ['Magerquark', 'Quarkspeise']) {
    expect(plus(other).disabled).toBe(true);
    expect(plus(other).querySelector('[data-slot=spinner]')).toBeNull();
  }
  await waitFor(() => expect(server.answer).toBeTruthy());
  await act(async () => server.answer!());
  await waitFor(async () => expect(await db.foodEntries.count()).toBe(1));
  await waitFor(() => expect(plus('Magerquark').disabled).toBe(false));
});

it.each(['', '&tab=mine', '&tab=mine&q=quarks', '&q=quarkspeise'])(
  'a saved meal says how often it was logged, before its ingredients (/add%s)',
  async (query) => {
    await logItems(
      db,
      [item('Quark'), item('Beeren')],
      { date: today(), meal: 0, diaryMealId: null } as never,
      { factor: 1, mealId: 'm1' },
    );
    openSearch(query);
    const row = (await screen.findByText('Quarkspeise')).closest('li')!;
    await waitFor(() =>
      expect(row.querySelector('[data-slot=usage-subtitle]')?.textContent).toBe(
        '1× eingetragen Quark, Beeren',
      ),
    );
  },
);
