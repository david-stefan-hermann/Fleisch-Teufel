import { addDays, isISODate, type Food, type ISODate, type Meal } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import { useToday } from '@/hooks/data';
import { recentAndFrequent, searchLocal } from '@/foods/foodService';
import { usePinIndex } from '@/hooks/usePins';
import { useDebounced } from '@/hooks/useDebounced';

const MEALS = 4;
const FOODS = 5;

/** "10.12.", "10.12.2025", "gestern": the day the diary goes to. Without a year the last one that has been. */
export function dayFrom(query: string, today: ISODate): ISODate | null {
  const t = query.trim().toLowerCase();
  if (t === 'heute') return today;
  if (t === 'gestern') return addDays(today, -1);
  const m = /^(\d{1,2})\.(\d{1,2})\.?(\d{4})?$/.exec(t);
  if (!m) return null;
  const on = (year: string) => `${year}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  const year = Number(today.slice(0, 4));
  const day = m[3] ? on(m[3]) : on(String(year)) <= today ? on(String(year)) : on(String(year - 1));
  return isISODate(day) && day <= today ? day : null;
}

/** Saved meals and foods for the command palette: the search on the device of "Lebensmittel suchen", with its ranking. */
export function useFound(query: string): { meals: Meal[]; foods: Food[] } {
  const db = useDb();
  const today = useToday();
  const q = useDebounced(query.trim(), 150);
  const usage = useLiveQuery(() => recentAndFrequent(db, today), [db, today])?.usage;
  const pins = usePinIndex()?.keys;
  const rows = useLiveQuery(
    async () => (q.length < 2 ? [] : (await searchLocal(db, q, 60, usage, { meals: true, pins })).rows),
    [db, q, usage, pins],
  );
  const meals: Meal[] = [];
  const foods: Food[] = [];
  for (const r of rows ?? [])
    if (r.kind === 'meal') meals.push(r.meal);
    else foods.push(r.food);
  return { meals: meals.slice(0, MEALS), foods: foods.slice(0, FOODS) };
}
