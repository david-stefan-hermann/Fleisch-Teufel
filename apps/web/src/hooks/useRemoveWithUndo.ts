import { useCallback, useEffect, useRef } from 'react';
import { notify } from '@/lib/notify';

/** `item` back at `index` of `items`; at the end when the list got shorter meanwhile. */
export function reinsertAt<T>(items: readonly T[], index: number, item: T): T[] {
  const next = [...items];
  next.splice(Math.min(index, next.length), 0, item);
  return next;
}

/**
 * The list of a draft with every stored part it lacks back at its place (the "Wiederherstellen" of the diary
 * group page and the package page): `current` as the draft holds it, `stored` the parts as logged, `idOf` the
 * id of a stored part (null for a part added in the draft). A kept part stays as it is now, an added one
 * where it stands; a missing stored part comes back before the next stored part that follows it.
 */
export function restoreInto<T>(
  current: readonly T[],
  stored: readonly T[],
  idOf: (item: T) => string | null,
): T[] {
  const kept = new Set(current.map(idOf).filter((id): id is string => id !== null));
  const at = new Map(stored.map((item, i) => [idOf(item), i]));
  const out: T[] = [];
  let next = 0;
  const bringUpTo = (end: number) => {
    for (; next < end; next++) {
      const s = stored[next]!;
      if (!kept.has(idOf(s)!)) out.push(s);
    }
  };
  for (const item of current) {
    const id = idOf(item);
    const pos = id === null ? undefined : at.get(id);
    if (pos !== undefined) {
      bringUpTo(pos);
      next = Math.max(next, pos + 1);
    }
    out.push(item);
  }
  bringUpTo(stored.length);
  return out;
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

  /**
   * Brings back every part removed so far ("Wiederherstellen" in the ⋯ of "Meal eintragen", "Training
   * eintragen", the diary group page and the package page): `all` is the full list as the page holds it again (the left out parts at their places,
   * the kept ones as they are now). The removal toasts close; one undo toast (`message`) leaves the
   * restored parts out again, edits made meanwhile stay. `keyOf` tells the parts apart (default: the
   * part itself).
   */
  const restore = useCallback((all: T[], message: string, keyOf: (item: T) => unknown = (item) => item) => {
    const { items: now, put: write } = latest.current;
    const keptKeys = new Set(now.map(keyOf));
    const restored = new Set(all.map(keyOf).filter((k) => !keptKeys.has(k)));
    if (restored.size === 0) return;
    for (const t of toasts.current) notify.dismiss(t);
    toasts.current.clear();
    latest.current = { items: all, put: write };
    write(all);
    const id = notify.undo(message, () => {
      toasts.current.delete(id);
      if (!mounted.current) return;
      const current = latest.current;
      const rest = current.items.filter((item) => !restored.has(keyOf(item)));
      latest.current = { items: rest, put: current.put };
      current.put(rest);
    });
    toasts.current.add(id);
  }, []);

  /** Closes the open undo toasts (before the page leaves after saving or deleting). */
  const dismiss = useCallback(() => {
    for (const t of toasts.current) notify.dismiss(t);
    toasts.current.clear();
  }, []);

  return { remove, restore, dismiss };
}
