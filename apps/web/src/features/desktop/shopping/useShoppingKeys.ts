import { useEffect, useRef } from 'react';
import { ALL_LISTS, historyOf } from '@/features/shopping/actions';
import type { HeadMenuItem } from '@/components/HeadMenu';
import { useShoppingUndo } from '@/features/shopping/useShoppingUndo';
import type { UserDb } from '@/db/dexie';

/** Where a key has a meaning of its own: fields, menus, a page of the phone's app. */
const OWN_KEYS = 'input, textarea, select, [contenteditable], [role="menu"], [data-phone]';
const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/** Whether this press is the page's: not typed into a field, no layer open, the key not held. */
function isForPage(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.repeat || e.altKey) return false;
  const at = e.target instanceof Element ? e.target : null;
  return !at?.closest(OWN_KEYS) && !document.querySelector(LAYER);
}

function useWindowKeys(handle: (e: KeyboardEvent) => boolean) {
  const latest = useRef(handle);
  useEffect(() => {
    latest.current = handle;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isForPage(e) && latest.current(e)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

const run = (item: HeadMenuItem) => {
  if (!('onSelect' in item) || item.disabled) return false;
  void item.onSelect?.();
  return true;
};

/**
 * Ctrl Z and Ctrl Y (or Ctrl Shift Z): "Rückgängig" and "Wiederholen" of the list or of the lists, whichever got its
 * latest step last.
 */
export function useUndoKeys(db: UserDb, listId: string | null, show: (id: string | null) => void) {
  const list = listId ?? ALL_LISTS;
  const ofList = useShoppingUndo(list, show);
  const ofLists = useShoppingUndo(ALL_LISTS, show);
  /** Whether the latest step was one of the lists (a list deleted or moved), also after another list shows. */
  const lists = useRef(false);
  useEffect(() => {
    const history = historyOf(db);
    let before = [history.last(list), history.last(ALL_LISTS)];
    return history.subscribe(() => {
      const now = [history.last(list), history.last(ALL_LISTS)];
      if (now[1] !== before[1]) lists.current = true;
      else if (now[0] !== before[0]) lists.current = false;
      before = now;
    });
  }, [db, list]);
  useWindowKeys((e) => {
    const key = e.key.toLowerCase();
    if (!(e.ctrlKey || e.metaKey) || (key !== 'z' && key !== 'y')) return false;
    const redo = key === 'y' || e.shiftKey ? 1 : 0;
    const [first, second] = lists.current ? [ofLists, ofList] : [ofList, ofLists];
    return run(first[redo]) || run(second[redo]);
  });
}

/** Ctrl A marks all entries, Ctrl C copies and Delete deletes what is marked or chosen. Each says whether it did. */
export function useEntryKeys(actions: { all: () => boolean; copy: () => boolean; remove: () => boolean }) {
  useWindowKeys((e) => {
    if (e.shiftKey) return false;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'a') return actions.all();
    // Text marked with the mouse is what is meant.
    if (mod && key === 'c') return window.getSelection()?.isCollapsed !== false && actions.copy();
    return !mod && key === 'delete' && actions.remove();
  });
}
