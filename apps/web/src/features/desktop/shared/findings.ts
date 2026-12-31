/**
 * The answers of the analysis page: each function answers one everyday question and returns what its tile shows. Never a
 * cause: only what was more, less or more often.
 */
import {
  addDays,
  diffDays,
  get,
  isNightOf,
  isStepsEntry,
  minuteOfDay,
  N,
  weekdayIndex,
  type DailyRow,
  type ISODate,
} from '@ft/shared';
import type { DeskData } from '../data/buildDeskData';
import { entryName } from './entryName';
import { standardMealNames } from './mealNames';
import { meanOf, measureOf, sumOf, valuesIn, type Measure } from './measures';

export interface Span {
  from: ISODate;
  to: ISODate;
}
/** Patterns (weekdays, training days) need a week at least: a shorter period shows the 28 days up to its end. */
export const patternSpan = (from: ISODate, to: ISODate): Span =>
  diffDays(from, to) >= 6 ? { from, to } : { from: addDays(to, -27), to };

// ---------------------------------------------------------------- What changed?

export interface Change {
  m: Measure;
  now: number;
  before: number;
}
/** What it is compared with: with "Vergleichen" what stands there (`prev`), else the period before, for a few days the week before, without data before it the first half. */
export function changeSpans(
  desk: DeskData,
  from: ISODate,
  to: ISODate,
  prev: Span | null,
): { now: Span; before: Span } {
  if (prev) return { now: { from, to }, before: prev };
  const days = diffDays(from, to) + 1;
  const back = Math.max(7, days);
  const before = { from: addDays(from, -back), to: addDays(from, -1) };
  if (before.from >= desk.firstDay) return { now: { from, to }, before };
  const half = Math.floor(days / 2);
  const middle = addDays(to, 1 - half);
  return { now: { from: middle, to }, before: { from: addDays(middle, -half), to: addDays(middle, -1) } };
}
const CHANGE_KEYS = [
  'weight',
  'kcal',
  N.protein,
  N.carbs,
  N.sugar,
  N.fat,
  N.fiber,
  N.salt,
  'training',
  'steps',
];
/**
 * The clearest changes per day. "Clear" is measured by how much the value moves from day to day anyway; less than 5 %
 * does not count. The weight always comes first.
 */
export function changes(
  desk: DeskData,
  from: ISODate,
  to: ISODate,
  count: number,
  prev: Span | null,
): Change[] {
  const { now, before } = changeSpans(desk, from, to, prev);
  const list = CHANGE_KEYS.flatMap((key) => {
    // A day without training says nothing against the week before.
    if (from === to && key === 'training') return [];
    const m = measureOf(key);
    const a = valuesIn(desk, m, now.from, now.to);
    const b = valuesIn(desk, m, before.from, before.to);
    const [x, y] = [meanOf(a), meanOf(b)];
    if (x === null || y === null || m.format(x) === m.format(y)) return [];
    // Two single days do not scatter: then the difference counts in proportion.
    const spread = Math.sqrt(
      sumOf([...a.map((v) => (v - x) ** 2), ...b.map((v) => (v - y) ** 2)]) || y ** 2 || 1,
    );
    const clear = Math.abs(x - y) / spread;
    if (key !== 'weight' && Math.abs(x - y) < 0.05 * Math.abs(y)) return [];
    return [{ m, now: x, before: y, clear: key === 'weight' ? Infinity : clear }];
  });
  return list.sort((p, q) => q.clear - p.clear).slice(0, count);
}

// ---------------------------------------------------------------- At what times?

export interface Clock {
  /** Per hour (0 to 23) the value a day. */
  hours: number[];
  /** Minutes since midnight, on average. */
  first: number | null;
  last: number | null;
}
export function clockOf(desk: DeskData, m: Measure, from: ISODate, to: ISODate): Clock {
  // A single day counts also while it runs.
  const days = desk
    .rowsIn(from, to)
    .filter((r) => (from === to ? r.logged || !m.intake : !m.intake || desk.isComplete(r)));
  const hours = Array.from({ length: 24 }, () => 0);
  const counted = new Set(days.map((r) => r.date));
  for (const [key, value] of m.hours?.(desk, true)(from, to) ?? [])
    if (counted.has(key.slice(0, 10))) hours[Number(key.slice(11))]! += value / days.length;
  // The night counts behind the day: a snack at one o'clock is late, not early.
  const times = days.flatMap(({ date }) => {
    const at = m.intake
      ? desk.mealsOf(date).map(minuteOfDay)
      : desk
          .exercisesOf(date)
          .filter((x) => !isStepsEntry(x))
          .map((x) => minuteOfDay({ eatenAt: x.loggedAt, night: isNightOf(date, x.loggedAt) }));
    return at.length ? [[Math.min(...at), Math.max(...at)] as const] : [];
  });
  const clock = (i: 0 | 1) => {
    const mean = meanOf(times.map((t) => t[i]));
    return mean === null ? null : mean % (24 * 60);
  };
  return { hours, first: clock(0), last: clock(1) };
}

// ---------------------------------------------------------------- What is different on days over the target?

/** Kcal per meal a day, by its name: own meals stand for themselves. */
const kcalByMeal = (desk: DeskData, days: readonly DailyRow[]): Map<string, number> => {
  const out = new Map<string, number>();
  for (const { date } of days)
    for (const meal of desk.mealsOf(date))
      out.set(
        meal.name,
        (out.get(meal.name) ?? 0) + sumOf(meal.entries.map((e) => get(e.nutrients, N.kcal))) / days.length,
      );
  return out;
};
export interface OverDays {
  over: number;
  inside: number;
  /** Kcal per meal on days over the target and on the others. */
  slots: { name: string; over: number; inside: number }[];
  /** What was on the plate more often on days over the target. */
  more: { name: string; days: number }[];
}
export function overDays(desk: DeskData, from: ISODate, to: ISODate): OverDays {
  const days = desk.rowsIn(from, to).filter(desk.isComplete);
  const over = days.filter((r) => desk.dayVerdictOf(r.date) === 'over');
  const inside = days.filter((r) => desk.dayVerdictOf(r.date) !== 'over');
  const [a, b] = [kcalByMeal(desk, over), kcalByMeal(desk, inside)];
  const names = [...new Set<string>([...standardMealNames(desk), ...a.keys(), ...b.keys()])];
  const eaten = (list: readonly DailyRow[]) => {
    const by = new Map<string, number>();
    for (const r of list)
      for (const name of new Set(desk.entriesOf(r.date).map((e) => entryName(desk, e))))
        by.set(name, (by.get(name) ?? 0) + 1);
    return by;
  };
  const calm = eaten(inside);
  const more = [...eaten(over)]
    .map(([name, n]) => ({
      name,
      days: n,
      edge: n / over.length - (calm.get(name) ?? 0) / (inside.length || 1),
    }))
    .filter((x) => x.edge > 0.06 && x.days >= Math.min(2, over.length))
    .sort((x, y) => y.edge - x.edge)
    .slice(0, 5)
    .sort((x, y) => y.days - x.days);
  return {
    over: over.length,
    inside: inside.length,
    slots: names.map((name) => ({ name, over: a.get(name) ?? 0, inside: b.get(name) ?? 0 })),
    more,
  };
}

// ---------------------------------------------------------------- Training days and rest days

export interface DayKind {
  days: number;
  kcal: number;
  budget: number;
  protein: number;
  steps: number | null;
}
export function trainingDays(
  desk: DeskData,
  from: ISODate,
  to: ISODate,
): { training: DayKind | null; rest: DayKind | null } {
  const days = desk.rowsIn(from, to).filter(desk.isComplete);
  const kind = (list: readonly DailyRow[]): DayKind | null =>
    list.length
      ? {
          days: list.length,
          kcal: meanOf(list.map((r) => desk.nutrientOf(r, N.kcal)))!,
          budget: meanOf(list.map(desk.budgetOf))!,
          protein: meanOf(list.map((r) => desk.nutrientOf(r, N.protein)))!,
          steps: meanOf(list.flatMap((r) => r.steps ?? [])),
        }
      : null;
  return {
    training: kind(days.filter((r) => r.exerciseMinutes > 0)),
    rest: kind(days.filter((r) => !r.exerciseMinutes)),
  };
}

/** Mean per weekday (Monday to Sunday). */
export const byWeekday = (rows: readonly DailyRow[], value: (r: DailyRow) => number | null) =>
  Array.from({ length: 7 }, (_, i) =>
    meanOf(rows.filter((r) => weekdayIndex(r.date) === i).flatMap((r) => value(r) ?? [])),
  );
