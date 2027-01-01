/**
 * Amount wheels (`Wheel`) at a computer. The mouse wheel over them scrolls the page until one is clicked: then all wheels of
 * that amount are ready (number and unit), a notch is a row, until a click elsewhere or Esc. With the button held a wheel
 * always turns: it follows the pointer, also beyond its edge, and snaps in when it is let go.
 *
 * The state stands at the common frame of the wheels (`data-turning`), not at a wheel: the one of the number is built anew
 * when the unit changes. The look is in `desktop.css`.
 */
import { swallowClick } from '@/components/hold';

/** The height of a row (`ROW` in `Wheel.tsx`). */
const ROW = 44;
/** From here on it is a drag, below a click on a row. */
const DRAG_PX = 4;
const LAND_MS = 140;

const wheelAt = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('.wheel') : null);
/** The frame around the wheels of an amount. */
const setOf = (wheel: HTMLElement) => wheel.parentElement!.parentElement!;
const rowOf = (wheel: HTMLElement) => Math.round(wheel.scrollTop / ROW);

/**
 * The wheel counts only what a hand turns and holds its report back while the hand rests on it. It knows a hand only as a
 * finger, so the mouse lays one on it (Firefox at a computer has no `TouchEvent`).
 */
function finger(wheel: HTMLElement, on: boolean) {
  const touches = on ? [{ clientX: 0, clientY: 0 }] : [];
  wheel.dispatchEvent(
    Object.assign(new Event(on ? 'touchstart' : 'touchend', { bubbles: true }), { touches }),
  );
}

let ready: HTMLElement | null = null;
function setReady(next: HTMLElement | null) {
  if (next === ready) return;
  ready?.removeAttribute('data-turning');
  ready = next;
  ready?.setAttribute('data-turning', '');
}

/** The hand is on the wheel and has turned it to `top`. */
function turn(wheel: HTMLElement, top: number) {
  finger(wheel, true);
  wheel.scrollTop = top;
}

/** Ends the turning that still runs out. */
let finish: (() => void) | null = null;
/** Where it is running to: fast notches of the mouse wheel count from there. */
let landing: { wheel: HTMLElement; row: number } | null = null;

/** Turns to the row and lets go. */
function land(wheel: HTMLElement, row: number) {
  const from = wheel.scrollTop;
  const last = Math.round((wheel.scrollHeight - wheel.clientHeight) / ROW);
  const goal = Math.max(0, Math.min(last, row));
  const to = goal * ROW;
  landing = { wheel, row: goal };
  wheel.setAttribute('data-held', '');
  const start = performance.now();
  let frame = 0;
  let timer = 0;
  const release = () => {
    turn(wheel, to);
    // If it stood there already the browser reports nothing, and the last row would never arrive.
    wheel.dispatchEvent(new Event('scroll'));
    finger(wheel, false);
  };
  const end = () => {
    cancelAnimationFrame(frame);
    landing = null;
    wheel.removeAttribute('data-held');
    release();
    finish = () => {
      clearTimeout(timer);
      finish = null;
    };
    // An amount from the way here that arrives only now puts the wheel back: then once more.
    let checks = 10;
    const check = () => {
      if (!wheel.isConnected || --checks < 0) return finish?.();
      if (Math.abs(wheel.scrollTop - to) > 1) release();
      timer = window.setTimeout(check, 40);
    };
    timer = window.setTimeout(check, 40);
  };
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, now - start) / LAND_MS);
    turn(wheel, from + (to - from) * (1 - (1 - t) ** 3));
    if (t === 1) end();
    else frame = requestAnimationFrame(step);
  };
  finish = () => {
    end();
    finish?.();
  };
  frame = requestAnimationFrame(step);
}

/** A notch of the mouse wheel is a row; a touchpad reports small pieces, which add up to one. */
let rest = 0;
function roll(e: WheelEvent) {
  // Not `target`: Firefox sends the scrolling to the element before for a while after the mouse has moved on.
  const wheel = wheelAt(document.elementFromPoint(e.clientX, e.clientY));
  if (!wheel || !ready || setOf(wheel) !== ready || e.ctrlKey) return finish?.();
  // At the end of the wheel the page does not scroll on either.
  if (e.cancelable) e.preventDefault();
  if (document.documentElement.hasAttribute('data-wheel-held')) return;
  const px = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY;
  if (px * rest < 0) rest = 0;
  rest += px;
  const rows =
    Math.abs(px) >= 40 ? Math.sign(px) * Math.max(1, Math.round(Math.abs(px) / 100)) : Math.trunc(rest / ROW);
  if (!rows) return;
  rest = 0;
  const base = landing?.wheel === wheel ? landing.row : rowOf(wheel);
  finish?.();
  land(wheel, base + rows);
}

function hold(wheel: HTMLElement, e: PointerEvent) {
  const { clientY: y, pointerId } = e;
  const first = rowOf(wheel);
  const from = wheel.scrollTop;
  let turning = false;
  let frame = 0;
  let to = from;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    // Let go without it arriving here.
    if (ev.buttons === 0) return up(ev);
    if (!turning) {
      if (Math.abs(ev.clientY - y) < DRAG_PX) return;
      turning = true;
      // Only now: a plain click would go to the wheel instead of its row.
      wheel.setPointerCapture(pointerId);
      wheel.setAttribute('data-held', '');
      document.documentElement.setAttribute('data-wheel-held', '');
    }
    to = from + y - ev.clientY;
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        turn(wheel, to);
      });
  };
  const stop = (row?: number) => {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', up, true);
    window.removeEventListener('keydown', key, true);
    document.documentElement.removeAttribute('data-wheel-held');
    if (!turning) return;
    if (row === undefined) turn(wheel, to);
    land(wheel, row ?? rowOf(wheel));
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    if (turning) {
      swallowClick();
      // Let go very fast: the last move may never have arrived.
      if (ev.type === 'pointerup') to = from + y - ev.clientY;
    }
    stop();
  };
  /** Esc while dragging: back to the row of before. */
  const key = (k: KeyboardEvent) => {
    if (k.key !== 'Escape' || !turning) return;
    k.preventDefault();
    k.stopImmediatePropagation();
    window.addEventListener('pointerup', swallowClick, { capture: true, once: true });
    stop(first);
  };
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  window.addEventListener('keydown', key, true);
}

function onDown(e: PointerEvent) {
  const wheel = wheelAt(e.target);
  finish?.();
  setReady(wheel && setOf(wheel));
  if (wheel && e.pointerType === 'mouse' && e.button === 0) hold(wheel, e);
}
/** Who turns on or types has the last word. */
const onInput = () => finish?.();
function onKey(e: KeyboardEvent) {
  finish?.();
  if (e.key !== 'Escape' || !ready) return;
  const shown = ready.isConnected;
  setReady(null);
  // Used up, but not stopped: the wheel of the unit takes its choice back with the same key.
  if (shown) e.preventDefault();
}

/** Starts it for the desktop variant (once, by the frame); returns the end. */
export function startWheels(): () => void {
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('wheel', roll, { capture: true, passive: false });
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('input', onInput, true);
  return () => {
    finish?.();
    setReady(null);
    window.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('wheel', roll, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('input', onInput, true);
  };
}
