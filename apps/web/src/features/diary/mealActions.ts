/**
 * What a person does with the food of a diary meal, each with its toast: the one set for the phone's cards and pages
 * and for the desktop's table (`features/desktop/diary/actions.ts`). No React.
 */
import type { FoodEntry } from '@ft/shared';
import { changing } from '@/db/change';
import { copyMealToClipboard, copyToClipboard, pasteClipboard, type Clipboard } from '@/db/clipboard';
import type { UserDb } from '@/db/dexie';
import { chooseMealName, prepareMealTarget, type DiaryDayMeal, type MealRef } from '@/db/diaryMeals';
import { saveMealFromEntries } from '@/db/entries';
import { deleteRecord, restoreRecord } from '@/db/write';
import { OWN_NAMES_FULL } from '@/lib/meals';
import { notify, notifyCopied } from '@/lib/notify';
import { notifyChanged, notifyNewSaved } from '@/lib/notifyChanged';
import { notifyLogged } from '@/lib/notifyLogged';

/** Copies a diary row (swipe right) and says so; replaces what was copied before. */
export async function copyWithToast(
  db: UserDb,
  kind: 'entry' | 'group',
  name: string,
  entries: readonly FoodEntry[],
): Promise<void> {
  await copyToClipboard(db, kind, name, entries);
  copiedToast(name);
}

/** Copies a whole diary meal ("Kopieren" in its ⋯ menu) and says so. */
export async function copyMealWithToast(
  db: UserDb,
  name: string,
  entries: readonly FoodEntry[],
): Promise<void> {
  await copyMealToClipboard(db, name, entries);
  copiedToast(name);
}

function copiedToast(name: string) {
  // The paste item of the meal heads' menus shows where it goes.
  notifyCopied(name);
}

/** Logs the clipboard into a diary meal, with an undo toast. */
export async function pasteWithToast(
  db: UserDb,
  clip: Clipboard,
  into: MealRef,
  mealName: string,
): Promise<void> {
  const ids = await pasteClipboard(db, clip, await prepareMealTarget(db, into));
  notifyLogged(db, 'foodEntries', ids, `„${clip.name}“ in ${mealName}`);
}

/** Soft-deletes diary entries with an undo toast. */
export async function removeEntriesWithUndo(db: UserDb, list: FoodEntry[], message?: string): Promise<void> {
  const ids = list.map((e) => e.id);
  // One transaction: a group is gone as a whole or not at all.
  await db.transaction('rw', [db.foodEntries, db.outbox], async () => {
    for (const id of ids) await deleteRecord(db, 'foodEntries', id);
  });
  notify.undo(
    message ?? (list.length === 1 ? `„${list[0]!.name}“ gelöscht` : `${list.length} Einträge gelöscht`),
    () => void Promise.all(ids.map((id) => restoreRecord(db, 'foodEntries', id))),
  );
}

/** "Als Meal speichern" of diary entries. */
export async function saveMealWithToast(
  db: UserDb,
  name: string,
  entries: readonly FoodEntry[],
): Promise<void> {
  const id = await saveMealFromEntries(db, name, entries);
  notifyNewSaved(db, name, () => deleteRecord(db, 'meals', id));
}

/** Names a meal (`chooseMealName`: a new name is kept for the picker too) with an undo toast. */
export async function renameMealWithUndo(db: UserDb, meal: DiaryDayMeal, name: string): Promise<void> {
  let listed = true;
  const change = await changing(db, [db.diaryMeals, db.foodEntries, db.settings], async () => {
    ({ listed } = await chooseMealName(db, meal, name));
  });
  if (change.length > 0) notifyChanged(db, `„${name.trim()}“`, change, { message: 'Umbenannt' });
  if (!listed) notify(OWN_NAMES_FULL);
}
