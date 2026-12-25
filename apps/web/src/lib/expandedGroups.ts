/**
 * Which groups are open or closed, remembered on this device as a set of ids under a key.
 *
 * - The diary (`GroupRow`: meal groups and training packages) keeps the expanded ones in `sessionStorage`: they
 *   survive a visit to an entry page and back, while a fresh app start begins collapsed. Group ids are globally
 *   unique, so no date is needed.
 * - A shopping list keeps the closed ones in `localStorage` (`SHOPPING_CLOSED`): they stay closed until opened.
 */
export interface GroupMemory {
  key: string;
  /** Kept over an app start. */
  lasting: boolean;
}

const DIARY_EXPANDED: GroupMemory = { key: 'ft.diary.expanded', lasting: false };
export const SHOPPING_CLOSED: GroupMemory = { key: 'ft.shopping.closed', lasting: true };

const storageOf = (memory: GroupMemory) => (memory.lasting ? localStorage : sessionStorage);

export function readExpanded(memory = DIARY_EXPANDED): Set<string> {
  try {
    const raw: unknown = JSON.parse(storageOf(memory).getItem(memory.key) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

export function writeExpanded(set: ReadonlySet<string>, memory = DIARY_EXPANDED): void {
  try {
    storageOf(memory).setItem(memory.key, JSON.stringify([...set]));
  } catch {
    // Storage full or blocked (private mode): the state just does not survive navigation.
  }
}

/** Puts one group into the remembered set (the diary: expanded, a shopping list: closed) or takes it out. */
export function setGroupExpanded(groupId: string, on: boolean, memory = DIARY_EXPANDED): void {
  const set = readExpanded(memory);
  if (on) set.add(groupId);
  else set.delete(groupId);
  writeExpanded(set, memory);
}
