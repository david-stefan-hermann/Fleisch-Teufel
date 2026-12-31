import { useEffect, useRef } from 'react';

/** Where a key has a meaning of its own: fields, menus, windows, a page of the phone's app beside the table. */
const OWN_KEYS = 'input, textarea, select, [contenteditable], [role="menu"], [data-phone]';
const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"]';

export interface DiaryKeyActions {
  /** Each says whether there was something to do. */
  copy: (row: string[] | null) => boolean;
  /** `mealId`: the meal under the pointer or with the focus. */
  paste: (mealId: string | null) => boolean;
  remove: () => boolean;
  all: () => boolean;
}

/**
 * The keys of the diary beside those of its table: copy, paste, delete, choose all. Read at the press. Backspace deletes
 * only on a row with the focus (`DiaryTable`): elsewhere it is no key anybody presses to delete an entry.
 */
export function useDiaryKeys(actions: DiaryKeyActions) {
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
      let done = false;
      if (mod && key === 'c') {
        // Text marked with the mouse is what is meant.
        if (window.getSelection()?.isCollapsed === false) return;
        done = copy(at?.closest<HTMLElement>('tr[data-pick]')?.dataset.row?.split(' ') ?? null);
      } else if (mod && key === 'v') {
        const meal = document.querySelector<HTMLElement>('[data-meal]:hover') ?? at?.closest('[data-meal]');
        done = paste(meal instanceof HTMLElement ? (meal.dataset.meal ?? null) : null);
      } else if (mod && key === 'a') done = all();
      else if (!mod && key === 'delete') done = remove();
      if (done) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
