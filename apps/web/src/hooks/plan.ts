/** The week plan for pages (`db/plan.ts`, `docs/features/plan.md`). Undefined while it is read. */
import { addDays, type ISODate } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import { readDay, type DiaryDayMeal } from '@/db/diaryMeals';
import {
  inTransaction,
  planTables,
  readPlan,
  readPlanShopping,
  type PlannedEntry,
  type PlanShoppingRow,
} from '@/db/plan';
import { shoppingTables } from '@/db/shopping';

/** What is planned from `from` to `to` (both included), in the order of the plan, logged entries too (`logged`). */
export function usePlan(from: ISODate, to: ISODate): PlannedEntry[] | undefined {
  const db = useDb();
  // One transaction: a dish that is being logged is never in the plan and in the diary at once.
  // `async`: else Dexie loses the transaction where nothing is planned and commits it too early.
  return useLiveQuery(
    () => db.transaction('r', planTables(db), async () => readPlan(db, from, to)),
    [db, from, to],
  );
}

/** A week of the plan with what is in the diary, read together: a dish that is logged is in one of the two, never in both. */
export interface PlanWeek {
  monday: ISODate;
  plan: PlannedEntry[];
  /** The meals of the seven days, as the diary shows them. */
  days: { date: ISODate; meals: DiaryDayMeal[] }[];
}

/** While another week is read the one before stays: compare `monday`. */
export function usePlanWeek(monday: ISODate): PlanWeek | undefined {
  const db = useDb();
  return useLiveQuery(
    () =>
      db.transaction('r', [...planTables(db), db.diaryMeals, db.aiQueue], async () => {
        const plan = await readPlan(db, monday, addDays(monday, 6));
        const days: PlanWeek['days'] = [];
        for (let i = 0; i < 7; i++) {
          const date = addDays(monday, i);
          days.push({ date, meals: await inTransaction(() => readDay(db, date)) });
        }
        return { monday, plan, days };
      }),
    [db, monday],
  );
}

/** What is planned for one day. */
export const usePlanDay = (date: ISODate): PlannedEntry[] | undefined => usePlan(date, date);

/** The ingredients of the open dishes of these days, as they would go onto this list. */
export function usePlanShopping(
  listId: string,
  days: readonly ISODate[],
  today: ISODate,
): PlanShoppingRow[] | undefined {
  const db = useDb();
  const key = [...days].sort().join(' ');
  return useLiveQuery(
    () =>
      // `async`: else Dexie loses the transaction at a list without entries and commits it too early.
      db.transaction('r', [...new Set([...planTables(db), ...shoppingTables(db)])], async () =>
        readPlanShopping(db, listId, key.split(' ').filter(Boolean), { today }),
      ),
    [db, listId, key, today],
  );
}
