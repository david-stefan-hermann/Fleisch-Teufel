import { useCallback, useMemo, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import type { UndoStep } from '@/db/dexie';
import { addShoppingEntries } from '@/db/shopping';
import { runUndo } from '@/db/undo';
import { MessageError } from '@/lib/api';
import { attempt } from './actions';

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
  const added = useRef(new Map<string, Promise<UndoStep[] | undefined>>());

  const mark = useCallback(() => setOn(new Set(added.current.keys())), []);
  const toggle = useCallback(
    (foodId: string, name: string) => {
      if (listId === null) return;
      const before = added.current.get(foodId);
      if (before) {
        added.current.delete(foodId);
        mark();
        void attempt(async () => runUndo(db, (await before) ?? []));
        return;
      }
      const write = attempt(async () => {
        const { ids, undo } = await addShoppingEntries(db, listId, name);
        if (ids.length === 0) throw new MessageError('Die Einkaufsliste gibt es nicht mehr');
        return undo;
      });
      added.current.set(foodId, write);
      mark();
      void write.then((undo) => {
        if (undo || added.current.get(foodId) !== write) return;
        added.current.delete(foodId);
        mark();
      });
    },
    [db, listId, mark],
  );
  return useMemo(() => (listId === null ? null : { on, toggle }), [listId, on, toggle]);
}
