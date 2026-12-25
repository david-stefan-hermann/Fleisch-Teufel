import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import type { UserDb } from '@/db/dexie';
import { isShoppingUnfinished } from '@/db/shopping';
import { forgetOpenList, listToResume } from '@/lib/resumeList';

/** Decided once, as the app starts; null as soon as it is settled, so no later way to the diary leads into the list. */
let candidate = listToResume(window.location);

/**
 * Leads a cold start back into the shopping list that was open (`lib/resumeList.ts`), if there is still something to do on it.
 * True until that is settled: the diary would flash up otherwise.
 */
export function useResumeList(db: UserDb | null): boolean {
  const navigate = useNavigate();
  const [listId, setListId] = useState(candidate);
  useEffect(() => {
    // Signed out: whoever signs in now did not come from the list.
    if (!db) candidate = null;
    if (!db || listId === null) return;
    let gone = false;
    void (async () => {
      const open = await isShoppingUnfinished(db, listId).catch(() => false);
      if (gone) return;
      candidate = null;
      if (open) {
        // The way a person takes there, so back leads out again and not to and fro between list and overview.
        await navigate({ to: '/more', replace: true });
        await navigate({ to: '/shopping' });
        await navigate({ to: '/shopping/$listId', params: { listId } });
      } else forgetOpenList();
      setListId(null);
    })();
    return () => {
      gone = true;
    };
  }, [db, listId, navigate]);
  return db !== null && listId !== null;
}
