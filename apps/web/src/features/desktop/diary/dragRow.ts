import { get, N, sumNutrients, type FoodEntry } from '@ft/shared';
import type { PointerEvent } from 'react';
import { dragRows, rowBelow, type DropPlace } from '@/components/desktop/drag';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import { fmt0 } from '@/lib/format';

/** Where a row of the day is dropped: into a new meal, or before a row of a meal (null: at its end). */
export type RowDrop = 'new' | { meal: DiaryDayMeal; before: string | null };

/** The target under the pointer: “Mahlzeit hinzufügen”, or a place among the rows of a meal. */
export function aimAt(
  under: Element | null,
  y: number,
  meals: readonly DiaryDayMeal[],
  next: string,
): DropPlace<RowDrop> | null {
  const fresh = under?.closest<HTMLElement>('[data-new-meal]');
  if (fresh) return { target: 'new', name: `Neue Mahlzeit ${next}`, zone: fresh };
  const zone = under?.closest<HTMLElement>('[data-meal]');
  const meal = zone && meals.find((m) => m.id === zone.dataset.meal);
  if (!meal) return null;
  // The ingredients of an opened group are no place to drop on.
  const rows = [...zone.querySelectorAll<HTMLElement>('[data-pick]:not([data-part])')].map((el) => {
    const { top, height } = el.getBoundingClientRect();
    return { el, top, height };
  });
  const below = rowBelow(rows, y);
  const last = [...zone.querySelectorAll<HTMLElement>('[data-pick]')].at(-1) ?? zone.querySelector('tr');
  return {
    target: { meal, before: below?.el.dataset.pick ?? null },
    name: meal.name,
    zone,
    insert: below ? { row: below.el, at: 'before' } : last ? { row: last, at: 'end' } : undefined,
  };
}

/**
 * Picks rows of the day up, on `pointerdown` of a row: up or down into another place or meal, or at the very end into a
 * new meal (sideways is the swipe, a press that rests marks).
 */
export function dragRow(
  e: PointerEvent<HTMLElement>,
  {
    entries,
    keys,
    count,
    name,
    meals,
    next,
    free,
    onDrop,
  }: {
    entries: readonly FoodEntry[];
    /** The rows that go along, opened ingredients too. */
    keys: readonly string[];
    /** How many of them count: ingredients do not. */
    count: number;
    name: string;
    meals: readonly DiaryDayMeal[];
    /** The name of the meal that would begin. */
    next: string;
    /** A selection runs: nothing is swiped, every direction drags. */
    free: boolean;
    onDrop: (to: RowDrop) => void;
  },
): void {
  const scroller = e.currentTarget.closest('table')?.parentElement;
  if (!scroller) return;
  const kcal = get(sumNutrients(entries.map((x) => x.nutrients)), N.kcal);
  const grams = entries.reduce((s, x) => s + (x.grams ?? 0), 0);
  dragRows<RowDrop>(e.nativeEvent, {
    item: {
      name,
      detail: `${grams > 0 ? `${fmt0(grams)} g, ` : ''}${fmt0(kcal)} kcal`,
      count,
    },
    scroller,
    sources: [...scroller.querySelectorAll<HTMLElement>('[data-pick]')].filter((r) =>
      keys.includes(r.dataset.pick!),
    ),
    free,
    aim: (under, y) => aimAt(under, y, meals, next),
    onDrop,
  });
}
