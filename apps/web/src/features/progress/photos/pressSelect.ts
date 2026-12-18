import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

/** How long a finger rests on a photo row before it marks it. */
export const PRESS_SELECT_MS = 400;
/** Movement that turns the press into a scroll or swipe instead. */
const SLOP_PX = 8;

/**
 * Marking photos by pressing (the list on "Fotos"): a press held on a row (`data-photo`) calls
 * `onStart(id)`, which marks it and returns whether rows passed afterwards are marked or unmarked.
 * Moving on while still pressing marks every further row under the finger the same way (the page does
 * not scroll meanwhile). The click that ends the press is swallowed, so the row's link does not open.
 *
 * The rows must stay the same elements while it runs (touch events keep going to the first one).
 */
export function usePressSelect({
  onStart,
  onMark,
}: {
  onStart: (id: string) => boolean;
  onMark: (id: string, on: boolean) => void;
}) {
  const latest = useRef({ onStart, onMark });
  useEffect(() => {
    latest.current = { onStart, onMark };
  });
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (!e.isPrimary || e.button !== 0) return;
    const row = (e.target as Element).closest<HTMLElement>('[data-photo]');
    const id = row?.dataset.photo;
    if (!id) return;
    stop.current?.();
    const start = { x: e.clientX, y: e.clientY };
    const pointerId = e.pointerId;
    let active = false;
    let on = true;
    const seen = new Set<string>([id]);

    const timer = setTimeout(() => {
      active = true;
      on = latest.current.onStart(id);
      navigator.vibrate?.(10);
    }, PRESS_SELECT_MS);

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!active) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > SLOP_PX) end();
        return;
      }
      const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-photo]')
        ?.dataset.photo;
      if (hit && !seen.has(hit)) {
        seen.add(hit);
        latest.current.onMark(hit, on);
      }
    };
    // While marking, the finger must not scroll the page.
    const touchMove = (ev: TouchEvent) => {
      if (active && ev.cancelable) ev.preventDefault();
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (active) swallowClick();
      end();
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) end();
    };
    function end() {
      clearTimeout(timer);
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', cancel, true);
      document.removeEventListener('touchmove', touchMove, true);
      document.removeEventListener('contextmenu', noMenu, true);
      stop.current = null;
    }
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', cancel, true);
    document.addEventListener('touchmove', touchMove, { capture: true, passive: false });
    document.addEventListener('contextmenu', noMenu, true);
    stop.current = end;
  };

  return { onPointerDown };
}

/** No context menu (Android, desktop) on a long press over the list. */
function noMenu(e: Event) {
  e.preventDefault();
}

/** Drops the click that follows the release of a press (once, or after a short while). */
function swallowClick() {
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    done();
  };
  // The click comes right after the release, if at all (a finger that moved gives none).
  const timer = setTimeout(done, 100);
  function done() {
    clearTimeout(timer);
    document.removeEventListener('click', swallow, true);
  }
  document.addEventListener('click', swallow, true);
}
