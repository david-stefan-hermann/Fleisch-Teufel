import { splitEntries, uuidv7, type ShoppingEntry } from '@ft/shared';
import type { Table } from 'dexie';
import { changing } from '@/db/change';
import type { Change, UndoStep, UserDb } from '@/db/dexie';
import {
  deleteShoppingEntries,
  deleteShoppingPhotos,
  moveShoppingPhotos,
  setShoppingDone,
  shoppingTables,
} from '@/db/shopping';
import {
  deletedIn,
  forgetDeletion,
  isDeletion,
  keepDeletion,
  readKeptDeletions,
  undoDeletion,
  undoShoppingChange,
} from '@/db/shoppingUndo';
import { runUndo } from '@/db/undo';
import { trackChange } from '@/db/write';
import { errorMessage } from '@/lib/api';
import { fmt0, fmtPhotos, fmtShoppingEntries, shorten } from '@/lib/format';
import { UndoHistory, type UndoEntry, type UndoRecord } from '@/lib/undoHistory';
import { showProblem } from './problem';

/**
 * Runs a write that nothing waits for; a failure (storage full) gives undefined and is said by `report`: on the page with
 * this scope (a list's id, `ALL_LISTS`), or by a function of its own.
 */
export async function attempt<T>(
  report: string | ((message: string) => void),
  write: () => Promise<T>,
): Promise<T | undefined> {
  try {
    return await write();
  } catch (e) {
    const message = errorMessage(e);
    if (typeof report === 'string') showProblem(report, message);
    else report(message);
    return undefined;
  }
}

/** The history of the overview; that of a list has its id. */
export const ALL_LISTS = 'lists';

const histories = new WeakMap<UserDb, UndoHistory>();

/** The deletions kept from before this start are in the history. */
const loaded = new WeakMap<UserDb, Promise<void>>();

/**
 * What the shopping pages can take back (`useShoppingUndo`), and do once more, until the app is closed or signed out; deletions for a day
 * (`db/shoppingUndo.ts`).
 */
export function historyOf(db: UserDb): UndoHistory {
  const known = histories.get(db);
  if (known) return known;
  const history = new UndoHistory();
  histories.set(db, history);
  loaded.set(
    db,
    readKeptDeletions(db).then(
      (kept) => {
        for (const scope of new Set(kept.map((k) => k.scope)))
          history.putBack(
            scope,
            kept
              .filter((k) => k.scope === scope)
              .map((k) => entryOf(db, { ...k, undo: () => undoDeletion(db, k), kept: Promise.resolve() })),
          );
      },
      () => {
        // Unreadable, or signed out meanwhile: the history begins empty.
      },
    ),
  );
  return history;
}

const recordsOf = (undo: readonly UndoStep[]): UndoRecord[] =>
  undo.flatMap((s) =>
    // The shopping writes make no `change`.
    s.kind === 'change' ? [] : (s.kind === 'patch' ? [s.id] : s.ids).map((id) => ({ table: s.table, id })),
  );

/** The row of the page (an entry, a group, a list) the first of these records that is there belongs to. */
export async function rowOf(db: UserDb, records: readonly UndoRecord[]): Promise<string | null> {
  for (const { table, id } of records) {
    const record = await db.syncTable(table).get(id);
    if (!record || record.deleted) continue;
    return 'itemId' in record ? String(record.itemId) : id;
  }
  return null;
}

/** What the assistant adds to a step of its own: its turn counts as taken back, and no longer after "Wiederholen". */
export interface TurnUndo {
  tables: readonly Table[];
  /** In the place of the steps; a change when it was taken back elsewhere already. */
  undo: () => Promise<Change | void>;
  /** In the transaction that did it once more (`change`: what that wrote). */
  redone: (change: Change) => Promise<unknown>;
}

/** Said on the page when a newer change stays (`notifyNewer` elsewhere). */
export const showNewer = (scope: string) =>
  showProblem(scope, `${scope === ALL_LISTS ? 'Liste' : 'Eintrag'} inzwischen neu geändert`);

/**
 * One step to and fro. Taken back the first time by `undo`; from then on each way puts back exactly what the other one
 * wrote (`undoShoppingChange`), so a newer change stays, and the page says so. With `kept` it is a deletion, which
 * outlives the app under `key` whenever it is in force.
 */
function entryOf(
  db: UserDb,
  {
    scope,
    label,
    records,
    undo,
    key,
    kept,
    turn,
  }: {
    scope: string;
    label: string;
    records: readonly UndoRecord[];
    undo: () => Promise<unknown>;
    key?: string;
    kept?: Promise<unknown>;
    turn?: TurnUndo;
  },
): UndoEntry {
  const tables = [...shoppingTables(db), ...(turn?.tables ?? [])];
  let undone: Change = [];
  let back = undo;
  const putBack = async (change: Change) => {
    if ((await undoShoppingChange(db, change)) > 0) showNewer(scope);
  };
  return {
    label,
    records,
    undo: async () => {
      // Being kept right now: it has to be there to be forgotten.
      await kept;
      let elsewhere: Change | void = undefined;
      const change = await changing(db, tables, async () => {
        if (turn) elsewhere = await turn.undo();
        else await back();
        if (key) await forgetDeletion(db, key);
      });
      undone = elsewhere ?? change;
      return undone.length > 0;
    },
    redo: async () => {
      const change = await db.transaction('rw', tables, async () => {
        const written = trackChange();
        await putBack(undone);
        if (written.length > 0) await turn?.redone(written);
        return written;
      });
      if (change.length === 0) return false;
      back = () => putBack(change);
      if (key) kept = keepDeletion(db, { key, scope, label }, deletedIn(change)).catch(() => {});
      return true;
    },
  };
}

/** Keeps what a write did for "Rückgängig" on its page (a list's id, `ALL_LISTS`); nothing when it changed nothing. */
export function remember(
  db: UserDb,
  scope: string,
  label: string,
  undo: readonly UndoStep[] | undefined,
  turn?: TurnUndo,
): UndoEntry | null {
  if (!undo?.length) return null;
  const history = historyOf(db);
  const step = { scope, label, records: recordsOf(undo), undo: () => runUndo(db, undo), turn };
  if (!isDeletion(undo)) {
    const entry = entryOf(db, step);
    history.add(scope, entry);
    return entry;
  }
  const key = uuidv7();
  // Behind the reading of what was kept, or it would come twice. Not kept (the device is full): it lasts as long as the app.
  const kept = loaded
    .get(db)!
    .then(() => keepDeletion(db, { key, scope, label }, undo))
    .catch(() => {});
  const entry = entryOf(db, { ...step, key, kept });
  history.add(scope, entry);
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
  const undo = await attempt(listId, () =>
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
  const undo = await attempt(listId, () =>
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
  const undo = await attempt(listId, () => deleteShoppingPhotos(db, ids));
  remember(db, listId, `${ids.length === 1 ? 'Foto' : fmtPhotos(ids.length)} gelöscht`, undo);
}

/** Moves photos behind those of another entry. */
export async function movePhotos(
  db: UserDb,
  listId: string,
  ids: readonly string[],
  target: { id: string; text: string },
): Promise<void> {
  const undo = await attempt(listId, () => moveShoppingPhotos(db, ids, target.id));
  const what = ids.length === 1 ? 'Foto' : fmtPhotos(ids.length);
  remember(db, listId, `${what} zu ${shorten(target.text)} verschoben`, undo);
}

/** Entries that went into a group (its name) or out of every group (null). */
export const movedMessage = (entries: readonly ShoppingEntry[], group: string | null) =>
  `${fmtShoppingEntries(textsOf(entries))} ${group === null ? 'aus der Gruppe genommen' : `zu ${group} verschoben`}`;
