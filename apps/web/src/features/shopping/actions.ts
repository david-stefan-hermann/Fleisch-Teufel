import { splitEntries, type ShoppingEntry } from '@ft/shared';
import type { UndoStep, UserDb } from '@/db/dexie';
import {
  deleteShoppingEntries,
  deleteShoppingPhotos,
  moveShoppingPhotos,
  setShoppingDone,
} from '@/db/shopping';
import { runUndo } from '@/db/undo';
import { errorMessage } from '@/lib/api';
import { fmt0, fmtPhotos, fmtShoppingEntries, shorten } from '@/lib/format';
import { offerShake } from '@/lib/shakeOffer';
import { UndoHistory, type UndoEntry } from '@/lib/undoHistory';
import { showProblem } from './problem';

/** Runs a write that nothing waits for; a failure (storage full) is said by `report` and gives undefined. */
export async function attempt<T>(
  write: () => Promise<T>,
  report: (message: string) => void = showProblem,
): Promise<T | undefined> {
  try {
    return await write();
  } catch (e) {
    report(errorMessage(e));
    return undefined;
  }
}

/** The history of the overview; that of a list has its id. */
export const ALL_LISTS = 'lists';

const histories = new WeakMap<UserDb, UndoHistory>();

/** What the shopping pages can take back (`useShoppingUndo`), kept until the app is closed or signed out. */
export function historyOf(db: UserDb): UndoHistory {
  let history = histories.get(db);
  if (!history) histories.set(db, (history = new UndoHistory()));
  return history;
}

/** Keeps what a write did for "Rückgängig" on its page (a list's id, `ALL_LISTS`); nothing when it changed nothing. */
export function remember(
  db: UserDb,
  scope: string,
  label: string,
  undo: readonly UndoStep[] | undefined,
): UndoEntry | null {
  if (!undo?.length) return null;
  const entry: UndoEntry = { label, undo: () => runUndo(db, undo) };
  historyOf(db).add(scope, entry);
  return entry;
}

const textsOf = (entries: readonly ShoppingEntry[]) => entries.map((e) => e.item.text);

/** What new entries are called: a text, or the photos sent without one. */
export function addedLabel(text: string, count: number): string {
  const [only] = splitEntries(text);
  if (count > 1) return `${fmt0(count)} Einträge hinzugefügt`;
  return `${only === undefined ? 'Fotos' : fmtShoppingEntries([only])} hinzugefügt`;
}

export async function removeEntries(
  db: UserDb,
  listId: string,
  entries: readonly ShoppingEntry[],
): Promise<void> {
  offerShake();
  const undo = await attempt(() =>
    deleteShoppingEntries(
      db,
      entries.map((e) => e.item.id),
    ),
  );
  remember(db, listId, `${fmtShoppingEntries(textsOf(entries))} gelöscht`, undo);
}

/** Ticks entries or takes their ticks back; what was so already is not named. */
export async function tickEntries(
  db: UserDb,
  listId: string,
  entries: readonly ShoppingEntry[],
  done: boolean,
): Promise<void> {
  const changed = entries.filter((e) => (e.doneAt !== null) !== done);
  const undo = await attempt(() =>
    setShoppingDone(
      db,
      changed.map((e) => e.item.id),
      done,
    ),
  );
  remember(db, listId, `${fmtShoppingEntries(textsOf(changed))} ${done ? 'abgehakt' : 'wieder offen'}`, undo);
}

/** Deletes photos of entries (ids of `shoppingPhotos`). */
export async function removePhotos(db: UserDb, listId: string, ids: readonly string[]): Promise<void> {
  offerShake();
  const undo = await attempt(() => deleteShoppingPhotos(db, ids));
  remember(db, listId, `${ids.length === 1 ? 'Foto' : fmtPhotos(ids.length)} gelöscht`, undo);
}

/** Moves photos behind those of another entry. */
export async function movePhotos(
  db: UserDb,
  listId: string,
  ids: readonly string[],
  target: { id: string; text: string },
): Promise<void> {
  const undo = await attempt(() => moveShoppingPhotos(db, ids, target.id));
  const what = ids.length === 1 ? 'Foto' : fmtPhotos(ids.length);
  remember(db, listId, `${what} zu ${shorten(target.text)} verschoben`, undo);
}

/** Entries that went into a group (its name) or out of every group (null). */
export const movedMessage = (entries: readonly ShoppingEntry[], group: string | null) =>
  `${fmtShoppingEntries(textsOf(entries))} ${group === null ? 'aus der Gruppe genommen' : `zu ${group} verschoben`}`;
