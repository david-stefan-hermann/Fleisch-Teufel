/**
 * What `lib/scrollPlaces.ts` does not keep on the desktop pages. The window's position is its job alone (every history
 * entry, a reload, and a page again when the navigation link carries `state: { tab: true }`). Kept here: the parts
 * that scroll in themselves, named with `data-keep-scroll="Name"`, per page and per history entry, and the place a
 * choice asks the page to scroll to (`showDay(day, top)`).
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { deskKey, onDeskAccount } from '@/lib/deskStore';
import { scrollToTop as windowToTop } from '@/lib/scrollPlaces';
import { onLeave, useArrival, type Arrival } from './trail';

const STORE = 'tops';
const LET_GO = ['wheel', 'pointerdown', 'keydown', 'touchmove'] as const;
/** A part grows this long at most; after that the scrolling belongs to the person. */
const WAIT_MS = 2500;
/** The app marks with the same attribute, without a name, what never scrolls along (amount wheels): left out. */
const NAMED = '[data-keep-scroll]:not([data-keep-scroll=""], [data-keep-scroll="true"], [data-phone] *)';
const parts = () => [...document.querySelectorAll<HTMLElement>(NAMED)];
const nameOf = (el: HTMLElement) => el.dataset.keepScroll!;
/** A place is a page (`/weight`) or a history entry (`#key`), followed by the part's name. */
const at = (place: string, name: string) => `${place} ${name}`;

function read(): [string, number][] {
  try {
    return JSON.parse(sessionStorage.getItem(deskKey(STORE)) ?? '[]') as [string, number][];
  } catch {
    return [];
  }
}
const tops = new Map<string, number>(read());
onDeskAccount(() => {
  tops.clear();
  for (const [place, top] of read()) tops.set(place, top);
});

export function useKeepScroll(path: string) {
  const shown = useRef(path);
  const arrival = useArrival();
  /** Null until the first run, which restores after a reload. */
  const seen = useRef<Arrival | null>(null);
  useEffect(() => {
    const save = (e: Event) => {
      const el = e.target;
      if (el instanceof HTMLElement && el.matches(NAMED))
        tops.set(at(shown.current, nameOf(el)), el.scrollTop);
    };
    const note = (key: string) => {
      for (const el of parts()) tops.set(at(`#${key}`, nameOf(el)), el.scrollTop);
    };
    const keep = () => {
      try {
        sessionStorage.setItem(deskKey(STORE), JSON.stringify([...tops]));
      } catch {
        // Storage blocked: after a reload the parts begin at their top.
      }
    };
    const stop = onLeave(note);
    document.addEventListener('scroll', save, { passive: true, capture: true });
    window.addEventListener('pagehide', keep);
    return () => {
      stop();
      document.removeEventListener('scroll', save, true);
      window.removeEventListener('pagehide', keep);
    };
  }, []);
  useLayoutEffect(() => {
    const moved = shown.current !== path;
    shown.current = path;
    const first = seen.current === null;
    const to = arrival === seen.current ? null : arrival;
    seen.current = arrival;
    // A `top` that stands when the frame mounts was meant for an earlier page.
    if (to?.top !== undefined && !first) window.scrollTo(0, to.top);
    if (!moved && !to) return;
    const goal = (name: string) =>
      (to?.key === undefined ? undefined : tops.get(at(`#${to.key}`, name))) ?? tops.get(at(path, name));
    const start = performance.now();
    let frame = 0;
    let held = true;
    const release = () => {
      held = false;
    };
    for (const kind of LET_GO) window.addEventListener(kind, release, { passive: true, capture: true });
    const restore = () => {
      if (!held) return;
      for (const el of parts()) {
        const top = goal(nameOf(el));
        if (top !== undefined && Math.abs(el.scrollTop - top) > 1) el.scrollTop = top;
      }
      if (performance.now() - start < WAIT_MS) frame = requestAnimationFrame(restore);
    };
    restore();
    return () => {
      cancelAnimationFrame(frame);
      for (const kind of LET_GO) window.removeEventListener(kind, release, true);
    };
  }, [path, arrival]);
}

/** The current page's link in the navigation once more: all the way up. */
export function scrollToTop() {
  windowToTop();
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  for (const el of parts()) if (el.closest('main')) el.scrollTo({ top: 0, behavior });
}
