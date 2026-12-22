import * as React from 'react';

type FocusHandler = (event: Event) => void;

const TAPPABLE =
  'button, a[href], input, select, textarea, summary, [role="button"], [role="menuitem"], [tabindex]:not([tabindex="-1"])';

/**
 * What a finger or the mouse pressed last (for an item of a menu: the menu's button). Safari (and WebKit in
 * general) gives a tapped or clicked button no focus, so when an overlay opens from a tap
 * `document.activeElement` is `body`; this is the element the person acted on instead. A key press clears
 * it: then the focus itself tells.
 */
let pressed: HTMLElement | null = null;
/** What lost the focus last: the opener when a field of the new layer took it first (`autoFocus`). */
let blurred: HTMLElement | null = null;
/** Whether the last input was a finger or the mouse (a pointer press) rather than a key. */
let pointerLast = false;
/** Whether it was a key (neither right after a page load). */
let keyLast = false;
let listening = false;

function listen() {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest(TAPPABLE) : null;
      pressed = target instanceof HTMLElement ? menuTrigger(target) : null;
      pointerLast = true;
      keyLast = false;
    },
    true,
  );
  document.addEventListener(
    'focusout',
    (event) => {
      if (event.target instanceof HTMLElement) blurred = event.target;
    },
    true,
  );
  document.addEventListener(
    'keydown',
    () => {
      pressed = null;
      pointerLast = false;
      keyLast = true;
    },
    true,
  );
}
listen();

/** Whether a key led here, not a finger, the mouse or an address: a new page then puts the focus where the keyboard goes on. */
export const ledByKey = () => keyLast;

/** For an item of a menu it is the button of that menu: the item is gone later. */
function menuTrigger(el: HTMLElement): HTMLElement {
  const trigger = el.closest('[role="menu"]')?.getAttribute('aria-labelledby');
  return (trigger && document.getElementById(trigger)) || el;
}

/**
 * What has the focus now, else what was pressed last (WebKit focuses no tapped button). A field inside the
 * opening layer (`inside`) that took the focus on mount (`autoFocus`) is no origin: then what it took the
 * focus from, else what was pressed.
 */
export function focusOrigin(inside?: Element | null): HTMLElement | null {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) {
    if (!inside?.contains(active)) return menuTrigger(active);
    if (blurred?.isConnected && !inside.contains(blurred)) return menuTrigger(blurred);
  }
  return pressed?.isConnected && !inside?.contains(pressed) ? pressed : null;
}

/**
 * Puts the focus back on `el` after a layer closed. Led by a key it is a plain `focus()` (the browser shows
 * the keyboard ring); led by a finger or the mouse it asks for no ring (`focusVisible: false`): Chromium and
 * WebKit carry `:focus-visible` from the item that had the focus inside the layer over to a focus set by
 * script, so a select chosen with the mouse kept the red ring on its field. Keyboard users see the ring, a
 * finger does not.
 */
export function focusBack(el: HTMLElement | null) {
  if (!el?.isConnected) return;
  el.focus({ preventScroll: true, ...(pointerLast && { focusVisible: false }) });
}

/** Whether the element can take the focus back: still in the page, not hidden or inert. */
function canFocus(el: HTMLElement | null): el is HTMLElement {
  return !!el?.isConnected && !el.closest('[aria-hidden="true"], [inert]');
}

/**
 * Gives the focus back to `el` (through `focusBack`: the ring only when a key led here). Right away when it can take it; WebKit may still hold the page hidden or
 * inert at that moment (the closing layer cleans up in the same task), so it tries once more on the next
 * frame, unless something else took the focus meanwhile.
 */
export function returnFocus(el: HTMLElement | null) {
  if (!el) return;
  if (canFocus(el)) focusBack(el);
  if (document.activeElement === el) return;
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (canFocus(el)) focusBack(el);
  });
}

/**
 * Dialogs and sheets here are opened by state, without a Radix trigger, so Radix has nothing to hand the
 * focus back to when they close and it would fall onto `body`. These handlers remember what had the focus
 * (or was tapped) when the overlay opened and give it back, unless the caller's handler already decided
 * (`preventDefault`), the element is gone, or another overlay that opened meanwhile owns the focus.
 */
export function useFocusReturn(onOpenAutoFocus?: FocusHandler, onCloseAutoFocus?: FocusHandler) {
  const opener = React.useRef<HTMLElement | null>(null);
  // The layer's node, attached in the commit that mounts it: a field with `autoFocus` took the focus just
  // before, and then Radix sends no `onOpenAutoFocus` at all (the focus is already inside). Once per opening.
  const ref = React.useCallback((node: HTMLElement | null) => {
    if (node && !opener.current) opener.current = focusOrigin(node);
  }, []);
  return {
    ref,
    onOpenAutoFocus: (event: Event) => {
      opener.current = focusOrigin(event.target instanceof Element ? event.target : null);
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event);
      const el = opener.current;
      opener.current = null;
      if (event.defaultPrevented || !el?.isConnected) return;
      event.preventDefault();
      returnFocus(el);
    },
  };
}

/**
 * Swallows the one click a tap outside an open menu still sends. A finger closes the menu on `pointerdown`,
 * which gives the page its pointers back; the browser sends the click of that tap only after the finger
 * lifts, so the row under the finger opened as well (a tap to close a menu went through to the page). The
 * click is stopped on `window` in the capture phase, for at most `ms` (a finger that scrolls sends none).
 */
export function swallowNextClick(win: Window = window, ms = 800): void {
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    done();
  };
  const done = () => {
    win.removeEventListener('click', stop, true);
    win.clearTimeout(timer);
  };
  win.addEventListener('click', stop, true);
  const timer = win.setTimeout(done, ms);
}
