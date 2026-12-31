import {
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDesktopPlace } from '@/app/desktopPlace';
import { shellKeys } from '@/features/desktop/frame/keys';
import type { Phone } from '@/features/desktop/frame/phone';
import type { ShellApi } from '@/features/desktop/frame/shellContext';
import { useShellLayers } from '@/features/desktop/frame/ShellLayers';

/* Nothing that was typed goes away unasked: windows, keys, the width of the window, the kind of pointer. */

const phones = vi.hoisted(() => [] as Phone[]);
vi.mock('@/features/desktop/frame/PhoneView', () => ({
  PhoneView: ({ phone }: { phone: Phone }) => {
    if (!phones.includes(phone)) phones.push(phone);
    return <div data-phone-scroll="" />;
  },
}));
vi.mock('@/features/desktop/shared/WeightDialog', () => ({ WeightDialog: () => null }));
vi.mock('@/features/desktop/frame/CommandPalette', () => ({ CommandPalette: () => null }));
vi.mock('@/components/AddSheet', () => ({ useAddSheet: () => ({ open: () => {} }) }));
vi.mock('@/app/session', () => ({ useDb: () => ({}) }));
vi.mock('@/hooks/useDesktop', async (original) => ({
  ...(await original<object>()),
  useDesktop: () => true,
}));

const wait = (ms = 40) => act(() => new Promise((r) => setTimeout(r, ms)));
beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  phones.length = 0;
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

describe('another page of the phone while its window is open', () => {
  const food = { to: '/custom-food/$id', params: { id: 'new' } };
  const photo = { to: '/photo', search: { date: '2026-12-31' } };
  async function start() {
    const app = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
    await app.load();
    let api!: ShellApi;
    function Layers() {
      const shell = useShellLayers();
      api = shell.api;
      return shell.layers;
    }
    render(
      <RouterContextProvider router={app as never}>
        <Layers />
      </RouterContextProvider>,
    );
    act(() => api.openPhone(food));
    await wait();
    return { app, open: (t: Parameters<ShellApi['openPhone']>[0]) => act(() => api.openPhone(t)) };
  }

  it('asks first, and stays when the person keeps editing', async () => {
    const { open } = await start();
    const asks = vi.fn(async () => true);
    phones[0]!.router.history.block({ blockerFn: asks });
    open(photo);
    await wait();
    expect(asks).toHaveBeenCalledOnce();
    expect([phones.length, phones[0]!.path()]).toEqual([1, '/custom-food/new']);
    // Asked anew the next time, and the refused page does not come later.
    await act(() => phones[0]!.close());
    expect(asks).toHaveBeenCalledTimes(2);
    expect(phones).toHaveLength(1);
  });

  it('opens once the open one has closed, also the same page anew, with one entry in the history', async () => {
    const { app, open } = await start();
    const at = app.history.location.state.__TSR_index;
    for (const [i, target] of [photo, photo].entries()) {
      open(target);
      await wait();
      expect(phones).toHaveLength(i + 2);
      expect(phones[i]!.closed()).toBe(true);
      expect(phones[i + 1]!.path()).toBe('/photo');
      expect(app.history.location.state.__TSR_index).toBe(at);
      expect(app.history.location.state.layer).toBeTruthy();
    }
    await act(() => phones[2]!.close());
    await wait();
    expect(app.history.location.state.__TSR_index).toBe(at - 1);
  });
});

describe('the keys while a layer is open', () => {
  const layer = (html: string) => {
    const el = document.body.appendChild(document.createElement('div'));
    el.dataset.slot = 'dialog-content';
    el.innerHTML = html;
    return el;
  };
  it.each([
    ['a dialog with a field', '<input>', 0],
    ['a dialog to read', '<p>Tag</p>', 1],
    ['a page of the phone', '<div data-phone-scroll><input></div>', 1],
  ])('%s: the search opens only when nothing typed can get lost, letters never', (_what, html, searches) => {
    const a = {
      search: vi.fn(),
      log: vi.fn(),
      help: vi.fn(),
      go: vi.fn(),
      step: vi.fn(),
      undo: vi.fn(() => true),
    };
    const stop = shellKeys(() => a);
    layer(html);
    const press = (key: string, ctrlKey = false) => {
      const e = new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true });
      document.body.dispatchEvent(e);
      return e;
    };
    expect(press('k', true).defaultPrevented).toBe(true);
    press('z', true);
    for (const key of ['e', '/', '?', 'g', 'w', ',']) press(key);
    stop();
    expect(a.search).toHaveBeenCalledTimes(searches);
    for (const f of [a.log, a.help, a.go, a.step, a.undo]) expect(f).not.toHaveBeenCalled();
  });
});

describe('a page that gives way to its twin', () => {
  async function start() {
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory({ initialEntries: ['/weight'] }),
    });
    await router.load();
    const hook = renderHook(({ desktop }) => useDesktopPlace(true, desktop, true), {
      initialProps: { desktop: true },
      wrapper: ({ children }) => (
        <RouterContextProvider router={router as never}>{children}</RouterContextProvider>
      ),
    });
    return { router, hook, place: () => hook.result.current };
  }
  const dialog = (html = '') => {
    const el = document.body.appendChild(document.createElement('div'));
    el.setAttribute('role', 'dialog');
    el.innerHTML = html;
    return el;
  };

  it('waits for an open dialog and goes when that has closed', async () => {
    const { hook, place } = await start();
    const el = dialog();
    hook.rerender({ desktop: false });
    expect(place()).toBeNull();
    await wait(250);
    expect(place()).toBeNull();
    el.remove();
    await wait(250);
    expect(place()).toBe('/progress');
  });
  it('stays when the window is wide again before that', async () => {
    const { hook, place } = await start();
    const el = dialog();
    hook.rerender({ desktop: false });
    hook.rerender({ desktop: true });
    el.remove();
    await wait(250);
    expect(place()).toBeNull();
  });
  it('waits for a page that would ask, not for the window of the phone', async () => {
    const { router, hook, place } = await start();
    dialog('<div data-phone-scroll></div>');
    router.history.block({ blockerFn: async () => false });
    const end = router.history.block({ blockerFn: async () => true });
    hook.rerender({ desktop: false });
    expect(place()).toBeNull();
    end();
    await wait(250);
    expect(place()).toBe('/progress');
  });
});

describe('the kind of pointer', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('makes a computer until the next load, and a phone never one', async () => {
    let fine = false;
    const changed = new Set<() => void>();
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return fine;
      },
      addEventListener: (_: string, f: () => void) => changed.add(f),
      removeEventListener: (_: string, f: () => void) => changed.delete(f),
    }));
    vi.resetModules();
    const { useComputer } = await import('@/hooks/useDesktop');
    const { useHasCamera } = await import('@/hooks/useHasCamera');
    const { result } = renderHook(() => [useComputer(), useHasCamera()]);
    const flip = (to: boolean) =>
      act(() => {
        fine = to;
        changed.forEach((f) => f());
      });
    expect(result.current).toEqual([false, true]);
    flip(false);
    expect(result.current).toEqual([false, true]);
    flip(true);
    expect(result.current).toEqual([true, false]);
    flip(false);
    expect(result.current).toEqual([true, false]);
  });
});

describe('a load with the window of the phone open', () => {
  async function load(state: object) {
    vi.resetModules();
    const { skipLeftEntries } = await import('@/features/desktop/frame/windowEntry');
    window.history.replaceState({ __TSR_index: 0, __TSR_key: 'a' }, '', '/below');
    window.history.pushState({ __TSR_index: 1, __TSR_key: 'b', ...state }, '', '/below');
    const history = createBrowserHistory();
    const root = createRootRoute();
    const below = createRoute({ getParentRoute: () => root, path: '/below' });
    const router = createRouter({ routeTree: root.addChildren([below]), history });
    render(<RouterProvider router={router} />);
    await wait();
    skipLeftEntries(router);
    skipLeftEntries(router);
    await wait(80);
    const at = history.location.state.__TSR_index;
    history.destroy();
    return at;
  }
  it('takes its entry out of the history, and no other', async () => {
    expect(await load({ layer: 'old.1' })).toBe(0);
    expect(await load({})).toBe(1);
  });
});

describe('choices of two accounts in one browser', () => {
  it('are kept apart; the first account takes over the navigation the device had folded', async () => {
    localStorage.clear();
    localStorage.setItem('ft.desktop.nav.closed', 'true');
    vi.resetModules();
    const store = await import('@/lib/deskStore');
    const { trailed } = await import('@/components/desktop/trail');
    const { useStored } = await import('@/lib/deskStore');
    const period = trailed('test', 'start');
    const read = () => {
      const { result, unmount } = renderHook(() => ({
        hidden: useStored('hidden', 'none'),
        folded: useStored('nav.closed', false),
      }));
      return { ...result.current, unmount };
    };
    store.setDeskAccount('a');
    const a = read();
    expect(a.folded[0]).toBe(true);
    act(() => {
      a.hidden[1]('weight');
      period.set('of a');
    });
    a.unmount();
    store.setDeskAccount('b');
    const b = read();
    expect([period.get(), b.hidden[0], b.folded[0]]).toEqual(['start', 'none', false]);
    b.unmount();
    store.setDeskAccount('a');
    expect([period.get(), read().hidden[0]]).toEqual(['of a', 'weight']);
    store.forgetDeskAccount('a');
    expect(period.get()).toBe('start');
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
