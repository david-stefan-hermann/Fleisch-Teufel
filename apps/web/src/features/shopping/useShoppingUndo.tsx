import { useCallback, useSyncExternalStore } from 'react';
import { useDb } from '@/app/session';
import type { HeadMenuItem } from '@/components/HeadMenu';
import { ShakeUndo } from '@/components/ShakeUndo';
import type { UndoEntry } from '@/lib/undoHistory';
import { attempt, historyOf } from './actions';

/**
 * Taking back on a shopping page: `item` for its ⋯, `shake` to render (shaking the phone, which asks first). `scope`: what
 * the page shows, a list or `ALL_LISTS`.
 */
export function useShoppingUndo(scope: string) {
  const db = useDb();
  const history = historyOf(db);
  const last = useSyncExternalStore(history.subscribe, () => history.last(scope));
  const undo = useCallback(
    (entry: UndoEntry) => attempt(scope, () => history.run(scope, entry)),
    [history, scope],
  );
  const item: HeadMenuItem = {
    kind: 'undo',
    label: 'Rückgängig',
    note: last?.label,
    disabled: last === null,
    onSelect: () => last && undo(last),
  };
  return { item, shake: <ShakeUndo last={last} onUndo={undo} /> };
}
