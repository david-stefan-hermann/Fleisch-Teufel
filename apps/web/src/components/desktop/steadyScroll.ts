import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useArrival } from './trail';

const LET_GO = ['wheel', 'pointerdown', 'keydown', 'touchmove'] as const;

/**
 * Another period changes the height of some tiles; a page that is shorter afterwards would be pulled up by the browser.
 * This keeps the scroll position: the content stays as high as the view needs until the person scrolls. Used once in
 * `DesktopPage`. Back and forward bring their own position (`lib/scrollPlaces.ts`), so it lets go then.
 */
export function useSteadyScroll(content: RefObject<HTMLElement | null>, change: string) {
  const top = useRef(0);
  const hold = useRef(false);
  const timer = useRef(0);
  const shown = useRef(change);
  const arrival = useArrival();
  const seen = useRef(arrival);
  useEffect(() => {
    const el = content.current!;
    top.current = window.scrollY;
    const release = () => {
      hold.current = false;
    };
    const onScroll = () => {
      if (hold.current) return;
      top.current = window.scrollY;
      // Scrolled back up: the free room below is not needed any more.
      if (el.style.minHeight) fill(el, top.current);
    };
    const watch = new ResizeObserver(() => hold.current && fill(el, top.current));
    watch.observe(document.body);
    window.addEventListener('scroll', onScroll, { passive: true });
    for (const kind of LET_GO) window.addEventListener(kind, release, { passive: true, capture: true });
    return () => {
      window.clearTimeout(timer.current);
      watch.disconnect();
      window.removeEventListener('scroll', onScroll);
      for (const kind of LET_GO) window.removeEventListener(kind, release, true);
    };
  }, [content]);
  useLayoutEffect(() => {
    const to = arrival === seen.current ? null : arrival;
    seen.current = arrival;
    const changed = shown.current !== change;
    shown.current = change;
    if (to?.pop) {
      hold.current = false;
      unfill(content.current!);
      return;
    }
    if (!changed && to?.top === undefined) return;
    hold.current = true;
    top.current = to?.top ?? top.current;
    fill(content.current!, top.current);
    window.clearTimeout(timer.current);
    // By then days that load later are there too; after that the position is the person's again.
    timer.current = window.setTimeout(() => {
      hold.current = false;
    }, 1500);
  }, [content, change, arrival]);
}
const unfill = (el: HTMLElement) => {
  el.style.minHeight = '';
};
/** Gives the content just enough height that `top` can still be reached, and scrolls there. */
function fill(el: HTMLElement, top: number) {
  el.style.minHeight = '';
  const missing = top + window.innerHeight - document.documentElement.scrollHeight;
  if (missing > 0) el.style.minHeight = `${el.offsetHeight + missing}px`;
  if (Math.abs(window.scrollY - top) > 1) window.scrollTo(0, top);
}
