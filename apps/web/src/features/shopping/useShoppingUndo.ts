import { useSyncExternalStore } from 'react';
import { useDb } from '@/app/session';
import type { UndoEntry } from '@/lib/undoHistory';
import { attempt, historyOf, rowOf } from './actions';

/**
 * Taking back on a shopping page, the props of its `UndoButton`. `scope`: what the page shows, a list or `ALL_LISTS`.
 * `show` brings a row into sight: called with null at the tap, so the same row can be shown twice, then with the first
 * row that came back or changed.
 */
export function useShoppingUndo(scope: string, show: (id: string | null) => unknown) {
  const db = useDb();
  const history = historyOf(db);
  const last = useSyncExternalStore(history.subscribe, () => history.last(scope));
  const onUndo = async (entry: UndoEntry) => {
    show(null);
    const done = await attempt(scope, () => history.run(scope, entry).then(() => true));
    // Not waited for: the next tap already counts.
    if (!done) return;
    void attempt(scope, async () => {
      const row = await rowOf(db, entry.records ?? []);
      if (row) await show(row);
    });
  };
  return { last, onUndo };
}
