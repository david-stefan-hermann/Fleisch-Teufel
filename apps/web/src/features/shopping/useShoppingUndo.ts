import { useSyncExternalStore } from 'react';
import { useDb } from '@/app/session';
import type { HeadMenuItem } from '@/components/HeadMenu';
import type { UndoEntry } from '@/lib/undoHistory';
import { attempt, historyOf, rowOf } from './actions';

/**
 * "Rückgängig" and "Wiederholen" for the ⋯ of a shopping page, each naming its step. `scope`: what the page shows, a list
 * or `ALL_LISTS`. `show` brings a row into sight: called with null at the tap, so the same row can be shown twice, then
 * with the first row that came back or changed.
 */
export function useShoppingUndo(
  scope: string,
  show: (id: string | null) => unknown,
): [HeadMenuItem, HeadMenuItem] {
  const db = useDb();
  const history = historyOf(db);
  const last = useSyncExternalStore(history.subscribe, () => history.last(scope));
  const undone = useSyncExternalStore(history.subscribe, () => history.lastUndone(scope));
  const step = async (entry: UndoEntry, write: () => Promise<void>) => {
    show(null);
    const done = await attempt(scope, () => write().then(() => true));
    if (!done) return;
    await attempt(scope, async () => {
      const row = await rowOf(db, entry.records);
      if (row) await show(row);
    });
  };
  return [
    {
      kind: 'undo',
      label: 'Rückgängig',
      note: last?.label,
      disabled: last === null,
      onSelect: () => last && step(last, () => history.run(scope, last)),
    },
    {
      kind: 'redo',
      label: 'Wiederholen',
      note: undone?.label,
      disabled: undone === null,
      onSelect: () => undone && step(undone, () => history.redo(scope, undone)),
    },
  ];
}
