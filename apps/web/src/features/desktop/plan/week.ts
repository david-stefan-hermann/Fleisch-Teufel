/** What the page "Wochenplan" shows, from the plan and the diary. No React, no database. */
import {
  addDays,
  get,
  N,
  planMealName,
  planMealOf,
  sameMealName,
  samePlanMeal,
  startOfWeek,
  sumNutrients,
  type FoodEntry,
  type ISODate,
  type NutrientMap,
  type PlanMeal,
} from '@ft/shared';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import {
  isPlanDish,
  isPlanOpen,
  planMealOfDay,
  type Chosen,
  type PlanDish,
  type PlannedEntry,
  type PlanPlace,
} from '@/db/plan';
import type { PlanWeek } from '@/hooks/plan';
import { fmt1, fmt2, fmtDayLong, fmtWeight } from '@/lib/format';

export const daysFrom = (monday: ISODate): ISODate[] =>
  Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** How far ahead weeks are planned: about a year. */
export const lastDay = (today: ISODate): ISODate => addDays(startOfWeek(addDays(today, 364)), 6);

export interface Energy {
  kcal: number;
  protein: number;
}
export const energyOf = (n: NutrientMap): Energy => ({ kcal: get(n, N.kcal), protein: get(n, N.protein) });
const sumOf = (list: readonly { nutrients: NutrientMap }[]) =>
  energyOf(sumNutrients(list.map((x) => x.nutrients)));

/** What was eaten as one card: what was logged together, or the single foods of a meal. */
export interface EatenGroup {
  /** The key of the selection: `eaten <id> <id>`. */
  key: string;
  name: string;
  entries: readonly FoodEntry[];
  /** Logged together: opened as a whole. */
  whole: boolean;
}

export const planKey = (id: string) => `plan ${id}`;
const eatenKey = (list: readonly FoodEntry[]) => `eaten ${list.map((e) => e.id).join(' ')}`;

/** The ids in keys of the selection. */
export function chosenOf(keys: Iterable<string>): Chosen {
  const planned: string[] = [];
  const eaten: string[] = [];
  for (const key of keys) {
    const [kind, ...ids] = key.split(' ');
    (kind === 'plan' ? planned : eaten).push(...ids);
  }
  return { planned, eaten };
}

function eatenGroups(entries: readonly FoodEntry[], nameOf: (e: FoodEntry) => string): EatenGroup[] {
  const groups = new Map<string, FoodEntry[]>();
  for (const e of entries) {
    const list = groups.get(e.groupId ?? '');
    if (list) list.push(e);
    else groups.set(e.groupId ?? '', [e]);
  }
  return [...groups].map(([id, list]) => ({
    key: eatenKey(list),
    name: id ? nameOf(list[0]!) : list.map((e) => e.name).join(', '),
    entries: list,
    whole: id !== '',
  }));
}

export interface PlanCell {
  place: PlanPlace;
  eaten: EatenGroup[];
  open: PlannedEntry[];
  /** Planned for a day that is over, and not eaten. */
  missed: PlannedEntry[];
}

export interface PlanDay {
  date: ISODate;
  past: boolean;
  eaten: Energy;
  planned: Energy;
  /** Everything ever planned for the day, eaten or not; null without any. */
  wanted: Energy | null;
  /** Something can be logged. */
  loggable: boolean;
  /** Something can be cleared. */
  open: number;
  empty: boolean;
}

export interface PlanRow {
  meal: PlanMeal;
  name: string;
  cells: PlanCell[];
}

/** The address of a cell in the page (`data-cell`). */
export const cellOf = ({ date, slot, mealName }: PlanPlace) => `${date}:${slot}:${mealName ?? ''}`;
export function placeOfCell(cell: string): PlanPlace {
  const [date = '', slot = '', ...name] = cell.split(':');
  return { date, slot: Number(slot), mealName: name.join(':') || null };
}

/** “Mittagessen, Montag”. */
export const placeName = (place: PlanPlace, standard: readonly string[]) =>
  `${planMealName(place, standard)}, ${fmtDayLong(place.date).split(',')[0]}`;

/**
 * The grid: a row per standard meal, then the own ones (those of the settings, then names only this week has), and the seven
 * days with their sums.
 */
export function buildWeek(
  { plan, days }: PlanWeek,
  {
    standard,
    own,
    today,
    nameOf,
  }: {
    standard: readonly string[];
    own: readonly string[];
    today: ISODate;
    /** What an entry, or the meal it was logged with, is called. */
    nameOf: (e: FoodEntry) => string;
  },
): { rows: PlanRow[]; days: PlanDay[] } {
  const diary = days.map(({ date, meals }) => ({
    date,
    meals: meals.map((m: DiaryDayMeal) => ({ meal: planMealOfDay(m, standard), entries: m.entries })),
  }));
  const names: string[] = [];
  const add = (name: string) => {
    if (name && ![...standard, ...names].some((n) => sameMealName(n, name))) names.push(name);
  };
  own.forEach(add);
  for (const p of plan) add(p.mealName);
  for (const d of diary)
    for (const m of d.meals) if (m.entries.length > 0) add(planMealName(m.meal, standard));
  const meals: PlanMeal[] = [
    ...standard.map((_, slot) => ({ slot, mealName: null })),
    ...names.map((n) => planMealOf(n, standard)),
  ];
  /** The one row a meal stands in: of two standard meals of one name never both. */
  const rowOf = (meal: PlanMeal) => meals.findIndex((row) => samePlanMeal(meal, row, standard));
  const rows = meals.map((meal, index): PlanRow => ({
    meal,
    name: planMealName(meal, standard),
    cells: diary.map(({ date, meals: eaten }) => {
      const here = plan.filter((p) => p.entry.date === date && rowOf(p.entry) === index);
      return {
        place: { date, ...meal },
        eaten: eaten.filter((m) => rowOf(m.meal) === index).flatMap((m) => eatenGroups(m.entries, nameOf)),
        open: here.filter((p) => isPlanOpen(p, today)),
        missed: here.filter((p) => !p.logged && date < today),
      };
    }),
  }));
  return {
    rows,
    days: diary.map(({ date, meals: eaten }): PlanDay => {
      const all = plan.filter((p) => p.entry.date === date);
      const open = all.filter((p) => isPlanOpen(p, today));
      const entries = eaten.flatMap((m) => m.entries);
      return {
        date,
        past: date < today,
        eaten: sumOf(entries),
        planned: sumOf(open),
        wanted: all.some(isPlanDish) ? sumOf(all) : null,
        loggable: open.some(isPlanDish),
        open: open.length,
        empty: entries.length === 0 && open.length === 0,
      };
    }),
  };
}

/** The entries of the week that carry these keys. */
export function entriesOf({ plan, days }: PlanWeek, { planned, eaten }: Chosen) {
  const [plans, foods] = [new Set(planned), new Set(eaten)];
  return {
    planned: plan.filter((p) => plans.has(p.entry.id)),
    eaten: days.flatMap((d) => d.meals.flatMap((m) => m.entries)).filter((e) => foods.has(e.id)),
  };
}

// ---------------------------------------------------------------- words

export const portionText = (n: number) => (n === 1 ? '1 Portion' : `${n < 1 ? fmt2(n) : fmt1(n)} Portionen`);

/** One food, whose amount is said and changed in grams; null for everything else. */
export function gramsOf(p: PlannedEntry): { grams: number; unit: 'g' | 'ml' } | null {
  const [item] = p.items;
  if (p.kind !== 'items' || !item?.grams || p.items.length !== 1) return null;
  return {
    grams: Math.round(item.grams * p.entry.portions * 10) / 10,
    unit: item.portionLabel?.endsWith('ml') ? 'ml' : 'g',
  };
}

export function amountOf(p: PlannedEntry): string {
  const g = gramsOf(p);
  return g ? fmtWeight(g.grams, g.unit) : portionText(p.entry.portions);
}

// ---------------------------------------------------------------- usual meals

/** `meal:<id>` or `food:<id>`, as the search names its rows (`FoundDish`); null for anything else. */
export const dishKey = ({ mealId, items }: Pick<PlanDish, 'mealId' | 'items'>): string | null => {
  if (mealId) return `meal:${mealId}`;
  const [item] = items ?? [];
  return items?.length === 1 && item ? `food:${item.foodId ?? item.name}` : null;
};

/** In which meal something is eaten most often, for a paste that names none. */
export function usualMeals(
  days: readonly { meals: readonly { meal: PlanMeal; entries: readonly FoodEntry[] }[] }[],
  standard: readonly string[],
): (dish: PlanDish) => PlanMeal {
  const counts = new Map<string, Map<string, { meal: PlanMeal; n: number }>>();
  for (const { meals } of days)
    for (const { meal, entries } of meals) {
      const keys = new Set(
        entries.map((e) => (e.groupId && e.mealId ? `meal:${e.mealId}` : `food:${e.foodId ?? e.name}`)),
      );
      const name = planMealName(meal, standard).toLowerCase();
      for (const key of keys) {
        const own = counts.get(key) ?? new Map<string, { meal: PlanMeal; n: number }>();
        counts.set(key, own.set(name, { meal, n: (own.get(name)?.n ?? 0) + 1 }));
      }
    }
  return (dish) => {
    const key = dishKey(dish);
    const own = key === null ? undefined : counts.get(key);
    const most = [...(own?.values() ?? [])].sort((a, b) => b.n - a.n)[0];
    // Never eaten: with the snacks, the last of the standard meals.
    return most?.meal ?? { slot: Math.max(0, standard.length - 1), mealName: null };
  };
}
