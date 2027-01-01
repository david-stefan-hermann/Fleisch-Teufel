/**
 * What a person does with rows of the diary on a computer: the phone's functions and toasts for one row or several, for the
 * table, the menu in the card's head and the keys. No React; `attempt` turns an error into its toast.
 *
 * `list` is always in the order of the table, `day` are all entries of the day in that order: from it follows whether a
 * group is meant as a whole.
 */
import { groupDiaryEntries, rescaleItem, type DiaryRow, type FoodEntry, type ISODate } from '@ft/shared';
import { changing } from '@/db/change';
import { whileCopying, type Clipboard } from '@/db/clipboard';
import type { UserDb } from '@/db/dexie';
import type { DiaryDayMeal, MealChoice } from '@/db/diaryMeals';
import { groupName } from '@/db/groupDraft';
import { patchRecord } from '@/db/write';
import { moveRowWithUndo } from '@/features/diary/moveRow';
import {
  copyMealWithToast,
  copyWithToast,
  pasteWithToast,
  removeEntriesWithUndo,
  saveMealWithToast,
} from '@/features/diary/mealActions';
import { errorMessage } from '@/lib/api';
import { fmt0, fmtWeight } from '@/lib/format';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';

/** Runs an action; false (and the error's toast) when it failed. */
export async function attempt(action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (e) {
    notify.error(errorMessage(e));
    return false;
  }
}

type Entries = readonly FoodEntry[];

const isWhole = (row: Extract<DiaryRow, { kind: 'group' }>, day: Entries) =>
  row.entries.length === day.filter((e) => e.groupId === row.groupId).length;

/** Chosen entries as rows: a group only when all of it is chosen, else its chosen ingredients one by one. */
function chosenRows(list: Entries, day: Entries): DiaryRow[] {
  return groupDiaryEntries([...list]).flatMap((row): DiaryRow[] =>
    row.kind === 'entry' || isWhole(row, day)
      ? [row]
      : row.entries.map((entry) => ({ kind: 'entry', entry })),
  );
}

/** How many rows the chosen entries are: what a toast and the card's head count. */
export const rowCount = (list: Entries, day: Entries): number => chosenRows(list, day).length;

const rowName = async (db: UserDb, row: DiaryRow) =>
  row.kind === 'entry' ? row.entry.name : groupName(db, row.entries);

/** The name for a list of entries: of the one row it is, else “3 Einträge” (or the name given, a whole meal's). */
export async function nameOfRows(db: UserDb, list: Entries, day: Entries): Promise<string> {
  const rows = chosenRows(list, day);
  return rows.length === 1 ? rowName(db, rows[0]!) : `${fmt0(rows.length)} Einträge`;
}

/** Deletes entries. `name`: what they are together (“Mittagessen”). */
export async function deleteRows(db: UserDb, list: Entries, day: Entries, name?: string): Promise<void> {
  if (list.length === 0) return;
  const single = name ?? (rowCount(list, day) === 1 ? await nameOfRows(db, list, day) : null);
  await removeEntriesWithUndo(
    db,
    [...list],
    single ? `„${single}“ gelöscht` : `${await nameOfRows(db, list, day)} gelöscht`,
  );
}

/**
 * Copies entries into the app's clipboard: one row as the phone's swipe does, several (or a whole meal, `name`) in the
 * form of a copied meal, `parts` with one part per row. Ingredients of a group that is not chosen as a whole become plain entries.
 */
export const copyRows = (db: UserDb, list: Entries, day: Entries, name?: string): Promise<void> =>
  whileCopying(storeRows(db, list, day, name));

async function storeRows(db: UserDb, list: Entries, day: Entries, name?: string): Promise<void> {
  const rows = chosenRows(list, day);
  const [row] = rows;
  if (!row) return;
  if (rows.length === 1 && name === undefined) {
    const entries = row.kind === 'entry' ? [row.entry] : row.entries;
    return copyWithToast(db, row.kind, await rowName(db, row), entries);
  }
  await copyMealWithToast(
    db,
    name ?? (await nameOfRows(db, list, day)),
    rows.flatMap((r) => (r.kind === 'group' ? r.entries : [{ ...r.entry, groupId: null }])),
  );
}

/** Logs what was copied into a meal of the day. */
export const pasteInto = (
  db: UserDb,
  clip: Clipboard,
  { date, slot, id, name }: Pick<DiaryDayMeal, 'date' | 'slot' | 'id' | 'name'>,
): Promise<void> => pasteWithToast(db, clip, { date, meal: slot, dm: id }, name);

/** Logs what was copied as the next meal of the day. */
export const pasteNew = (
  db: UserDb,
  clip: Clipboard,
  date: ISODate,
  next: MealChoice['next'],
): Promise<void> =>
  pasteWithToast(db, clip, { date, meal: next.slot, dm: 'new' }, `neue Mahlzeit „${next.name}“`);

export const saveAsMeal = (db: UserDb, name: string, list: Entries): Promise<void> =>
  saveMealWithToast(db, name, list);

/** Whole groups only: like the phone's drag, an ingredient takes its group along, or it would be torn over two meals. */
export function wholeRows(list: Entries, day: Entries): FoodEntry[] {
  const ids = new Set(list.map((e) => e.id));
  const groups = new Set(list.flatMap((e) => (e.groupId ? [e.groupId] : [])));
  return day.filter((e) => ids.has(e.id) || (!!e.groupId && groups.has(e.groupId)));
}

async function movingRow(db: UserDb, list: Entries, day: Entries) {
  const entries = wholeRows(list, day);
  return {
    ids: entries.map((e) => e.id),
    name: await nameOfRows(db, entries, day),
    count: rowCount(entries, day),
  };
}

/** Moves rows into a meal, or within it, before the row `before` (`rowKey`), at its end with null. */
export async function moveRows(
  db: UserDb,
  list: Entries,
  day: Entries,
  to: DiaryDayMeal,
  before: string | null,
): Promise<boolean> {
  return moveRowWithUndo(db, to.date, await movingRow(db, list, day), { meal: to, before });
}

/** Moves rows into a new meal of the day; gives its id, null when nothing moved. */
export async function moveToNewMeal(
  db: UserDb,
  date: ISODate,
  list: Entries,
  day: Entries,
): Promise<string | null> {
  const row = await movingRow(db, list, day);
  if (!(await moveRowWithUndo(db, date, row, { newMeal: true }))) return null;
  return (await db.foodEntries.get(row.ids[0]!))?.diaryMealId ?? null;
}

/**
 * The amount of a row in grams, null when it has none to change in place: a quick entry, an estimate without a weight, a
 * group with such an ingredient.
 */
export function amountOf(list: Entries): number | null {
  let sum = 0;
  for (const e of list) {
    if (e.source === 'quick' || !e.grams) return null;
    sum += e.grams;
  }
  return sum > 0 ? Math.round(sum * 10) / 10 : null;
}

/** The entries of a row at another amount: a group grows with all its ingredients. */
export function withAmount(list: Entries, grams: number): FoodEntry[] {
  const now = list.reduce((s, e) => s + (e.grams ?? 0), 0);
  return now > 0 ? list.map((e) => rescaleItem(e, (e.quantity * grams) / now)) : [...list];
}

/** `ml` for a drink, else `g`. */
export const unitOf = (list: Entries): 'g' | 'ml' =>
  list.length > 0 && list.every((e) => e.portionLabel?.endsWith('ml')) ? 'ml' : 'g';

/** Changes the amount of a row in place. */
export async function changeAmount(db: UserDb, list: Entries, name: string, grams: number): Promise<void> {
  const change = await changing(db, [db.foodEntries], async () => {
    // Over the stored records: the row may be older than what a sync just brought.
    const stored = (await db.foodEntries.bulkGet(list.map((e) => e.id))).filter(
      (e): e is FoodEntry => !!e && !e.deleted,
    );
    for (const { id, quantity, grams: g, nutrients } of withAmount(stored, grams))
      await patchRecord(db, 'foodEntries', id, { quantity, grams: g, nutrients });
  });
  if (change.length > 0)
    notifyChanged(db, `„${name}“`, change, {
      message: `„${name}“ auf ${fmtWeight(grams, unitOf(list))} geändert`,
    });
}
