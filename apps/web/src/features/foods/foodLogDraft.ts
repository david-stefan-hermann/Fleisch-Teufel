import type { Portion } from '@ft/shared';
import type { MealPick } from '@/db/diaryMeals';

/**
 * Unsaved form state of the food page (portion and amount, on an entry its picked meal) while the pencil opens the
 * custom food editor. The page is mounted anew on return; the state only comes back for the same
 * history entry (`__TSR_key`), so a later visit of the same food starts fresh.
 */
export interface FoodLogDraft {
  portion: Portion;
  quantity: number | null;
  /** Editing an entry: the meal picked in the head, not taken over yet. */
  move?: MealPick | null;
  /** Editing an entry: the stored state the form stood on, so a change made elsewhere meanwhile is still seen. */
  base?: EntryAmount;
}

/** What the food page shows of a stored entry. */
export interface EntryAmount {
  portion: Portion;
  quantity: number | null;
  /** The id of its diary meal; undefined while logging something new. */
  dm?: string;
}

interface Stored extends FoodLogDraft {
  entryKey: string;
}

const storageKey = (pathname: string) => `ft:foodlog:${pathname}`;

export function stashFoodLogDraft(pathname: string, entryKey: string | undefined, draft: FoodLogDraft): void {
  if (!entryKey) return;
  try {
    sessionStorage.setItem(storageKey(pathname), JSON.stringify({ ...draft, entryKey } satisfies Stored));
  } catch {
    // Private mode etc.: the page simply starts with its defaults again.
  }
}

/** The stashed state for this page and history entry, or null. Does not remove it. */
export function peekFoodLogDraft(pathname: string, entryKey: string | undefined): FoodLogDraft | null {
  if (!entryKey) return null;
  try {
    const raw = sessionStorage.getItem(storageKey(pathname));
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Stored>;
    const valid =
      s.entryKey === entryKey &&
      typeof s.portion?.label === 'string' &&
      typeof s.portion.grams === 'number' &&
      (s.quantity === null || typeof s.quantity === 'number');
    if (!valid) return null;
    // Older drafts may carry `extraDays` (multi-day logging, removed in round 7) and the meal (the page
    // logs into the meal of its URL since the target is chosen before it); both are ignored.
    const move = typeof s.move?.meal === 'number' ? { move: s.move } : {};
    return { portion: s.portion!, quantity: s.quantity!, ...move, ...(s.base && { base: s.base }) };
  } catch {
    return null;
  }
}

export function dropFoodLogDraft(pathname: string): void {
  try {
    sessionStorage.removeItem(storageKey(pathname));
  } catch {
    // ignore
  }
}
