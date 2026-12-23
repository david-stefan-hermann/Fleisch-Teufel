import { uuidv7 } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import {
  addShoppingEntries,
  readShoppingDraft,
  readShoppingList,
  sendShoppingDraft,
  startNewShoppingList,
} from '@/db/shopping';
import { saveRecord } from '@/db/write';
import { AddFoodPage } from '@/features/foods/AddFoodPage';
import { intoParam, parseFoodInto, parseInto, searchIntoParam } from '@/lib/into';

/** The food search for a shopping list: names only, nothing reaches the diary. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));

beforeEach(async () => {
  db = new UserDb(`shop-search-${uuidv7()}`);
  const food = { barcode: null, unit: 'g', nutrients: { ENERCC: 67 }, portions: [] };
  for (const [id, name] of [
    ['cf1', 'Magerquark'],
    ['cf2', 'Skyr'],
  ])
    await saveRecord(db, 'customFoods', { ...food, id, name, brand: 'Hofgut' } as never);
  await saveRecord(db, 'meals', {
    id: 'm1',
    name: 'Quarkspeise',
    items: [
      {
        foodId: 'cf1',
        source: 'custom',
        name: 'Magerquark',
        brand: null,
        grams: 100,
        portionLabel: null,
        portionGrams: null,
        quantity: 1,
        per100: { ENERCC: 67 },
        nutrients: { ENERCC: 67 },
      },
    ],
  } as never);
});
afterEach(() => cleanup());

async function openSearch(listId: string) {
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
    history: createMemoryHistory({
      initialEntries: [`/add?date=2026-12-23&meal=0&tab=mine&into=shopping:${listId}`],
    }),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole('button', { name: 'Magerquark' });
}
const texts = async (listId: string) =>
  (await readShoppingList(db, listId))?.view.ungrouped.map((e) => e.item.text) ?? [];

it('a tap adds the name, a second one takes back only what this visit added', async () => {
  const listId = await startNewShoppingList(db);
  await sendShoppingDraft(db, listId, 'Magerquark');
  await openSearch(listId);
  expect(screen.getByRole('heading', { name: 'Eintrag hinzufügen' })).toBeTruthy();
  // No diary meal, no saved meals, no way to another page and no "+".
  expect(screen.queryByRole('button', { name: /^Mahlzeit/ })).toBeNull();
  expect(screen.queryByText(/Meals|Quarkspeise|anlegen/)).toBeNull();
  expect(screen.queryAllByRole('link')).toEqual([]);
  const row = screen.getByRole('button', { name: 'Magerquark' });
  fireEvent.click(row);
  await screen.findByRole('button', { name: 'Magerquark, auf der Liste' });
  await waitFor(async () => expect(await texts(listId)).toEqual(['Magerquark', 'Magerquark']));
  // Faster than the device writes: every tap counts.
  for (let i = 0; i < 3; i++) fireEvent.click(row);
  fireEvent.click(screen.getByRole('button', { name: 'Skyr' }));
  await waitFor(async () => expect(await texts(listId)).toEqual(['Magerquark', 'Skyr']));
  expect(screen.getByRole('button', { name: 'Skyr, auf der Liste' })).toBeTruthy();
  expect(await db.foodEntries.count()).toBe(0);
});

it('a new list survives the way to the search and goes when the search is left without an entry', async () => {
  const listId = await startNewShoppingList(db);
  await openSearch(listId);
  await new Promise((r) => setTimeout(r, 20));
  expect((await readShoppingDraft(db, listId))?.isNew).toBe(true);
  cleanup();
  await waitFor(async () => expect(await readShoppingDraft(db, listId)).toBeNull());
  // A list this device does not know takes nothing.
  expect((await addShoppingEntries(db, listId, 'Brot')).ids).toEqual([]);
});

it('only the search page knows the target; the pages behind it never take it for an analysis', () => {
  const into = 'shopping:0199c3a0-7f1e-7abc-8def-0123456789ab';
  expect(parseInto(into)).toEqual({ kind: 'shopping', listId: into.slice(9) });
  expect(searchIntoParam(into)).toBe(into);
  expect(searchIntoParam('meal:a')).toBe('meal:a');
  expect(intoParam(into)).toBeUndefined();
  expect(parseFoodInto(into)).toBeNull();
});
