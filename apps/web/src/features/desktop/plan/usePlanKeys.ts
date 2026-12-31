import { useEffect, useRef } from 'react';

/** Where a key has a meaning of its own: fields, menus, windows, the search beside the week. */
const OWN_KEYS = 'input, textarea, select, [contenteditable], [role="menu"], [data-phone]';
/** Open ones: a menu that is fading out no longer has the keys. */
const LAYER = ':is([role="dialog"], [role="alertdialog"], [role="menu"]):not([data-state="closed"])';

export interface PlanKeyActions {
  /** `card`: the key of the card with the focus. Each says whether there was something to do. */
  copy: (card: string | null) => boolean;
  /** The cell or the day (`data-cell`, `data-day`) with the focus or under the pointer. */
  paste: (at: { cell?: string; day?: string } | null) => boolean;
  remove: (card: string | null) => boolean;
  all: () => boolean;
}

const placeOf = (el: Element | null | undefined) => {
  const place = el?.closest<HTMLElement>('[data-cell], [data-day]');
  return place ? { cell: place.dataset.cell, day: place.dataset.day } : null;
};

/** The keys of the week plan beside those of a card: copy, paste, delete, choose all. A held key does nothing twice. */
export function usePlanKeys(actions: PlanKeyActions) {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.shiftKey) return;
      const at = e.target instanceof Element ? e.target : null;
      if (at?.closest(OWN_KEYS) || document.querySelector(LAYER)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const { copy, paste, remove, all } = latest.current;
      const card = at?.closest<HTMLElement>('[data-pick]')?.dataset.pick ?? null;
      let done = false;
      if (mod && key === 'c') {
        // Text marked with the mouse is what is meant.
        if (window.getSelection()?.isCollapsed === false) return;
        done = copy(card);
      } else if (mod && key === 'v')
        done = paste(
          // Where the keyboard is, else where the mouse is.
          (at?.matches(':focus-visible') ? placeOf(at) : null) ??
            placeOf([...document.querySelectorAll('[data-cell]:hover, [data-day]:hover')].at(-1)) ??
            placeOf(at),
        );
      else if (mod && key === 'a') done = all();
      else if (!mod && (key === 'delete' || (key === 'backspace' && card !== null))) done = remove(card);
      if (done) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
