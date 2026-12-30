import type { AnyRouter, ParsedLocation } from '@tanstack/react-router';
import { today } from './day';
import { pageShell } from './pageShell';

/**
 * Where every page stood: the one scroll memory of the app (`docs/features/navigation.md`, "Scroll position"). The
 * router only takes a page to its top; its own restoration sets a position once, right after the page change, when the
 * data from the device is not there yet and the page is too short.
 *
 * - Every entry of the history has its place: back and forward (button, swipe, browser) and a reload find it.
 * - Every tab has one too, until a reload: a tap in the tab bar (`tab` in the entry's state) finds it. The diary has it for the day it was left on,
 *   whatever link leads there (a logging flow may end on a new entry).
 * - Every other new visit begins at the top.
 */

/** A card at the head of a page whose cards may come before it (the calendar), and how far below the head it begins. */
export interface CardPlace {
  id: string;
  top: number;
}
interface Place {
  y: number;
  /** The page scrolls in its own box (`PageShell`). */
  box: boolean;
  /** What the page showed there (the diary's day): the place counts for that alone. */
  view?: string;
  /** The page sets its place itself, by this card. */
  card?: CardPlace;
}
declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The entry was opened by the tab bar. */
    tab?: boolean;
  }
}
type Location = Pick<ParsedLocation, 'pathname' | 'href' | 'search' | 'state'>;

const STORE = 'ft.scrollPlaces';
/** This long without a change the page is looked at: does its content fill the screen again? */
const QUIET_MS = 300;
/** Content that is missing after this does not come any more, or comes late. */
const READING_MS = 1500;
/** After this nobody expects the page to move any more. */
const LIMIT_MS = 10_000;

const entries = new Map<string, Place>();
const tabs = new Map<string, Place>();
let router: AnyRouter | null = null;
/** The entry whose page is on the screen (the address changes before the page does). */
let shown: { key: string; path: string; view?: string } | null = null;
/** Ends the way back to a place. */
let endSettling: (() => void) | null = null;
/** Sets the wanted place now, as far as the page reaches. */
let setPlace: (() => void) | null = null;

export const entryKey = (l: Location): string => l.state.__TSR_key ?? l.href;
/** What a page shows that its place depends on: the diary's day. */
export const viewOf = (l: Location): string | undefined =>
  l.pathname === '/' ? ((l.search as { date?: string }).date ?? today()) : undefined;

/** A sheet holds the page still (`position: fixed` on the body): it then reports 0. */
const held = () => document.body.style.position === 'fixed';
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
/** Gliding, or at once with reduced motion. */
export const glideBehavior = (): ScrollBehavior => (calm() ? 'instant' : 'smooth');

function note(): void {
  if (!shown || setPlace || held()) return;
  const box = pageShell();
  const place: Place = {
    ...entries.get(shown.key),
    y: box ? box.scrollTop : window.scrollY,
    box: box !== null,
    view: shown.view,
  };
  entries.set(shown.key, place);
  tabs.set(shown.path, place);
}

/** Px of the screen below the page's content, its own end space (padding, footer) not counted. */
function emptyBelow(): number {
  const main = document.querySelector('main');
  if (!main) return window.innerHeight;
  const ends = Array.from(main.children, (el) => el.getBoundingClientRect().bottom);
  const footer = document.querySelector<HTMLElement>('[data-page-footer]')?.offsetHeight ?? 0;
  const below = parseFloat(getComputedStyle(main).paddingBottom) || 0;
  return window.innerHeight - Math.max(0, ...ends) - below - footer;
}
/** The margin of a last card and rounding: no empty space. */
const SLACK_PX = 24;

/**
 * Brings the page back to `place` before it is painted, and again with everything that comes from the device. Until
 * then the page is kept high enough (`--page-reserve`), so nothing jumps while its parts arrive one by one. A page that
 * is a little shorter now (an entry was deleted) keeps that room until it is scrolled out of sight; one that is much
 * shorter ends at its end. The person wins: a finger, the wheel or a key ends the way back.
 */
function settle(place: Place): void {
  const root = document.documentElement;
  const start = performance.now();
  let timer = 0;
  let reserved = true;
  const target = () => (place.box ? pageShell() : document.scrollingElement);
  const set = () => {
    const box = target();
    if (!box || held()) return;
    const top = place.box ? box.scrollTop : window.scrollY;
    if (Math.abs(top - place.y) < 1) return;
    // Without the room a page that is still too short stays where it is until it reaches the place.
    if (!reserved && box.scrollHeight - box.clientHeight < place.y - 1) return;
    if (place.box) box.scrollTop = place.y;
    else window.scrollTo(0, place.y);
  };
  const release = () => {
    reserved = false;
    root.style.removeProperty('--page-reserve');
  };
  /** From here on the page's position is its own again. */
  const letGo = () => {
    if (!setPlace) return;
    setPlace = null;
    root.style.removeProperty('overflow-anchor');
    note();
  };
  const end = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const type of INPUT) window.removeEventListener(type, letGo, true);
    document.removeEventListener('scroll', scrolled, true);
    release();
    endSettling = null;
    letGo();
  };
  const look = () => {
    const age = performance.now() - start;
    if (held()) return later();
    if (!reserved) {
      // Cut off at its end; data that comes late still finds the place.
      const box = target();
      const reached = !!box && box.scrollHeight - box.clientHeight >= place.y - 1;
      if (!setPlace || reached || age > LIMIT_MS) return end();
      return later(LIMIT_MS);
    }
    const empty = emptyBelow();
    if (empty <= SLACK_PX) return end();
    if (age < READING_MS) return later();
    if (empty <= window.innerHeight / 4) return letGo();
    if (!setPlace) return end();
    release();
    later();
  };
  const later = (ms = QUIET_MS) => {
    clearTimeout(timer);
    timer = window.setTimeout(look, ms);
  };
  const scrolled = () => later();
  // Called before the next paint after every change of the page.
  const observer = new MutationObserver(() => {
    setPlace?.();
    later();
  });
  setPlace = set;
  endSettling = end;
  // The browser must not shift the page for what arrives above: that room was there when the place was noted.
  root.style.setProperty('overflow-anchor', 'none');
  root.style.setProperty('--page-reserve', `${Math.ceil(place.y + window.innerHeight)}px`);
  for (const type of INPUT) window.addEventListener(type, letGo, { capture: true, passive: true });
  document.addEventListener('scroll', scrolled, { capture: true, passive: true });
  observer.observe(document.body, { childList: true, subtree: true });
  set();
  later();
}
const INPUT = ['touchstart', 'touchmove', 'wheel', 'keydown', 'mousedown'] as const;

/** The page is complete and scrolls by itself from its place on (the diary shows a new row). */
export function takeOverScroll(): void {
  setPlace?.();
  endSettling?.();
}

/** The place of a page that keeps it by a card (the calendar). */
export const cardPlace = (entry: string): CardPlace | undefined => entries.get(entry)?.card;
export function keepCardPlace(entry: string, card: CardPlace): void {
  entries.set(entry, { y: 0, box: false, ...entries.get(entry), card });
}
export function dropPlace(entry: string): void {
  entries.delete(entry);
}

/** To the top of the page that is on the screen, gliding. */
export function scrollToTop(): void {
  takeOverScroll();
  (pageShell() ?? window).scrollTo({ top: 0, behavior: glideBehavior() });
}

/** Another account: the places belong to the one before. */
export function clearScrollPlaces(): void {
  shown = null;
  endSettling?.();
  entries.clear();
  tabs.clear();
  try {
    sessionStorage.removeItem(STORE);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

function read(): void {
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as [string, Place][] | null;
    for (const [key, place] of kept ?? []) entries.set(key, place);
  } catch {
    // Every page begins at its top.
  }
}

function keep(): void {
  note();
  // The browser's own restoration is off only while this one runs.
  history.scrollRestoration = 'auto';
  try {
    sessionStorage.setItem(STORE, JSON.stringify([...entries]));
  } catch {
    // Storage full or blocked: after a reload every page begins at its top.
  }
}

/** Starts the memory for the app's router (which has `scrollRestoration` off). Returns the end, for tests. */
export function watchScrollPlaces(r: AnyRouter): () => void {
  router = r;
  read();
  history.scrollRestoration = 'manual';
  const onScroll = (e: Event) => {
    if (e.target !== document && e.target !== pageShell()) return;
    if (shown && entryKey(router!.latestLocation) === shown.key) note();
  };
  const onShow = () => (history.scrollRestoration = 'manual');
  const offs = [
    r.subscribe('onBeforeLoad', () => note()),
    r.subscribe('onRendered', ({ fromLocation, toLocation }) => {
      // The page that was on its way back has gone: what stands here now is not its place.
      shown = null;
      endSettling?.();
      const key = entryKey(toLocation);
      const path = toLocation.pathname;
      const view = viewOf(toLocation);
      const fromTab = toLocation.state.tab === true;
      const place =
        entries.get(key) ??
        (fromLocation && fromLocation.pathname !== path && (fromTab || path === '/')
          ? tabs.get(path)
          : undefined);
      shown = { key, path, view };
      if (place && !place.card && place.view === view && place.y > 0) {
        entries.set(key, place);
        settle(place);
      } else note();
    }),
  ];
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  window.addEventListener('pagehide', keep);
  window.addEventListener('pageshow', onShow);
  return () => {
    for (const off of offs) off();
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('pagehide', keep);
    window.removeEventListener('pageshow', onShow);
    clearScrollPlaces();
    router = null;
  };
}
