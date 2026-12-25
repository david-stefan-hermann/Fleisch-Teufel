import { useCallback, useState } from 'react';
import { clearTextSelection, closeKeyboard } from '@/lib/keyboard';

/**
 * The selection of a list page: whether it is on and the ids chosen. `ItemRow select` draws the rows,
 * `SelectionClose` ends it. An id that has gone meanwhile (another device, undo) stays in `chosen`: take what counts
 * from the page's records (`records.filter((r) => chosen.has(r.id))`).
 */
export function useSelection() {
  const [active, setActive] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const start = useCallback(() => {
    // The press that starts it must not leave marked text with the menu of iOS over the page.
    clearTextSelection();
    // The field goes; taken out of the page with the focus in it, WebKit would not say that the keyboard closes.
    closeKeyboard();
    setActive(true);
  }, []);
  const end = useCallback(() => {
    setActive(false);
    setChosen(new Set());
  }, []);
  const toggle = useCallback((ids: readonly string[], on: boolean) => {
    setChosen((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);
  return { active, chosen, start, end, toggle };
}
