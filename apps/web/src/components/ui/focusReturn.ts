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
let listening = false;

function listen() {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest(TAPPABLE) : null;
      pressed = target instanceof HTMLElement ? menuTrigger(target) : null;
    },
    true,
  );
  document.addEventListener(
    'keydown',
    () => {
      pressed = null;
    },
    true,
  );
}
listen();

/** For an item of a menu it is the button of that menu: the item is gone later. */
function menuTrigger(el: HTMLElement): HTMLElement {
  const trigger = el.closest('[role="menu"]')?.getAttribute('aria-labelledby');
  return (trigger && document.getElementById(trigger)) || el;
}

/** What has the focus now, else what was pressed last (WebKit focuses no tapped button). */
export function focusOrigin(): HTMLElement | null {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) return menuTrigger(active);
  return pressed?.isConnected ? pressed : null;
}

/** Whether the element can take the focus back: still in the page, not hidden or inert. */
function canFocus(el: HTMLElement | null): el is HTMLElement {
  return !!el?.isConnected && !el.closest('[aria-hidden="true"], [inert]');
}

/**
 * Gives the focus back to `el`. Right away when it can take it; WebKit may still hold the page hidden or
 * inert at that moment (the closing layer cleans up in the same task), so it tries once more on the next
 * frame, unless something else took the focus meanwhile.
 */
export function returnFocus(el: HTMLElement | null) {
  if (!el) return;
  if (canFocus(el)) el.focus();
  if (document.activeElement === el) return;
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (canFocus(el)) el.focus();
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
  return {
    onOpenAutoFocus: (event: Event) => {
      opener.current = focusOrigin();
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
