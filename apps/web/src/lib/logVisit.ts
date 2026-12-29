/**
 * One visit of a page that logs a saved thing ("Meal eintragen", "Training eintragen"): from opening it until it is
 * logged or left, also over the way through the search that adds a part, a pick of the diary meal and a reload. The
 * changes made there are kept under the visit (`visitSlot` in `db/editorDraft.ts`), so opening the page again never brings them back.
 * The visit is remembered with its history entry; `entry: null` belongs to the next page that asks.
 */
const KEY = 'ft.logVisit';

interface StoredVisit {
  visit: string;
  entry: string | null;
}

/** The visit of this history entry, or null when the page is opened anew. */
export function readLogVisit(entry: string | undefined): string | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<StoredVisit> | null;
    if (typeof s?.visit !== 'string') return null;
    return s.entry === null || (!!entry && s.entry === entry) ? s.visit : null;
  } catch {
    return null;
  }
}

export function writeLogVisit(visit: string, entry: string | null): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ visit, entry } satisfies StoredVisit));
  } catch {
    // Private mode etc.: every way back starts anew.
  }
}

/** The way back from the search opens the page under a new history entry: it goes on with this visit. */
export const continueLogVisit = (visit: string): void => writeLogVisit(visit, null);
