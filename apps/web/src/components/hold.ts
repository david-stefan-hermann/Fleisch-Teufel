import type { PointerEvent as ReactPointerEvent } from 'react';

/**
 * How long a finger rests on a target before the press counts as a long press (a hold). Not the swipe's
 * `HOLD_MS` (`components/swipe.ts`), which is the rest of a right swipe before the pin.
 */
export const LONG_PRESS_MS = 400;
/** Movement that turns a press into a scroll or swipe instead. */
export const HOLD_SLOP_PX = 8;

export interface PressHoldOptions {
  /** After `LONG_PRESS_MS` of a resting press. */
  onHold: () => void;
  /** Pointer moves after the hold began (the photo selection marks the rows passed). */
  onHeldMove?: (ev: PointerEvent) => void;
  /** Once the hold began, the finger does not scroll the page. */
  holdScroll?: boolean;
  /** The press ended (released, moved away, cancelled or stopped). */
  onEnd?: () => void;
}

/**
 * The press and hold of the app (the photo selection, `usePressSelect`), started by a `pointerdown`: a press resting `LONG_PRESS_MS` calls `onHold` (and vibrates where the
 * device can); `HOLD_SLOP_PX` of movement, `pointercancel` (iOS sends it once it scrolls) or an early
 * release end it as a normal press. During the press no context menu opens (Android, desktop); after a
 * hold the click of the release is swallowed, so a link or button under it does not act. Returns the
 * function that ends the press early. Only the primary button of a primary pointer starts it (else
 * `null`).
 */
export function pressHold(
  e: ReactPointerEvent | PointerEvent,
  options: PressHoldOptions,
): (() => void) | null {
  if (!e.isPrimary || e.button !== 0) return null;
  const start = { x: e.clientX, y: e.clientY };
  const pointerId = e.pointerId;
  let held = false;

  const timer = setTimeout(() => {
    held = true;
    options.onHold();
    navigator.vibrate?.(10);
  }, LONG_PRESS_MS);

  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    if (held) options.onHeldMove?.(ev);
    else if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > HOLD_SLOP_PX) end();
  };
  const touchMove = (ev: TouchEvent) => {
    if (held && ev.cancelable) ev.preventDefault();
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    if (held) swallowClick();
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
    options.onEnd?.();
  }
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', cancel, true);
  if (options.holdScroll)
    document.addEventListener('touchmove', touchMove, { capture: true, passive: false });
  document.addEventListener('contextmenu', noMenu, true);
  return end;
}

/** No context menu (Android, desktop) while a press runs. */
function noMenu(e: Event) {
  e.preventDefault();
}

/** How long a click after the release of a hold still belongs to it, unless a new press comes first. */
const CLICK_AFTER_HOLD_MS = 1000;

/**
 * Drops the click that follows the release of a hold (also a drag, a swipe through photos): the first click, until the next press begins or
 * `CLICK_AFTER_HOLD_MS` passed. WebKit can deliver that click well after the release (iOS holds it back
 * while it watches the page change; a loaded engine takes its time), and a fixed 100 ms let such a late
 * click act on what lies under the finger. A new press ends the swallowing, so the next tap acts.
 */
export function swallowClick() {
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    done();
  };
  // A finger that moved gives no click at all: the next press or the time ends the wait.
  const timer = setTimeout(done, CLICK_AFTER_HOLD_MS);
  function done() {
    clearTimeout(timer);
    document.removeEventListener('click', swallow, true);
    document.removeEventListener('pointerdown', done, true);
  }
  document.addEventListener('click', swallow, true);
  document.addEventListener('pointerdown', done, true);
}
