import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TabBar } from '@/components/TabBar';
import { clearScrollPlaces, watchScrollPlaces } from '@/lib/scrollPlaces';

vi.mock('@/components/AddSheet', () => ({ useAddSheet: () => ({ open: () => {} }) }));

/**
 * The scroll memory on a made-up page: jsdom has no layout, so the page is as high as its content says
 * (`data-height`, or what `--page-reserve` keeps) and `scrollTo` cuts a position off at its end, as a browser does.
 */
const VIEW = 800;
let y = 0;
/** How high a page with its data is. */
let high = 5000;
let stop = () => {};

const reserve = () => parseFloat(document.documentElement.style.getPropertyValue('--page-reserve')) || 0;
const height = () => {
  const page = document.querySelector<HTMLElement>('[data-height]');
  return page ? Math.max(Number(page.dataset.height), reserve()) : 0;
};
const scrollTo = (to: number) => {
  y = Math.max(0, Math.min(to, height() - VIEW));
  document.dispatchEvent(new Event('scroll'));
};

beforeEach(() => {
  y = 0;
  high = 5000;
  sessionStorage.clear();
  vi.stubGlobal('innerHeight', VIEW);
  Object.defineProperty(document, 'scrollingElement', {
    configurable: true,
    value: {
      clientHeight: VIEW,
      get scrollHeight() {
        return height();
      },
    },
  });
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
  window.scrollTo = vi.fn((a: number | ScrollToOptions, b?: number) =>
    scrollTo(typeof a === 'number' ? b! : a.top!),
  ) as typeof window.scrollTo;
  // The content ends where the page says; a page without data has none.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const h = Number((this as HTMLElement).parentElement?.dataset.height ?? 0);
    return new DOMRect(0, -y, 390, h);
  });
});
afterEach(() => {
  cleanup();
  stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (window as { scrollY?: number }).scrollY;
  delete (document as { scrollingElement?: Element | null }).scrollingElement;
});

/** A page whose data comes `delay` ms after it opened. */
function SlowPage({ name, delay }: { name: string; delay: number }) {
  const [data, setData] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setData(true), delay);
    return () => clearTimeout(t);
  }, [delay]);
  return (
    <main data-height={data ? high : 300}>
      <p>{name}</p>
      {data && <p>{name} da</p>}
    </main>
  );
}

async function open(at: string, delay = 30) {
  const root = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <TabBar />
      </>
    ),
  });
  const page = (path: string, name: string) =>
    createRoute({
      getParentRoute: () => root,
      path,
      validateSearch: (s: Record<string, unknown>) => s,
      component: () => <SlowPage name={name} delay={delay} />,
    });
  const router = createRouter({
    routeTree: root.addChildren([
      page('/', 'Tag'),
      page('/progress', 'Verlauf'),
      page('/reports', 'Bericht'),
      page('/more', 'Liste'),
      page('/sub', 'Unterseite'),
    ]),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  stop = watchScrollPlaces(router);
  render(<RouterProvider router={router as never} />);
  const go = async (fn: () => unknown, name: string) => {
    await act(async () => void (await fn()));
    await screen.findByText(`${name} da`);
  };
  await screen.findByText(/ da$/);
  return {
    router,
    push: (href: string, name: string) => go(() => router.navigate({ to: href as never }), name),
    back: (name: string) => go(() => router.history.back(), name),
    tab: (label: string, name: string) =>
      go(() => fireEvent.click(screen.getByRole('link', { name: label })), name),
  };
}
const standsAt = (to: number) => waitFor(() => expect(y).toBe(to));

describe('going back', () => {
  it.each([0, 30, 700])('finds the place, data %i ms later; a new visit begins at the top', async (delay) => {
    const app = await open('/more', delay);
    scrollTo(2000);
    await app.push('/sub', 'Unterseite');
    expect(y).toBe(0);
    scrollTo(400);
    await app.back('Liste');
    await standsAt(2000);
    // What kept the page high has gone.
    await waitFor(() => expect(reserve()).toBe(0));
    expect(y).toBe(2000);
    await app.push('/sub', 'Unterseite');
    expect(y).toBe(0);
  });

  it('the person who scrolls first wins', async () => {
    const app = await open('/more', 200);
    scrollTo(2000);
    await app.push('/sub', 'Unterseite');
    await act(async () => app.router.history.back());
    await screen.findByText('Liste');
    fireEvent.touchStart(window);
    scrollTo(100);
    await screen.findByText('Liste da');
    await waitFor(() => expect(reserve()).toBe(0));
    expect(y).toBe(100);
  });

  it('a page left on its way back keeps its place', async () => {
    const app = await open('/more', 200);
    scrollTo(2000);
    await app.push('/sub', 'Unterseite');
    await act(async () => app.router.history.back());
    await screen.findByText('Liste');
    await app.push('/sub', 'Unterseite');
    await app.back('Liste');
    await standsAt(2000);
  });

  it('a page that is shorter now keeps the room until it is scrolled out of sight', async () => {
    const app = await open('/more');
    scrollTo(4200);
    await app.push('/sub', 'Unterseite');
    high = 4900;
    await app.back('Liste');
    await act(() => new Promise((r) => setTimeout(r, 2000)));
    expect(y).toBe(4200);
    expect(reserve()).toBe(5000);
    scrollTo(3000);
    await waitFor(() => expect(reserve()).toBe(0));
    expect(y).toBe(3000);
  });

  it('a page that is much shorter now ends at its end', async () => {
    const app = await open('/more');
    scrollTo(4200);
    await app.push('/sub', 'Unterseite');
    high = 2000;
    await app.back('Liste');
    await waitFor(() => expect(reserve()).toBe(0), { timeout: 3000 });
    // A browser cuts the position off by itself.
    expect(height()).toBe(2000);
  });

  it('data that comes after the room has gone still finds the place', async () => {
    const app = await open('/more', 30);
    scrollTo(2000);
    await app.push('/sub', 'Unterseite');
    high = 500;
    await app.back('Liste');
    await waitFor(() => expect(reserve()).toBe(0), { timeout: 3000 });
    scrollTo(y);
    await act(() => new Promise((r) => setTimeout(r, 700)));
    expect(y).toBe(0);
    const page = document.querySelector<HTMLElement>('main')!;
    page.dataset.height = '5000';
    page.append(document.createElement('p'));
    await standsAt(2000);
  });

  it('another account finds nothing', async () => {
    const app = await open('/more');
    scrollTo(2000);
    await app.push('/sub', 'Unterseite');
    clearScrollPlaces();
    await app.back('Liste');
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(y).toBe(0);
  });
});

describe('the tab bar', () => {
  it('keeps the place of each tab, a link to a tab begins at the top', async () => {
    const app = await open('/progress');
    scrollTo(1500);
    await app.tab('Berichte', 'Bericht');
    expect(y).toBe(0);
    scrollTo(700);
    await app.tab('Fortschritt', 'Verlauf');
    await standsAt(1500);
    await app.tab('Berichte', 'Bericht');
    await standsAt(700);
    await app.push('/progress', 'Verlauf');
    expect(y).toBe(0);
  });

  it('the diary finds its place on the same day only, from any page', async () => {
    const app = await open('/');
    scrollTo(900);
    await app.tab('Mehr', 'Liste');
    await app.push('/', 'Tag');
    await standsAt(900);
    await act(
      async () => void (await app.router.navigate({ to: '/', search: { date: '2026-01-02' } as never })),
    );
    expect(y).toBe(0);
    scrollTo(600);
    await app.tab('Mehr', 'Liste');
    await app.tab('Tagebuch', 'Tag');
    expect(y).toBe(0);
    await act(async () => app.router.history.go(-2));
    await standsAt(600);
  });

  it('a tap on the open tab glides to the top and adds nothing to the history', async () => {
    const app = await open('/progress');
    scrollTo(1500);
    const before = app.router.history.length;
    fireEvent.click(screen.getByRole('link', { name: 'Fortschritt' }));
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' });
    expect(y).toBe(0);
    expect(app.router.history.length).toBe(before);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    scrollTo(1500);
    fireEvent.click(screen.getByRole('link', { name: 'Fortschritt' }));
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  });
});
