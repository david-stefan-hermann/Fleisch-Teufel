import { isStandalone } from '@/app/pwa';

/**
 * The shopping list that was open when iOS ended the app (a call, the camera): the next start leads back into it instead of the
 * diary. Only a cold start of the installed app at its own address counts (a browser restores the address itself), and only
 * within an hour. Leaving the list ends it; so does a start that leads elsewhere, as the reminder's does (`/?reminder=1`).
 */
const KEY = 'ft.shopping.open';
export const RESUME_MS = 60 * 60 * 1000;

/** The list is open now. */
export function markOpenList(listId: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ listId, at: Date.now() }));
  } catch {
    // Storage full or blocked: the next start shows the diary.
  }
}

export function forgetOpenList(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // As above.
  }
}

/** The list a start at this address leads back into, null for none. */
export function listToResume(
  { pathname, search }: Pick<Location, 'pathname' | 'search'>,
  standalone = isStandalone(),
  now = Date.now(),
): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    if (standalone && pathname === '/' && search === '') {
      const { listId, at } = JSON.parse(raw) as { listId?: unknown; at?: unknown };
      if (typeof listId === 'string' && typeof at === 'number' && now >= at && now - at <= RESUME_MS)
        return listId;
    }
    if (!pathname.startsWith('/shopping/')) forgetOpenList();
  } catch {
    forgetOpenList();
  }
  return null;
}
