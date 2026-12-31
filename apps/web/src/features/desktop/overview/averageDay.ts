import { get, N, type DailyRow, type ISODate } from '@ft/shared';
import type { MacroValue } from '@/components/MacroBars';
import { fmt0, fmtTime, NO_VALUE } from '@/lib/format';
import type { DeskData } from '../data/deskData';
import { entryName } from '../shared/entryName';
import { mealNamesOf } from '../shared/mealNames';
import { meanOf, sumOf } from '../shared/measures';

export interface MealLine {
  id: string;
  time: string;
  name: string;
  detail: string;
  kcal: number;
}
export interface DayFigures {
  eaten: number;
  budget: number;
  goal: number;
  macros: MacroValue[];
  meals: MealLine[];
}

const macros = (value: [number, number, number], target: [number, number, number]): MacroValue[] => [
  { key: 'protein', label: 'Protein', value: value[0], target: target[0] },
  { key: 'carbs', label: 'Kohlenhydrate', value: value[1], target: target[1] },
  { key: 'fat', label: 'Fett', value: value[2], target: target[2] },
];
const kcalOf = (entries: readonly { nutrients: Parameters<typeof get>[0] }[]) =>
  sumOf(entries.map((e) => get(e.nutrients, N.kcal)));

/** One day with its meals, as the diary's calorie card shows it. */
export function singleDay(desk: DeskData, date: ISODate): DayFigures {
  const d = desk.dayOf(date);
  return {
    eaten: get(d.food, N.kcal),
    budget: d.budgetKcal,
    goal: d.targets.kcal,
    macros: macros(
      [get(d.food, N.protein), get(d.food, N.carbs), get(d.food, N.fat)],
      [d.targets.proteinG, d.targets.carbsG, d.targets.fatG],
    ),
    meals: desk.mealsOf(date).map((m) => ({
      id: m.id,
      time: fmtTime(m.eatenAt),
      name: m.name,
      detail: [...new Set(m.entries.map((e) => entryName(desk, e)))].join(', '),
      kcal: kcalOf(m.entries),
    })),
  };
}

/** The mean day of the period over the days that count, with the meals by their name; `count` is 0 without one. */
export function averageDay(desk: DeskData, from: ISODate, to: ISODate): DayFigures & { count: number } {
  const list = desk.rowsIn(from, to).filter(desk.isComplete);
  const mean = (of: (r: DailyRow) => number) => meanOf(list.map(of)) ?? 0;
  const nutrient = (code: string) => mean((r) => desk.nutrientOf(r, code));
  const inside = list.flatMap((r) => desk.mealsOf(r.date));
  const clock = (ms: number) => new Date(ms).getHours() * 60 + new Date(ms).getMinutes();
  const standard = mealNamesOf(desk);
  const meals = [...new Set([...standard, ...inside.map((m) => m.name)])].flatMap((name, i) => {
    const own = inside.filter((m) => m.name === name);
    // The first four names always stand there, others only when the period has them.
    if (!own.length && i > 3) return [];
    const minutes = meanOf(own.map((m) => clock(m.eatenAt)));
    const at = new Set(own.map((m) => m.date)).size;
    return {
      id: name,
      at: minutes ?? 1440,
      time:
        minutes === null
          ? NO_VALUE
          : fmtTime(new Date(2026, 0, 1, Math.floor(minutes / 60), Math.round(minutes % 60)).getTime()),
      name,
      detail: `an ${fmt0(at)} von ${fmt0(list.length)} Tagen`,
      kcal: sumOf(own.map((m) => kcalOf(m.entries))) / (list.length || 1),
    };
  });
  return {
    count: list.length,
    eaten: nutrient(N.kcal),
    budget: mean(desk.budgetOf),
    goal: mean((r) => r.targetKcal),
    macros: macros(
      [nutrient(N.protein), nutrient(N.carbs), nutrient(N.fat)],
      [mean((r) => r.targetProteinG), mean((r) => r.targetCarbsG), mean((r) => r.targetFatG)],
    ),
    meals: meals.sort((a, b) => a.at - b.at),
  };
}
