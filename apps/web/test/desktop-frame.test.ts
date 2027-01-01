import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { placeAfter, placeFor } from '@/app/desktopPlace';
import { shellKeys, type ShellKeyActions } from '@/features/desktop/frame/keys';
import { entryOf, pages, pagesFor } from '@/features/desktop/frame/navigation';
import { DESKTOP_QUERY } from '@/hooks/useDesktop';

const fresh = { started: false, left: null };
const at = (path: string, over: Partial<Parameters<typeof placeFor>[0]> = {}) => ({
  desktop: true,
  signedIn: true,
  meant: false,
  path,
  ...over,
});

describe('the start page of a computer', () => {
  it('is the overview for the first load of the plain address, once', () => {
    expect(placeFor(at('/'), fresh)).toBe('/overview');
    // Not settled before the overview shows.
    expect(placeAfter(at('/'), fresh)).toEqual(fresh);
    const shown = placeAfter(at('/overview'), fresh);
    expect(shown.started).toBe(true);
    expect(placeFor(at('/'), shown)).toBeNull();
  });
  it('stays away from a deep link and from the diary it leads back to', () => {
    expect(placeFor(at('/', { meant: true }), fresh)).toBeNull();
    expect(placeFor(at('/meals'), fresh)).toBeNull();
    expect(placeFor(at('/'), placeAfter(at('/meals'), fresh))).toBeNull();
  });
  it('waits for a sign-in and for the onboarding of a new account', () => {
    expect(placeFor(at('/', { signedIn: false }), fresh)).toBeNull();
    const signedOut = placeAfter(at('/more', { signedIn: false }), { started: true, left: null });
    const onboarding = placeAfter(at('/onboarding'), signedOut);
    expect(placeFor(at('/'), onboarding)).toBe('/overview');
  });
});

describe('a page only the desktop variant has', () => {
  it.each([
    ['/overview', '/'],
    ['/plan', '/'],
    ['/training-plan', '/trainings'],
    ['/analysis', '/reports'],
    ['/weight', '/progress'],
    ['/glucose', '/settings/glucose'],
  ])('%s gives way to %s in a narrow window and comes back in a wide one', (desk, phone) => {
    const narrow = at(desk, { desktop: false });
    expect(placeFor(narrow, { started: true, left: null })).toBe(phone);
    const left = placeAfter(narrow, { started: true, left: null });
    const stays = placeAfter(at(phone, { desktop: false }), left);
    expect(placeFor(at(phone), stays)).toBe(desk);
    // Back there it is settled: the phone page can be opened on purpose.
    expect(placeFor(at(phone), placeAfter(at(desk), stays))).toBeNull();
  });
  it('is forgotten once another page was opened in the narrow window', () => {
    const left = placeAfter(at('/weight', { desktop: false }), { started: true, left: null });
    const moved = placeAfter(at('/more', { desktop: false }), left);
    expect(placeFor(at('/progress'), moved)).toBeNull();
  });
});

describe('the navigation', () => {
  it('has an own key for every page', () => {
    expect(new Set(pages.map((p) => p.key)).size).toBe(pages.length);
  });
  it.each([
    ['/', 'Tagebuch'],
    ['/quick-add', 'Tagebuch'],
    ['/calendar/years', 'Tagebuch'],
    ['/progress', 'Gewicht'],
    ['/progress/photos/abc', 'Fotos'],
    ['/custom-food/new', 'Lebensmittel'],
    ['/meals/abc', 'Meals'],
    ['/settings/profile', 'Einstellungen'],
  ])('%s belongs to %s', (path, title) => expect(entryOf(path)?.title).toBe(title));
  it('has "Blutzucker" only for an account with the feature', () => {
    const paths = (bolus: boolean) => pagesFor({ bolus }).map((p) => p.path);
    expect(paths(true)).toContain('/glucose');
    expect(paths(false)).toEqual(paths(true).filter((p) => p !== '/glucose'));
  });
  it('marks nothing on a page of no entry', () => expect(entryOf('/add')).toBeNull());
});

describe('the keys', () => {
  let stop = () => {};
  afterEach(() => stop());
  function start() {
    const actions = {
      search: vi.fn(),
      log: vi.fn(),
      help: vi.fn(),
      go: vi.fn(),
      step: vi.fn(),
      undo: vi.fn(() => true),
    };
    stop = shellKeys(() => actions satisfies ShellKeyActions);
    return actions;
  }
  const press = (key: string, init: KeyboardEventInit = {}, on: Element = document.body) =>
    on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));

  it('lead to a page with G, also where its letter has a meaning of its own', () => {
    const a = start();
    press('g');
    press('g');
    expect(a.go).toHaveBeenLastCalledWith('/weight');
    press('g');
    press('e');
    expect(a.go).toHaveBeenLastCalledWith('/shopping');
    expect(a.log).not.toHaveBeenCalled();
    press('e');
    expect(a.log).toHaveBeenCalledOnce();
  });
  it('search, help and page through the period', () => {
    const a = start();
    press('k', { ctrlKey: true });
    press('/');
    expect(a.search).toHaveBeenCalledTimes(2);
    press('?');
    expect(a.help).toHaveBeenCalledOnce();
    press(',');
    press('.');
    expect(a.step.mock.calls).toEqual([[-1], [1]]);
  });
  it('work again as soon as a menu or a dialog only fades out', () => {
    const a = start();
    document.body.innerHTML = '<div role="menu"></div><div role="dialog" aria-modal="true"></div>';
    const [menu, dialog] = document.body.children as unknown as [Element, Element];
    for (const state of ['open', 'closed']) {
      menu.setAttribute('data-state', state);
      dialog.setAttribute('data-state', state);
      press('z', { ctrlKey: true }, menu);
      expect(a.undo).toHaveBeenCalledTimes(state === 'open' ? 0 : 1);
    }
    document.body.replaceChildren();
  });
  it("take the last action back with Ctrl Z, once per press; in a field the key is the browser's", () => {
    const a = start();
    expect(press('z', { ctrlKey: true })).toBe(false);
    expect(a.undo).toHaveBeenCalledOnce();
    press('z', { ctrlKey: true, repeat: true });
    press('Z', { ctrlKey: true, shiftKey: true });
    press('z');
    const field = document.body.appendChild(document.createElement('textarea'));
    expect(press('z', { ctrlKey: true }, field)).toBe(true);
    field.remove();
    expect(a.undo).toHaveBeenCalledOnce();
    // Nothing to take back: the key goes on.
    a.undo.mockReturnValue(false);
    expect(press('z', { metaKey: true })).toBe(true);
  });
  it('stay out of a field, except the search', () => {
    const a = start();
    const field = document.body.appendChild(document.createElement('input'));
    press('e', {}, field);
    press(',', {}, field);
    press('k', { ctrlKey: true }, field);
    field.remove();
    expect(a.log).not.toHaveBeenCalled();
    expect(a.step).not.toHaveBeenCalled();
    expect(a.search).toHaveBeenCalledOnce();
  });
});

describe('html[data-desktop]', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    ['of a computer', true],
    ['of a tablet that gets a mouse later never', false],
  ])('follows the window %s', async (_what, computer) => {
    vi.resetModules();
    const { isDesktopNow, startDesktop } = await import('@/hooks/useDesktop');
    let pointer = computer;
    let change = () => {};
    const list = {
      matches: false,
      addEventListener: (_: string, f: () => void) => (change = f),
      removeEventListener: () => {},
    };
    vi.stubGlobal('matchMedia', (query: string) => {
      if (query === DESKTOP_QUERY) return list;
      return { matches: pointer };
    });
    const has = () => document.documentElement.hasAttribute('data-desktop');
    const stop = startDesktop();
    expect([has(), isDesktopNow()]).toEqual([false, false]);
    pointer = true;
    list.matches = true;
    change();
    expect([has(), isDesktopNow()]).toEqual([computer, computer]);
    stop();
    expect(has()).toBe(false);
  });
});

describe('the kind of pointer', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([true, false])('counts as the page loads and never while it is open: %s', async (atStart) => {
    let fine = atStart;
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
    expect(result.current).toEqual([atStart, !atStart]);
    flip(!atStart);
    expect(result.current).toEqual([atStart, !atStart]);
    flip(atStart);
    expect(result.current).toEqual([atStart, !atStart]);
  });
});
