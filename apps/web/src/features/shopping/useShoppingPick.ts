import { useCallback, useMemo, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { addShoppingEntries } from '@/db/shopping';
import { MessageError } from '@/lib/api';
import { notify } from '@/lib/notify';
import type { UndoEntry } from '@/lib/undoHistory';
import { addedLabel, attempt, historyOf, remember } from './actions';

/** The search is no shopping page: a failure is a toast here. */
const tell = (message: string) => void notify.error(message);

/** What the food search does with a row while it writes on a shopping list. */
export interface ShoppingPick {
  /** The foods put on the list in this visit. */
  on: ReadonlySet<string>;
  toggle: (foodId: string, name: string) => void;
}

/**
 * The food search for a shopping list: a tap puts the food's name on the list, a second tap takes back the entry made
 * in this visit, never an older one of the same name. Null without a list.
 */
export function useShoppingPick(listId: string | null): ShoppingPick | null {
  const db = useDb();
  const [on, setOn] = useState<ReadonlySet<string>>(() => new Set());
  /** The write that put a food on the list: a second tap waits for it, however fast it comes. */
  const added = useRef(new Map<string, Promise<UndoEntry | null | undefined>>());

  const mark = useCallback(() => setOn(new Set(added.current.keys())), []);
  const toggle = useCallback(
    (foodId: string, name: string) => {
      if (listId === null) return;
      const before = added.current.get(foodId);
      if (before) {
        added.current.delete(foodId);
        mark();
        void attempt(tell, async () => {
          const entry = await before;
          if (entry) await historyOf(db).run(listId, entry);
        });
        return;
      }
      const write = attempt(tell, async () => {
        const { ids, undo } = await addShoppingEntries(db, listId, name);
        if (ids.length === 0) throw new MessageError('Die Einkaufsliste gibt es nicht mehr');
        return remember(db, listId, addedLabel(name, ids.length), undo);
      });
      added.current.set(foodId, write);
      mark();
      void write.then((entry) => {
        if (entry || added.current.get(foodId) !== write) return;
        added.current.delete(foodId);
        mark();
      });
    },
    [db, listId, mark],
  );
  return useMemo(() => (listId === null ? null : { on, toggle }), [listId, on, toggle]);
}
