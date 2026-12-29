import { layoutHeight } from '@/lib/viewport';

/**
 * The on-screen keyboard, for the pages that make room for it (`Page followKeyboard`) and what has to give way to it.
 *
 * iOS leaves the layout viewport as it is and lays the keyboard over it; only `visualViewport` tells, often after the
 * keyboard has moved. A page that waits for it stands behind the keyboard until then, and iOS scrolls the field into sight
 * by itself, the page's head with it. So the room is made *before* the focus: `expectKeyboard` takes the height the
 * keyboard had last time on this device, `measure` corrects it once iOS reports. Newer versions of WebKit shrink the
 * layout viewport instead (`interactive-widget=resizes-content` in `index.html`): then nothing is covered and the room is 0.
 *
 * `--kb-height` on `<html>` counts only while a text field has the focus, so what iOS leaves behind after closing (WebKit bug
 * 297779) moves nothing. How far iOS has shifted the page (`offsetTop`) is never followed: `PageShell` takes it back, and a
 * page that did both jumped twice.
 */

/** Lower than every keyboard, higher than the bar iOS shows alone with a connected keyboard. */
const KEYBOARD_MIN_PX = 150;
/**
 * The bar iOS lays over the keyboard (arrows and tick). iOS 27 sometimes corrects itself right after the keyboard has come
 * and forgets the bar, which stays where it is: the field would stand behind it.
 */
const BAR_PX = 68;
/** How long the expected room is kept without a word from iOS: then there is no keyboard (a connected one). */
export const KEYBOARD_WAIT_MS = 2000;
/** After the last movement the field has come to rest. */
const REST_MS = 150;

const NO_KEYBOARD_INPUTS =
  '[type=checkbox], [type=radio], [type=file], [type=date], [type=time], [type=button], [type=submit], [type=range], [type=hidden]';

/** Whether the focus is in a field that opens the keyboard. */
export function isTyping(): boolean {
  const el = document.activeElement;
  return (
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !el.matches(NO_KEYBOARD_INPUTS)) ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

const upright = () => window.innerHeight >= window.innerWidth;
const heightKey = () => `ft.keyboard.${upright() ? 'upright' : 'side'}`;

function lastHeight(): number {
  try {
    const px = Number(localStorage.getItem(heightKey()));
    // Never more than two thirds of the screen: a value of another device or orientation.
    return px >= KEYBOARD_MIN_PX && px < layoutHeight() * 0.67 ? px : 0;
  } catch {
    return 0;
  }
}

function rememberHeight(px: number) {
  try {
    if (localStorage.getItem(heightKey()) !== String(px)) localStorage.setItem(heightKey(), String(px));
  } catch {
    /* private mode: the room follows the keyboard */
  }
}

/** `--kb-height` as written, in whole pixels. */
let written = 0;
/** The room is an expectation until then (`performance.now()`), 0: it is measured. */
let waitUntil = 0;
/** The height that is expected meanwhile. */
let expected = 0;
/** The layout viewport before the keyboard, to see one that shrinks it. */
let restLayout = 0;
let waiting: ReturnType<typeof setTimeout> | undefined;
let resting: ReturnType<typeof setTimeout> | undefined;

const moves = new Set<() => void>();
const rests = new Set<() => void>();

const listen = (to: Set<() => void>) => (listener: () => void) => {
  to.add(listener);
  return () => void to.delete(listener);
};
/** Called in the same task whenever the room for the keyboard has changed. */
export const onKeyboardMove = listen(moves);
/** Called once the room has not changed for a moment, and after the app came back to the front. */
export const onKeyboardRest = listen(rests);

function restSoon() {
  clearTimeout(resting);
  resting = setTimeout(() => {
    // Covered, or taken from the page itself by a newer WebKit.
    const height = Math.round(Math.max(written, restLayout - layoutHeight()));
    if (waitUntil === 0 && isTyping() && height >= KEYBOARD_MIN_PX) rememberHeight(height);
    rests.forEach((l) => l());
  }, REST_MS);
}

function write(height: number) {
  // iOS reports fractions; no shiver from them.
  if (Math.abs(written - height) <= 0.75) return;
  written = Math.round(height);
  document.documentElement.style.setProperty('--kb-height', `${written}px`);
  moves.forEach((l) => l());
  restSoon();
}

function keep(height: number) {
  const ms = KEYBOARD_WAIT_MS;
  expected = height;
  waitUntil = performance.now() + ms;
  clearTimeout(waiting);
  waiting = setTimeout(measure, ms + 10);
}

/** A newer WebKit made the page itself lower: `--kb-height` is 0, and the footer still has to know (`PageFooter`). */
const shrunk = (on: boolean) => document.documentElement.toggleAttribute('data-keyboard-shrinks', on);

/** Follows what the browser reports; a room that is only expected stays until the keyboard is there or time is up. */
export function measure(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  if (!isTyping()) {
    waitUntil = 0;
    clearTimeout(waiting);
    shrunk(false);
    return write(0);
  }
  shrunk(restLayout - layoutHeight() >= KEYBOARD_MIN_PX);
  // In the background iOS takes the keyboard away and brings it back with the app: the page stands still meanwhile.
  if (document.visibilityState === 'hidden') return;
  const layout = layoutHeight();
  const covered = Math.max(0, layout - vv.height);
  // On its way up it is lower than expected; another keyboard (emoji, without suggestions) differs by less.
  const here = Math.max(covered, restLayout - layout) >= Math.max(KEYBOARD_MIN_PX, expected * 0.8);
  if (!here && performance.now() < waitUntil) return;
  // Lower by exactly the bar: forgotten, not gone.
  const before = waitUntil > 0 ? expected : written;
  const forgotten = Math.abs(before - covered - BAR_PX) <= 2;
  waitUntil = 0;
  write(forgotten ? before : covered);
  restSoon();
}

/** Makes room for the keyboard that is about to open: call it right before the focus, inside the touch. */
export function expectKeyboard(): void {
  if (isTyping() || !window.visualViewport) return;
  restLayout = layoutHeight();
  const height = lastHeight();
  if (height === 0) return;
  keep(height);
  write(height);
}

/** Watches the keyboard for the signed-in app; returns the end of it. */
export function watchKeyboard(): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const focused = () => {
    if (waitUntil === 0 && written === 0) restLayout = layoutHeight();
    measure();
  };
  // The focus is still on its way during `focusout`: whether another field takes it shows right after.
  const blurred = () => queueMicrotask(measure);
  const shown = () => {
    if (document.visibilityState === 'hidden' || !isTyping()) return;
    keep(written);
    // Also when iOS reports nothing: once the wait is over.
    setTimeout(restSoon, KEYBOARD_WAIT_MS);
  };
  measure();
  vv.addEventListener('resize', measure);
  vv.addEventListener('scroll', measure);
  window.addEventListener('resize', measure);
  document.addEventListener('focusin', focused);
  document.addEventListener('focusout', blurred);
  document.addEventListener('visibilitychange', shown);
  return () => {
    clearTimeout(waiting);
    clearTimeout(resting);
    waitUntil = 0;
    written = 0;
    vv.removeEventListener('resize', measure);
    vv.removeEventListener('scroll', measure);
    window.removeEventListener('resize', measure);
    document.removeEventListener('focusin', focused);
    document.removeEventListener('focusout', blurred);
    document.removeEventListener('visibilitychange', shown);
    document.documentElement.style.removeProperty('--kb-height');
    shrunk(false);
  };
}

/** Whether the focus is in the entry field of a page (`EntryComposer`). */
export const isWritingEntry = () => document.activeElement?.closest('[data-composer-field]') != null;

/** For `useSyncExternalStore` with `isWritingEntry`: the focus came or went. */
export function subscribeTyping(listener: () => void): () => void {
  const later = () => queueMicrotask(listener);
  document.addEventListener('focusin', listener);
  document.addEventListener('focusout', later);
  return () => {
    document.removeEventListener('focusin', listener);
    document.removeEventListener('focusout', later);
  };
}

/** Takes the focus out of the field, so the keyboard goes. */
export function closeKeyboard(): void {
  if (!isTyping()) return;
  (document.activeElement as HTMLElement).blur();
  measure();
}

/** How long a second tap on the place of the first one is refused after a send closed the keyboard. */
const HOLD_MS = 450;
/** A second tap this close to the first one is the same place. */
const SAME_PLACE_PX = 30;

/**
 * Closes the keyboard after something was sent. The footer moves down with it, so a second tap on the arrow lands on what
 * moves into its place: for a moment no click at the place `tap` of the sending finger gets through. That ends as soon as
 * a text field has the focus again: the footer comes back up, and a tap there means the arrow. Sent by the return key (no
 * finger) or without a keyboard (nothing moves) nothing is held.
 */
export function closeKeyboardAfterSend(tap?: { x: number; y: number }): void {
  const moves = written > 0 && isTyping();
  closeKeyboard();
  if (!moves || !tap) return;
  const swallow = (e: MouseEvent) => {
    if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > SAME_PLACE_PX) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  const release = () => {
    clearTimeout(timer);
    document.removeEventListener('click', swallow, true);
    document.removeEventListener('focusin', typing);
  };
  const typing = () => {
    if (isTyping()) release();
  };
  document.addEventListener('click', swallow, true);
  document.addEventListener('focusin', typing);
  const timer = setTimeout(release, HOLD_MS);
}

/**
 * For the `mousedown` of a press beside the field: the focus stays in it, so the keyboard does not close under the finger.
 * `mousedown` moves the focus, also after a touch; a prevented `pointerdown` would take the click away in WebKit. Not for
 * another field, nor for what opens a menu: that takes the focus and gives it back to its button, never to the field (iOS
 * would open no keyboard for it).
 */
export function keepFocus(e: { target: EventTarget | null; preventDefault: () => void }): void {
  if (!(e.target as Element).closest('input, textarea, [data-composer-field], [aria-haspopup="menu"]'))
    e.preventDefault();
}

/** Whether text is marked in this field (the finger may be on one of the handles). */
export function hasMarkedText(field: Element): boolean {
  if (field instanceof HTMLTextAreaElement) return field.selectionStart !== field.selectionEnd;
  return window.getSelection()?.isCollapsed === false;
}

/** Ends a text selection of the page, with the menu iOS shows over it; never one inside a text field. */
export function clearTextSelection(): void {
  if (!isTyping()) window.getSelection()?.removeAllRanges();
}
