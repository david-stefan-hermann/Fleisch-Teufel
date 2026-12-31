/** The week plan for pages (`db/plan.ts`, `docs/features/plan.md`). Undefined while it is read. */
import type { ISODate } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import { planTables, readPlan, readPlanShopping, type PlannedEntry, type PlanShoppingRow } from '@/db/plan';
import { shoppingTables } from '@/db/shopping';

/** What is planned from `from` to `to` (both included), in the order of the plan, logged entries too (`logged`). */
export function usePlan(from: ISODate, to: ISODate): PlannedEntry[] | undefined {
  const db = useDb();
  // One transaction: a dish that is being logged is never in the plan and in the diary at once.
  return useLiveQuery(
    () => db.transaction('r', planTables(db), () => readPlan(db, from, to)),
    [db, from, to],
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
      db.transaction('r', [...new Set([...planTables(db), ...shoppingTables(db)])], () =>
        readPlanShopping(db, listId, key.split(' ').filter(Boolean), { today }),
      ),
    [db, listId, key, today],
  );
}
