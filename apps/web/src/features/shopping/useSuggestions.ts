import {
  allEntries,
  shoppingTextKey,
  splitEntries,
  suggestEntries,
  type KnownEntry,
  type ShoppingListView,
} from '@ft/shared';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useDb } from '@/app/session';
import { readKnownEntries } from '@/db/shopping';
import { isWritingEntry, subscribeTyping } from '@/lib/keyboard';

/**
 * What the field of a list suggests for the line being typed (`EntryComposer suggest`): what was bought before, on any list,
 * without what is open on this one or stands in the field. Read once when typing begins, not with every change. Undefined while nothing
 * was ever ticked on this device (`known`): then there is no row for it.
 */
export function useSuggestions(view: ShoppingListView, draft: string, known: boolean) {
  const db = useDb();
  const typing = useSyncExternalStore(subscribeTyping, isWritingEntry);
  const [entries, setEntries] = useState<readonly KnownEntry[]>([]);
  useEffect(() => {
    if (!typing || !known) return;
    let gone = false;
    readKnownEntries(db).then(
      (found) => {
        if (!gone) setEntries(found);
      },
      () => {
        // Unreadable: it is typed as always.
      },
    );
    return () => {
      gone = true;
    };
  }, [db, typing, known]);
  const open = useMemo(
    () => allEntries(view).flatMap((e) => (e.doneAt === null ? [shoppingTextKey(e.item.text)] : [])),
    [view],
  );
  return useMemo(() => {
    if (!known) return undefined;
    const taken = new Set([...open, ...splitEntries(draft).map(shoppingTextKey)]);
    return (line: string) => suggestEntries(entries, line, taken);
  }, [known, entries, open, draft]);
}
