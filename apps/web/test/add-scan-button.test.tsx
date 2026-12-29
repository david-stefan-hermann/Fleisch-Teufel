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
import { AddFoodPage } from '@/features/foods/AddFoodPage';
import { today } from '@/lib/day';

/** "Barcode scannen" on `/add`: only with a target that takes a food (`into`), and it keeps the target. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));

beforeEach(() => {
  db = new UserDb(`scan-button-${uuidv7()}`);
});
afterEach(() => cleanup());

function open(into?: string) {
  const root = createRootRoute();
  const authed = createRoute({ getParentRoute: () => root, id: 'authed' });
  const page = (path: string, component?: () => React.ReactNode) =>
    createRoute({
      getParentRoute: () => authed,
      path,
      validateSearch: (s: Record<string, unknown>) => s,
      component: component ?? (() => null),
    });
  const query = into ? `&into=${encodeURIComponent(into)}` : '';
  const history = createMemoryHistory({ initialEntries: [`/add?date=${today()}&meal=1${query}`] });
  const router = createRouter({
    routeTree: root.addChildren([authed.addChildren([page('/add', AddFoodPage), page('/scan')])]),
    history,
  });
  render(<RouterProvider router={router as never} />);
  return router;
}
const scan = () => screen.queryByRole('link', { name: 'Barcode scannen' });

it.each(['meal:m1', 'log:m1:v1', 'ai:7', 'group:g1'])(
  'into %s: the button leads to the scanner',
  async (into) => {
    const router = open(into);
    fireEvent.click(await screen.findByRole('link', { name: 'Barcode scannen' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/scan'));
    expect(router.state.location.search).toMatchObject({ into, date: today(), meal: 1 });
  },
);

it.each([undefined, 'shopping:s1', 'training:t1', 'tgroup:t1'])('into %s: no button', async (into) => {
  open(into);
  await screen.findByRole('tablist');
  expect(scan()).toBeNull();
});
