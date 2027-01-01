import {
  isStraySteps,
  referencedElsewhere,
  type DayNote,
  type DiaryMeal,
  type ExerciseEntry,
  type FoodEntry,
  type ISODate,
} from '@ft/shared';

/**
 * Everything stored about one day. The object stays the same until something of the day changes: what is
 * calculated from it (`buildDeskData`) is kept with it.
 */
export interface DayRecords {
  readonly date: ISODate;
  /** Live entries in the order they were logged. */
  readonly entries: readonly FoodEntry[];
  /** Tombstones too: they keep the time of a meal without a record (`buildDayMeals`). */
  readonly stored: readonly FoodEntry[];
  /** Live trainings and the steps, without stray copies, in the order they were logged. */
  readonly exercises: readonly ExerciseEntry[];
  /** The meal records of the day (tombstones too) and those of other days its entries name. */
  readonly meals: readonly DiaryMeal[];
  readonly note: DayNote | null;
}
export type DayMap = ReadonlyMap<ISODate, DayRecords>;

export interface DiaryLists {
  entries: readonly FoodEntry[];
  exercises: readonly ExerciseEntry[];
  meals: readonly DiaryMeal[];
  notes: readonly DayNote[];
}

const byDate = <T extends { date: ISODate }>(list: readonly T[]) => {
  const out = new Map<ISODate, T[]>();
  for (const x of list) {
    const day = out.get(x.date);
    if (day) day.push(x);
    else out.set(x.date, [x]);
  }
  return out;
};
const inOrder = (a: { loggedAt: number; id: string }, b: { loggedAt: number; id: string }) =>
  a.loggedAt - b.loggedAt || a.id.localeCompare(b.id);

/** Flat lists as they are stored, one `DayRecords` per day that has any. */
export function daysOf({ entries, exercises, meals, notes }: DiaryLists): Map<ISODate, DayRecords> {
  const food = byDate(entries);
  const sport = byDate(exercises);
  const own = byDate(meals);
  const note = new Map(notes.filter((n) => !n.deleted).map((n) => [n.date, n]));
  const mealById = new Map(meals.map((m) => [m.id, m]));
  const days = new Map<ISODate, DayRecords>();
  for (const date of new Set([...food.keys(), ...sport.keys(), ...own.keys(), ...note.keys()])) {
    const stored = (food.get(date) ?? []).sort(inOrder);
    const live = stored.filter((e) => !e.deleted);
    days.set(date, {
      date,
      stored,
      entries: live,
      exercises: (sport.get(date) ?? []).filter((e) => !e.deleted && !isStraySteps(e)).sort(inOrder),
      meals: [...(own.get(date) ?? []), ...referencedElsewhere(live, date, mealById)],
      note: note.get(date) ?? null,
    });
  }
  return days;
}

type Version = { id: string; updatedAt: number; deleted: boolean };
const sameList = (a: readonly Version[], b: readonly Version[]) =>
  a.length === b.length &&
  a.every((x, i) => x.id === b[i]!.id && x.updatedAt === b[i]!.updatedAt && x.deleted === b[i]!.deleted);
/** Whether two readings of a day hold the same versions of the same records. */
export const sameDay = (a: DayRecords, b: DayRecords): boolean =>
  sameList(a.stored, b.stored) &&
  sameList(a.exercises, b.exercises) &&
  sameList(a.meals, b.meals) &&
  sameList(a.note ? [a.note] : [], b.note ? [b.note] : []);
