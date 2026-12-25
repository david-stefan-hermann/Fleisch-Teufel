import { useEffect } from 'react';
import { useSession } from '@/app/session';
import { forgetOpenList, markOpenList } from '@/lib/resumeList';

/** What other devices and programs wrote is fetched this often at most while the list is in front. */
const REFRESH_MS = 60_000;
const LOOK_MS = 10_000;

/**
 * While a list is open: it is fetched anew as it opens and then once a minute, unless a sync ran anyway; and the next start of
 * the app leads back into it (`lib/resumeList.ts`) until the person leaves it.
 */
export function useOpenList(listId: string): void {
  const { sync } = useSession();
  useEffect(() => {
    sync.refresh(0);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') sync.refresh(REFRESH_MS);
    }, LOOK_MS);
    return () => clearInterval(timer);
  }, [sync, listId]);
  useEffect(() => {
    const mark = () => markOpenList(listId);
    mark();
    // The hour counts from the last moment the list was in front.
    document.addEventListener('visibilitychange', mark);
    return () => {
      document.removeEventListener('visibilitychange', mark);
      forgetOpenList();
    };
  }, [listId]);
}
