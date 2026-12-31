import { useEffect, useRef } from 'react';

/** Where a key has a meaning of its own: fields, menus, windows, a page of the phone's app beside the list. */
const OWN_KEYS = 'input, textarea, select, [contenteditable], [role="menu"], [data-phone]';
const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/** What the page does; each says whether there was something to do. “All” is the list's own (`ListTile`). */
export interface ListKeyActions {
  /** `row`: the key of the row with the focus, else of the chosen one, both only while the list shows them. */
  copy: (row: string | null) => boolean;
  paste: () => boolean;
  /** `row`: the key of the row with the focus. */
  remove: (row: string | null) => boolean;
}

/**
 * The keys of a list beside those of its table: copy, paste, delete, choose all, as in the diary. A key held down deletes
 * once, Backspace only on a row with the focus. They rest in fields, menus, windows and the editor beside the list, and
 * Ctrl C while text is marked.
 */
export function useListKeys(actions: (ListKeyActions & { all: () => boolean }) | null) {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.shiftKey) return;
      if (!latest.current) return;
      const at = e.target instanceof Element ? e.target : null;
      if (at?.closest(OWN_KEYS) || document.querySelector(LAYER)) return;
      const row = at?.closest<HTMLElement>('tr[data-pick]')?.dataset.pick ?? null;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const { copy, paste, remove, all } = latest.current;
      let done = false;
      if (mod && key === 'c') {
        if (window.getSelection()?.isCollapsed === false) return;
        done = copy(row);
      } else if (mod && key === 'v') done = paste();
      else if (mod && key === 'a') done = all();
      else if (!mod && (key === 'delete' || (key === 'backspace' && row !== null))) done = remove(row);
      if (done) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
