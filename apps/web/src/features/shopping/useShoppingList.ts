import {
  buildShoppingList,
  byPosition,
  type ShoppingEntry,
  type ShoppingList,
  type ShoppingListView,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { leaveShoppingList, readShoppingDraft, readShoppingList, setShoppingDone } from '@/db/shopping';
import { attempt } from './actions';

export interface OpenShoppingList {
  /** Null: a new list that is only its draft. */
  list: ShoppingList | null;
  view: ShoppingListView;
}

const EMPTY = buildShoppingList('', { groups: [], items: [], checks: [], photos: [] });

/** The list and what it shows; null when this device has neither a living record nor a draft of it. */
export function useShoppingList(listId: string): OpenShoppingList | null | undefined {
  const db = useDb();
  return useLiveQuery(
    // One transaction: the first entry of a new list ends the draft and makes the record at the same moment.
    () =>
      db.transaction(
        'r',
        [db.shoppingLists, db.shoppingGroups, db.shoppingItems, db.shoppingChecks, db.shoppingPhotos, db.kv],
        async (): Promise<OpenShoppingList | null> => {
          const found = await readShoppingList(db, listId);
          if (found) return found.list.deleted ? null : found;
          return (await readShoppingDraft(db, listId))?.isNew ? { list: null, view: EMPTY } : null;
        },
      ),
    [db, listId],
  );
}

const leaving = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * A new list left without an entry and a name goes (`leaveShoppingList`), once the page is really gone. The list and the
 * food search opened from it both call this, from their first render on: the way between them is no leaving.
 */
export function useLeaveShoppingList(listId: string | null): void {
  const db = useDb();
  useEffect(() => {
    if (listId === null) return;
    clearTimeout(leaving.get(listId));
    return () => {
      // A moment later: a page that mounts again at once (React's strict mode) keeps its draft.
      leaving.set(
        listId,
        setTimeout(() => {
          leaving.delete(listId);
          leaveShoppingList(db, listId).catch(() => {
            // Signed out meanwhile: the device database is closed, the empty draft harms nobody.
          });
        }, 0),
      );
    };
  }, [db, listId]);
}

/** How long a ticked row still stands where it was. */
const SETTLE_MS = 800;
const NONE: ReadonlyMap<string, number | null> = new Map();

/**
 * Ticking: the tick is written at once, but the row keeps its place for `SETTLE_MS`, so a wrong tap can be taken back
 * and the next row does not slip under the finger. Every further tick starts that time again for all of them.
 */
export function useTicks(view: ShoppingListView) {
  const db = useDb();
  /** `doneAt` before the first tick, by entry: it says where the row stands meanwhile. */
  const [held, setHeld] = useState(NONE);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const tick = useCallback(
    (entry: ShoppingEntry, done: boolean) => {
      const { id } = entry.item;
      setHeld((all) => (all.has(id) ? all : new Map(all).set(id, entry.doneAt)));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setHeld(NONE), SETTLE_MS);
      void attempt(() => setShoppingDone(db, id, done));
    },
    [db],
  );
  return { shown: useMemo(() => holdPlaces(view, held), [view, held]), tick };
}

/** Every entry the list shows, in its order. */
export const entriesOf = (view: ShoppingListView): ShoppingEntry[] => [
  ...view.ungrouped,
  ...view.groups.flatMap((g) => g.entries),
  ...view.done,
];

/** The view with the `held` entries where their former `doneAt` puts them; the entries themselves are the new ones. */
export function holdPlaces(
  view: ShoppingListView,
  held: ReadonlyMap<string, number | null>,
): ShoppingListView {
  const all = entriesOf(view);
  if (!all.some((e) => held.has(e.item.id))) return view;
  const placeOf = (e: ShoppingEntry) => (held.has(e.item.id) ? held.get(e.item.id)! : e.doneAt);
  const open = all.filter((e) => placeOf(e) === null).sort((a, b) => byPosition(a.item, b.item));
  const groups = view.allGroups.map((group) => ({
    group,
    entries: open.filter((e) => e.item.groupId === group.id),
  }));
  const grouped = new Set(groups.flatMap((g) => g.entries));
  return {
    ...view,
    ungrouped: open.filter((e) => !grouped.has(e)),
    groups: groups.filter((g) => g.entries.length > 0),
    done: all
      .filter((e) => placeOf(e) !== null)
      .sort((a, b) => placeOf(b)! - placeOf(a)! || byPosition(a.item, b.item)),
  };
}
