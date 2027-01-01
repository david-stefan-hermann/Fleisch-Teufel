/** The rows of the diary's table: what a meal shows, with its groups folded or open. Pure. */
import { groupDiaryEntries, groupPicture, type FoodEntry } from '@ft/shared';
import { rowKey } from '@/db/rowOrder';

export interface Line {
  /** `rowKey` of a row, the entry's id of an opened ingredient. */
  key: string;
  entries: readonly FoodEntry[];
  name: string;
  /** Several ingredients logged together: it unfolds. */
  group: { id: string; saved: boolean; photo: string | null; photos: number } | null;
  /** An ingredient below its opened group. */
  part: boolean;
}

type MealInfo = ReadonlyMap<string, { name: string; photoId: string | null; deleted: boolean }>;

export function linesOf(
  entries: readonly FoodEntry[],
  open: ReadonlySet<string>,
  meals: MealInfo | undefined,
): Line[] {
  const single = (e: FoodEntry, part: boolean): Line => ({
    key: e.id,
    entries: [e],
    name: e.name,
    group: null,
    part,
  });
  return groupDiaryEntries([...entries]).flatMap((row) => {
    if (row.kind === 'entry') return [single(row.entry, false)];
    const meal = row.mealId ? meals?.get(row.mealId) : undefined;
    const { ids } = groupPicture(row.entries[0], meal ?? null);
    const line: Line = {
      key: rowKey(row),
      entries: row.entries,
      // Own name first, as on the phone: else it follows the saved meal.
      name: row.groupName || meal?.name || 'Meal',
      group: {
        id: row.groupId,
        saved: meal?.deleted === false,
        photo: ids[0] ?? null,
        photos: ids.length,
      },
      part: false,
    };
    return open.has(row.groupId) ? [line, ...row.entries.map((e) => single(e, true))] : [line];
  });
}

/** Whether two rows show the same: a live query gives new objects with every write of the day. */
export const sameLine = (a: Line, b: Line): boolean =>
  a === b ||
  (a.key === b.key &&
    a.name === b.name &&
    a.part === b.part &&
    a.group?.saved === b.group?.saved &&
    a.group?.photo === b.group?.photo &&
    a.group?.photos === b.group?.photos &&
    a.entries.length === b.entries.length &&
    a.entries.every(
      (e, i) => e === b.entries[i] || (e.id === b.entries[i]!.id && sameEntry(e, b.entries[i]!)),
    ));

const sameEntry = (a: FoodEntry, b: FoodEntry) =>
  a.updatedAt === b.updatedAt && a.grams === b.grams && a.loggedAt === b.loggedAt;
