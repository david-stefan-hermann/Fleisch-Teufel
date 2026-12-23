import type { ShoppingEntry } from '@ft/shared';
import type { UndoStep, UserDb } from '@/db/dexie';
import {
  deleteShoppingEntries,
  deleteShoppingPhotos,
  moveShoppingPhotos,
  setShoppingDone,
} from '@/db/shopping';
import { runUndo } from '@/db/undo';
import { errorMessage } from '@/lib/api';
import { fmtPhotos, fmtShoppingEntries, shorten } from '@/lib/format';
import { notify } from '@/lib/notify';

/** Runs a write that nothing waits for; a failure (storage full) is a toast and gives undefined. */
export async function attempt<T>(write: () => Promise<T>): Promise<T | undefined> {
  try {
    return await write();
  } catch (e) {
    notify.error(errorMessage(e));
    return undefined;
  }
}

/** Says what a write did, with "Rückgängig"; nothing when it changed nothing. */
export function notifyDone(db: UserDb, message: string, undo: readonly UndoStep[] | undefined): void {
  if (undo?.length) notify.undo(message, () => void attempt(() => runUndo(db, undo)));
}

const textsOf = (entries: readonly ShoppingEntry[]) => entries.map((e) => e.item.text);

export async function removeEntries(db: UserDb, entries: readonly ShoppingEntry[]): Promise<void> {
  const undo = await attempt(() =>
    deleteShoppingEntries(
      db,
      entries.map((e) => e.item.id),
    ),
  );
  notifyDone(db, `${fmtShoppingEntries(textsOf(entries))} gelöscht`, undo);
}

/** Ticks chosen entries or takes their ticks back; what was so already is not named. */
export async function tickEntries(
  db: UserDb,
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
  notifyDone(db, `${fmtShoppingEntries(textsOf(changed))} ${done ? 'abgehakt' : 'wieder offen'}`, undo);
}

/** Deletes photos of entries (ids of `shoppingPhotos`). */
export async function removePhotos(db: UserDb, ids: readonly string[]): Promise<void> {
  const undo = await attempt(() => deleteShoppingPhotos(db, ids));
  notifyDone(db, `${ids.length === 1 ? 'Foto' : fmtPhotos(ids.length)} gelöscht`, undo);
}

/** Moves photos behind those of another entry. */
export async function movePhotos(
  db: UserDb,
  ids: readonly string[],
  target: { id: string; text: string },
): Promise<void> {
  const undo = await attempt(() => moveShoppingPhotos(db, ids, target.id));
  const what = ids.length === 1 ? 'Foto' : fmtPhotos(ids.length);
  notifyDone(db, `${what} zu ${shorten(target.text)} verschoben`, undo);
}

/** Entries that went into a group (its name) or out of every group (null). */
export const movedMessage = (entries: readonly ShoppingEntry[], group: string | null) =>
  `${fmtShoppingEntries(textsOf(entries))} ${group === null ? 'aus der Gruppe genommen' : `zu ${group} verschoben`}`;
