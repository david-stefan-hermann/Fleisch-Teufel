import { buildShoppingList, type ShoppingList, type ShoppingListView } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { useDb } from '@/app/session';
import { leaveShoppingList, readShoppingDraft, readShoppingList } from '@/db/shopping';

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
