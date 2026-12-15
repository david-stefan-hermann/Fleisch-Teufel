import * as React from 'react';

type FocusHandler = (event: Event) => void;

/** What has the focus now. For an item of a menu it is the button of that menu: the item is gone later. */
function focusOrigin(): HTMLElement | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  const trigger = active.closest('[role="menu"]')?.getAttribute('aria-labelledby');
  return (trigger && document.getElementById(trigger)) || active;
}

/**
 * Dialogs and sheets here are opened by state, without a Radix trigger, so Radix has nothing to hand the
 * focus back to when they close and it would fall onto `body`. These handlers remember what had the focus
 * when the overlay opened and give it back, unless the caller's handler already decided (`preventDefault`),
 * the element is gone, or another overlay that opened meanwhile owns the focus.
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
      if (event.defaultPrevented || !el?.isConnected || el.closest('[aria-hidden="true"], [inert]')) return;
      event.preventDefault();
      el.focus();
    },
  };
}
