import type { ISODate } from '@ft/shared';
import { createMemoryHistory, createRouter, type RouterHistory } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';
import { router as app } from '@/app/router';
import type { UserDb } from '@/db/dexie';
import { readLogBasis } from '@/db/logBasis';
import { dayStartHour, today as todayOf } from '@/lib/day';
import { logTargetFor } from '@/lib/meals';
import type { PhoneTarget } from './shellContext';

/** Day and meal for "Eintragen" from the day that shows, by the rule of the phone's add sheet. */
export async function logSearch(db: UserDb, shownDate: ISODate) {
  const now = Date.now();
  const today = todayOf(new Date(now));
  const { entries, pending, next } = await readLogBasis(db, shownDate, today);
  return logTargetFor({
    shownDate,
    today,
    now,
    entries,
    pending,
    newMealSlot: next.slot,
    dayStartHour: dayStartHour(),
  });
}

/** "Essen eintragen" as on the phone; with a query the search right away. */
export async function logTarget(db: UserDb, shownDate: ISODate, query?: string): Promise<PhoneTarget> {
  const search = await logSearch(db, shownDate);
  return query ? { to: '/add', search: { ...search, q: query } } : { to: '/photo', search };
}

/**
 * The history of a window: in memory, `/` below the page it opened with. Going back asks about unsaved changes as well: a
 * memory history asks only before `push` and `replace`, a browser's also after the back button.
 */
function phoneHistory(href: string) {
  const entries = ['/', href];
  const history: RouterHistory = createMemoryHistory({ initialEntries: entries, initialIndex: 1 });
  const index = () => history.location.state.__TSR_index;
  const go = history.go;
  /** A question is on the screen: a second Esc or "back" does not ask it again. */
  let asking = false;
  /** Asks about unsaved changes as before going to the entry `to`; false when the person keeps editing. */
  const ask = async (to: number, action: 'GO' | 'BACK') => {
    if (asking) return false;
    const [pathname = '/', search] = entries[to]!.split('?');
    const nextLocation = {
      href: entries[to]!,
      pathname,
      search: search ? `?${search}` : '',
      hash: '',
      state: { key: '', __TSR_key: '', __TSR_index: to },
    };
    asking = true;
    try {
      for (const b of history._getBlockers())
        if (await b.blockerFn({ currentLocation: history.location, nextLocation, action })) return false;
      return true;
    } finally {
      asking = false;
    }
  };
  /** Takes over closing (`keepOpen`). */
  let keep: (() => Promise<boolean>) | null = null;
  const leave = async (delta: number, action: 'GO' | 'BACK') => {
    const to = Math.min(entries.length - 1, Math.max(0, index() + delta));
    if (to === 0 && (await keep?.())) {
      if (index() > 1) go(1 - index(), { ignoreBlocker: true });
      return;
    }
    if (to === index() || !(await ask(to, action))) return;
    go(to - index(), { ignoreBlocker: true });
  };
  history.go = (n) => void leave(n, 'GO');
  history.back = () => void leave(-1, 'BACK');
  /** Gives the pages below the current one other search params, so going back finds them too. */
  const patchBelow = (patch: (params: URLSearchParams) => void) => {
    for (let i = 1; i < index(); i++) {
      const [path = '', query = ''] = entries[i]!.split('?');
      const params = new URLSearchParams(query);
      patch(params);
      entries[i] = `${path}?${params.toString()}`;
    }
  };
  const keepOpen = (hide: () => Promise<boolean>) => {
    keep = hide;
    return () => {
      if (keep === hide) keep = null;
    };
  };
  return { history, ask, leave, keepOpen, index, patchBelow, hrefs: () => entries.slice(1, index() + 1) };
}

/**
 * A page of the phone's app over a desktop page: a second router on the app's own routes. `/`, on the phone the diary every
 * flow ends in, means "closed" here (`AuthedLayout`). With `onPage` it stays on its one page: another one goes there.
 */
export function createPhone(
  target: PhoneTarget,
  { onPage }: { onPage?: (target: PhoneTarget) => void } = {},
) {
  const { history, ask, leave, keepOpen, index, patchBelow, hrefs } = phoneHistory(
    app.buildLocation(target as never).href,
  );
  if (onPage) {
    const { push } = history;
    history.push = (href, ...rest) => {
      const { pathname, searchParams } = new URL(href, location.origin);
      if (pathname === '/' || pathname === history.location.pathname) return push(href, ...rest);
      onPage({ to: pathname, search: app.options.parseSearch!(`?${searchParams.toString()}`) });
    };
  }
  const router = createRouter({
    routeTree: app.routeTree,
    history,
    // Else every router scrolls the whole browser window to its top when a page shows.
    scrollRestoration: () => false,
    defaultPreload: false,
    defaultNotFoundComponent: app.options.defaultNotFoundComponent,
    defaultErrorComponent: app.options.defaultErrorComponent,
  });
  // The router names itself to the browser's developer tools; that place belongs to the app's.
  (self as { __TSR_ROUTER__?: unknown }).__TSR_ROUTER__ = app;
  /** Its form holds something not taken over yet (`useTellDirty`). */
  let dirty = false;
  const dirtyListeners = new Set<() => void>();
  const renewals = new Set<() => void>();
  return {
    router,
    index,
    /** The addresses of its pages, the one that shows last. */
    hrefs,
    dirty: () => dirty,
    tellDirty: (now: boolean) => {
      dirty = now;
      dirtyListeners.forEach((f) => f());
    },
    onDirty: (f: () => void) => {
      dirtyListeners.add(f);
      return () => void dirtyListeners.delete(f);
    },
    /** The question of closing without closing: false when the person keeps editing. */
    ask: () => handOver(() => ask(0, 'GO')),
    /** The page builds itself anew from what is stored. */
    renew: () => renewals.forEach((f) => f()),
    onRenew: (f: () => void) => {
      renewals.add(f);
      return () => void renewals.delete(f);
    },
    /**
     * While registered, closing only hides: `hide` puts the window away and says true, the page stays on its first page
     * with all that is typed. False lets it close as ever. Returns the end.
     */
    keepOpen,
    /** Closes everything; unsaved changes are asked about. Settled once that is decided. */
    close: () => handOver(() => leave(-index(), 'GO')),
    /** One page back; from the first one it closes. */
    back: () => handOver(() => leave(-1, 'BACK')),
    path: () => history.location.pathname,
    href: () => history.location.href,
    /** "Eintragen" that is open is for another day from now on; what was typed stays. */
    move: async ({ date, meal, dm }: Awaited<ReturnType<typeof logSearch>>) => {
      patchBelow((params) => {
        params.set('date', date);
        params.set('meal', String(meal));
        params.delete('mn');
        if (dm) params.set('dm', dm);
        else params.delete('dm');
      });
      await router.navigate({
        to: '.',
        search: (s: object) => ({ ...s, date, meal, dm, mn: undefined }),
        replace: true,
        ignoreBlocker: true,
      } as never);
    },
    closed: () => history.location.pathname === '/',
    subscribe: (f: () => void) => history.subscribe(f),
  };
}
/**
 * A field hands over what was typed when it loses the focus. Esc, the browser's back button and a click beside the window
 * leave it there, so it is taken away first, or the page would not know that there is something to ask about.
 */
function handOver<T>(run: () => Promise<T>): Promise<T> {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement && field.matches('[data-phone-scroll] :is(input, textarea)')))
    return run();
  field.blur();
  return new Promise((done) => setTimeout(() => void run().then(done), 0));
}

export type Phone = ReturnType<typeof createPhone>;

/** The path of the page that shows, live. */
export const usePhonePath = (phone: Phone) => useSyncExternalStore(phone.subscribe, phone.path);
/** Its whole address, live; null without a page. */
export const usePhoneHref = (phone: Phone | null) =>
  useSyncExternalStore(phone?.subscribe ?? never, () => (phone && !phone.closed() ? phone.href() : null));
const never = () => () => {};
