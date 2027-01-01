import type { ISODate } from '@ft/shared';
import { REORDERED } from '@/components/Sortable';
import { undoChange } from '@/db/change';
import type { UserDb } from '@/db/dexie';
import {
  moveEntriesToDiaryMeal,
  moveEntriesToNewDiaryMeal,
  placeEntriesInMeal,
  restoreEntryMeals,
  type DiaryDayMeal,
  type EntryMealPlace,
} from '@/db/diaryMeals';
import { fmt0 } from '@/lib/format';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';

/**
 * Where diary rows move: a meal of their day (`before`: the row, `rowKey`, they go before, null the end; without it
 * their times decide), or a new meal (`name`, else the automatic one).
 */
export type RowMoveTarget = { meal: DiaryDayMeal; before?: string | null } | { newMeal: true; name?: string };

/** Runs a write; the diary group page wraps it so its open draft follows (`withGroupDraftFollowing`). */
type Around = <T>(change: () => Promise<T>) => Promise<T>;
const direct: Around = (change) => change();

/**
 * Moves the entries of one diary row (a single entry or a whole group) into another meal of the day and
 * says so with "Rückgängig": the one way of a drag between meal cards and of the picker in the head of the
 * diary group page, and of the desktop's table (several rows, `count`, at a place). False when nothing moved.
 */
export async function moveRowWithUndo(
  db: UserDb,
  date: ISODate,
  row: { ids: readonly string[]; name: string; count?: number },
  to: RowMoveTarget,
  around: Around = direct,
): Promise<boolean> {
  const undo = (moved: EntryMealPlace[]) => () => void around(() => restoreEntryMeals(db, moved));
  const what = (row.count ?? 1) > 1 ? `${fmt0(row.count!)} Einträge` : `„${row.name}“`;
  if ('newMeal' in to) {
    const result = await around(() => moveEntriesToNewDiaryMeal(db, date, row.ids, to.name));
    if (!result) return false;
    notify.undo(`${what} in neue Mahlzeit „${result.name}“ verschoben`, undo(result.moved));
    return true;
  }
  if (to.before !== undefined) {
    const { meal, before } = to;
    const placed = await around(() => placeEntriesInMeal(db, row.ids, meal, before));
    if (!placed) return false;
    notifyChanged(db, what, () => around(() => undoChange(db, placed.change)), {
      message: placed.moved > 0 ? `${what} zu ${meal.name} verschoben` : REORDERED,
    });
    return true;
  }
  const moved = await around(() => moveEntriesToDiaryMeal(db, row.ids, to.meal));
  if (moved.length === 0) return false;
  notify.undo(`${what} zu ${to.meal.name} verschoben`, undo(moved));
  return true;
}
