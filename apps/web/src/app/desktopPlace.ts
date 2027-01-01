import { useRouter, useRouterState } from '@tanstack/react-router';
import { createContext, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { SETTINGS_TILES } from './settingsPlace';

/**
 * Where a computer stands (docs/plans/2026-12-desktop-stage-1.md, "Routes"): the overview is its start page, and the pages
 * only the desktop variant has give way to their phone page while the window is too narrow. A phone never comes here.
 */
export const PHONE_TWIN = {
  '/overview': '/',
  '/plan': '/',
  '/training-plan': '/trainings',
  '/analysis': '/reports',
  '/nutrients': '/reports',
  '/weight': '/progress',
  '/photos': '/progress/photos',
  '/glucose': '/settings/glucose',
} as const;
export type DeskPath = keyof typeof PHONE_TWIN;
export const isDeskPath = (path: string): path is DeskPath => Object.hasOwn(PHONE_TWIN, path);

interface Place {
  /** The tab has shown a page: from here on `/` is the diary. */
  started: boolean;
  /** The desktop page the narrow window left for its phone page: a wide one leads back. */
  left: DeskPath | null;
}
interface Now {
  /** The desktop variant shows. */
  desktop: boolean;
  signedIn: boolean;
  path: string;
  /** The page was meant: its address has search params, or the navigation led to it. */
  meant: boolean;
}

/** The page to go to instead of the current one, null to stay. */
export function placeFor({ desktop, signedIn, path, meant }: Now, { started, left }: Place) {
  if (!signedIn) return null;
  if (!desktop) return isDeskPath(path) ? PHONE_TWIN[path] : null;
  if (left && PHONE_TWIN[left] === path && !meant) return left;
  return !started && path === '/' && !meant ? '/overview' : null;
}

/** The state once the page at `now` shows. */
export function placeAfter(now: Now, place: Place): Place {
  const { desktop, signedIn, path } = now;
  // Who signs in next starts anew; the login leads to `/`, a new account by way of the onboarding.
  if (!signedIn) return { started: false, left: null };
  if (path === '/onboarding' || placeFor(now, place)) {
    return !desktop && isDeskPath(path) ? { started: true, left: path } : place;
  }
  const { left } = place;
  return { started: true, left: left && !desktop && PHONE_TWIN[left] === path ? left : null };
}

const KEY = 'ft.desktop.started';

/** A reload stays where it was, and so does a tab opened from a link of the app or at an address with search params. */
function readStarted(): boolean {
  try {
    if (sessionStorage.getItem(KEY) !== null) return true;
  } catch {
    // Storage blocked: every load of `/` starts with the overview.
  }
  const { pathname, search, origin } = window.location;
  return (pathname === '/' && search !== '') || document.referrer.startsWith(`${origin}/`);
}

let place: Place = { started: readStarted(), left: null };
const listeners = new Set<() => void>();
const getPlace = () => place;
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}
function setPlace(next: Place) {
  if (next.started === place.started && next.left === place.left) return;
  place = next;
  try {
    if (next.started) sessionStorage.setItem(KEY, '1');
    else sessionStorage.removeItem(KEY);
  } catch {
    // As above.
  }
  for (const f of [...listeners]) f();
}

/** The route guard sent a narrow window from this page to its phone page. */
export const leaveDesk = (left: DeskPath) => setPlace({ started: true, left });

/** This phone page stands in for a desktop page: once the window is wide again, `useDesktopPlace` leads back to that one. */
export const useStandsIn = (path: string): boolean =>
  useSyncExternalStore(subscribe, () => place.left !== null && PHONE_TWIN[place.left] === path);

const DIALOG = '[role="dialog"], [role="alertdialog"]';
const PHONE = '[data-phone-scroll]';
/** How often a page that is held is looked at again. */
const LOOK_MS = 200;

/**
 * Whether the page has something a redirect would take away: an open dialog, or a blocker that wants to be asked. A phone
 * page in its window stands beside the page (`features/desktop/frame/PhoneWindow.tsx`) and stays, with its own blocker.
 */
export function isPageBusy(blockers: number): boolean {
  const dialogs = [...document.querySelectorAll(DIALOG)];
  const others = dialogs.filter((el) => !el.querySelector(PHONE));
  return others.length > 0 || blockers > dialogs.length - others.length;
}

/** A field of one line in the page keeps what is typed until it is left (an amount or a name in place). */
const TYPING = 'main input';
const isTyping = () => !!document.activeElement?.matches(TYPING);

/** While the page is busy the change waits. Looks only while there is one. */
function useBusy(redirects: boolean, look = isPageBusy): boolean {
  const { history } = useRouter();
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!redirects) return () => {};
      const timer = setInterval(onChange, LOOK_MS);
      return () => clearInterval(timer);
    },
    [redirects],
  );
  return useSyncExternalStore(subscribe, () => redirects && look(history._getBlockers().length));
}

/**
 * The page this one gives way to (`placeFor`), live; null as long as something is open on it (`isPageBusy`). `computer`:
 * false on phones, where nothing of this applies.
 */
export function useDesktopPlace(computer: boolean, desktop: boolean, signedIn: boolean) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const meant = useRouterState({
    select: ({ location }) => location.searchStr !== '' || location.state.tab === true,
  });
  const current = useSyncExternalStore(subscribe, getPlace);
  const { history } = useRouter();
  useEffect(() => {
    // Wide again while the phone page still loads: the page left for it shows, but it is on its way out. The state stays
    // until the phone page is there and gives way.
    if (desktop && history.location.pathname !== path) return;
    if (computer) setPlace(placeAfter({ desktop, signedIn, path, meant }, current));
  }, [computer, desktop, signedIn, path, meant, current, history]);
  const to = computer ? placeFor({ desktop, signedIn, path, meant }, current) : null;
  return useBusy(to !== null) ? null : to;
}

/**
 * Addresses (`fullPath` of the route) that have one page for the phone and one for the desktop variant (`swapped` in
 * `router.tsx`). In a window over a desktop page (`PhoneWindow`) they show the phone's.
 */
export const SWAPPED_PATHS: ReadonlySet<string> = new Set([
  '/',
  '/goals',
  '/trainings',
  '/meals',
  '/custom-foods',
  '/shopping',
  '/shopping/$listId',
  '/progress/photos',
  '/more',
  // On a computer their card on `/more` (`inSettings` in `router.tsx`).
  ...Object.values(SETTINGS_TILES),
]);
/** The addresses of `SWAPPED_PATHS` show the page of the desktop variant. */
export const DeskPageContext = createContext(false);

/** A desktop page marks what a phone page would lose (an editor beside a list with unsaved changes). */
const HELD = '[data-holds-page]';
const isSwapBusy = (blockers: number) => isPageBusy(blockers) || isTyping() || !!document.querySelector(HELD);

/**
 * Which page an address of `SWAPPED_PATHS` shows: that of the width of the window, live. While something is open on the one that shows, or typed in
 * place, a new width waits until that is over, like the redirects above. Always false on phones.
 */
export function useDeskPage(desktop: boolean): boolean {
  const here = useRouterState({ select: (s) => SWAPPED_PATHS.has(s.matches.at(-1)?.fullPath ?? '') });
  const [shown, setShown] = useState(desktop);
  const busy = useBusy(here && shown !== desktop, isSwapBusy);
  if (shown !== desktop && !busy) setShown(desktop);
  return busy ? shown : desktop;
}
