import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const TODAY = '2026-12-31';
let stop = () => {};

/** The app after a load at the address the browser has. */
async function open() {
  vi.resetModules();
  const { PeriodProvider, usePeriod } = await import('@/components/desktop/period');
  const { startDesktopHistory } = await import('@/components/desktop/trail');
  const seen: { p: ReturnType<typeof usePeriod> | null } = { p: null };
  function Page() {
    seen.p = usePeriod();
    return null;
  }
  const root = createRootRoute({
    component: () => (
      <PeriodProvider firstDay="2026-01-01" today={TODAY}>
        <Outlet />
      </PeriodProvider>
    ),
  });
  const page = (path: string) => createRoute({ getParentRoute: () => root, path, component: Page });
  const history = createBrowserHistory();
  const router = createRouter({
    routeTree: root.addChildren([page('/overview'), page('/weight'), page('/more')]),
    history,
  });
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(seen.p).not.toBeNull());
  stop = startDesktopHistory(router);
  const state = () => window.history.state as Record<string, unknown>;
  const index = () => state().__TSR_index as number;
  return {
    get p() {
      return seen.p!;
    },
    router,
    state,
    index,
    async go(to: string) {
      await act(() => router.navigate({ to } as never));
    },
    async choose(run: () => void) {
      await act(async () => {
        run();
        await new Promise((r) => setTimeout(r, 20));
      });
    },
    async travel(run: () => void) {
      await act(async () => {
        const popped = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
        run();
        await popped;
        await new Promise((r) => setTimeout(r, 20));
      });
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/overview');
  window.scrollTo = () => {};
});
afterEach(() => {
  stop();
  cleanup();
});

describe('desktop history', () => {
  it('makes an entry for a choice and restores it on back and forward', async () => {
    const app = await open();
    const start = app.index();
    await app.choose(() => app.p.setKey('30'));
    expect(app.index()).toBe(start + 1);
    await app.travel(() => window.history.back());
    expect(app.p.key).toBe('7');
    await app.travel(() => window.history.forward());
    expect(app.p.key).toBe('30');
  });

  it('keeps several steps as one entry and goes back when paging returns', async () => {
    const app = await open();
    const start = app.index();
    await app.choose(() => app.p.step(-1));
    await app.choose(() => app.p.step(-1));
    expect(app.index()).toBe(start + 1);
    await app.choose(() => app.p.step(1));
    expect(app.index()).toBe(start + 1);
    await app.travel(() => app.p.step(1));
    expect(app.index()).toBe(start);
    expect(app.p.to).toBe(TODAY);
  });

  it('goes back in the history on the same day once more', async () => {
    const app = await open();
    const start = app.index();
    await app.choose(() => app.p.toggleDay('2026-12-20'));
    await app.travel(() => app.p.toggleDay('2026-12-20'));
    expect(app.index()).toBe(start);
    expect(app.p.key).toBe('7');
  });

  it('notes compare without an entry', async () => {
    const app = await open();
    const start = app.index();
    await app.choose(() => app.p.setCompare(true));
    expect(app.index()).toBe(start);
  });

  it('restores the period of another desktop page', async () => {
    const app = await open();
    await app.go('/weight');
    await app.choose(() => app.p.setKey('90'));
    await app.travel(() => window.history.go(-2));
    expect(app.router.state.location.pathname).toBe('/overview');
    await waitFor(() => expect(app.p.key).toBe('7'));
  });

  it('leaves other routes and their entries alone', async () => {
    const app = await open();
    await app.choose(() => app.p.setKey('30'));
    await app.go('/more');
    expect(app.state()).not.toHaveProperty('trail');
    await app.travel(() => window.history.back());
    expect(app.p.key).toBe('30');
  });

  it('keeps the entries after a reload', async () => {
    const before = await open();
    await before.choose(() => before.p.setKey('30'));
    stop();
    cleanup();
    const app = await open();
    expect(app.p.key).toBe('30');
    await app.travel(() => window.history.back());
    expect(app.p.key).toBe('7');
  });
});
