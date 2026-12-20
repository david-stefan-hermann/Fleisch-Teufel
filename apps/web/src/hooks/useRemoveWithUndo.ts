import { useCallback, useEffect, useRef } from 'react';
import { notify } from '@/lib/notify';

/** `item` back at `index` of `items`; at the end when the list got shorter meanwhile. */
export function reinsertAt<T>(items: readonly T[], index: number, item: T): T[] {
  const next = [...items];
  next.splice(Math.min(index, next.length), 0, item);
  return next;
}

/**
 * Removing a part of an editor's draft (an ingredient of the meal editor, the diary group editor or the
 * AI review; an activity of the training editor or the package page) or leaving one out of a logging
 * ("Meal eintragen", "Training eintragen"): the part leaves the list at once and the toast „„…“ entfernt“
 * with "Rückgängig" puts it back at its place, into the list as it is then (edits made after the removal
 * stay). Every part can go, the last one too: the page disables what needs a part. Nothing is saved
 * here: `put` writes the list into the page's draft or state.
 *
 * The undo lives only as long as the form: unmounting it (saved, deleted, left, remounted after
 * "Neu laden") closes those toasts, and `dismiss()` closes them before the page leaves by itself, so
 * "Rückgängig" never writes a draft for a form that is gone.
 */
export function useRemoveWithUndo<T>(items: readonly T[], put: (items: T[]) => void) {
  // The list and its writer of the newest render, for an undo that comes after further edits.
  const latest = useRef({ items, put });
  useEffect(() => {
    latest.current = { items, put };
  });
  const toasts = useRef(new Set<string | number>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const open = toasts.current;
    return () => {
      mounted.current = false;
      for (const t of open) notify.dismiss(t);
      open.clear();
    };
  }, []);

  /** Removes the part at `index`; `name` names it in the toast. */
  const remove = useCallback((index: number, name: string) => {
    const { items: now, put: write } = latest.current;
    const item = now[index];
    if (item === undefined) return;
    const rest = now.filter((_, j) => j !== index);
    latest.current = { items: rest, put: write };
    write(rest);
    const id = notify.undo(`„${name}“ entfernt`, () => {
      toasts.current.delete(id);
      if (!mounted.current) return;
      const current = latest.current;
      const back = reinsertAt(current.items, index, item);
      latest.current = { items: back, put: current.put };
      current.put(back);
    });
    toasts.current.add(id);
  }, []);

  /** Closes the open undo toasts (before the page leaves after saving or deleting). */
  const dismiss = useCallback(() => {
    for (const t of toasts.current) notify.dismiss(t);
    toasts.current.clear();
  }, []);

  return { remove, dismiss };
}
