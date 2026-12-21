import type { ISODate } from '@ft/shared';
import type { UserDb } from '@/db/dexie';
import {
  moveEntriesToDiaryMeal,
  moveEntriesToNewDiaryMeal,
  restoreEntryMeals,
  type DiaryDayMeal,
  type EntryMealPlace,
} from '@/db/diaryMeals';
import { notify } from '@/lib/notify';

/** Where a diary row moves: a meal of its day, or a new meal (`name`, else the automatic one). */
export type RowMoveTarget = { meal: DiaryDayMeal } | { newMeal: true; name?: string };

/** Runs a write; the diary group page wraps it so its open draft follows (`withGroupDraftFollowing`). */
type Around = <T>(change: () => Promise<T>) => Promise<T>;
const direct: Around = (change) => change();

/**
 * Moves the entries of one diary row (a single entry or a whole group) into another meal of the day and
 * says so with "Rückgängig": the one way of a drag between meal cards and of the picker in the head of the
 * diary group page. False when nothing moved.
 */
export async function moveRowWithUndo(
  db: UserDb,
  date: ISODate,
  row: { ids: readonly string[]; name: string },
  to: RowMoveTarget,
  around: Around = direct,
): Promise<boolean> {
  const undo = (moved: EntryMealPlace[]) => () => void around(() => restoreEntryMeals(db, moved));
  if ('newMeal' in to) {
    const result = await around(() => moveEntriesToNewDiaryMeal(db, date, row.ids, to.name));
    if (!result) return false;
    notify.undo(`„${row.name}“ in neue Mahlzeit „${result.name}“ verschoben`, undo(result.moved));
    return true;
  }
  const moved = await around(() => moveEntriesToDiaryMeal(db, row.ids, to.meal));
  if (moved.length === 0) return false;
  notify.undo(`„${row.name}“ zu ${to.meal.name} verschoben`, undo(moved));
  return true;
}
