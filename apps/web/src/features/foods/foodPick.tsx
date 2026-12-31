import type { Food, FoodEntry, Meal, MealItem } from '@ft/shared';
import { createContext, use, useLayoutEffect, type ComponentProps, type ReactNode } from 'react';
import { ItemRow } from '@/components/ItemRow';
import { foodItem, type FoodAmount } from '@/db/clipboard';
import { mealItem } from '@/db/mealDraft';

/** What a row of the food search stands for. */
export type RowDish = { meal: Meal } | { food: Food; amount: FoodAmount } | { entry: FoodEntry };

/** A row that was chosen, in the amount it shows. */
export interface FoundDish {
  /** `meal:<id>` or `food:<id>`. */
  key: string;
  name: string;
  /** A saved meal; its ingredients are `items`. */
  mealId: string | null;
  items: readonly MealItem[];
  /** A food of the database: its full nutrients may still have to be fetched (`getFood`). */
  food?: { food: Food; amount: FoodAmount };
}

/** The food search as a list to choose from (the week plan), instead of logging. */
export interface FoodPick {
  onPick: (dish: FoundDish) => void;
  /** The rows that show, by their key: what is dragged or copied. */
  found: Map<string, FoundDish>;
  chosen?: string | null;
  /** How often it is planned already in the week that shows. */
  times?: (key: string) => number;
  /** Above the results. */
  top?: (query: string) => ReactNode;
}

/** Without it, always on a phone, the search is the one that logs. */
export const FoodPickContext = createContext<FoodPick | null>(null);
export const useFoodPick = () => use(FoodPickContext);

function foundOf(dish: RowDish): FoundDish {
  if ('meal' in dish) {
    const { id, name, items } = dish.meal;
    return { key: `meal:${id}`, name, mealId: id, items };
  }
  if ('food' in dish)
    return {
      key: `food:${dish.food.id}`,
      name: dish.food.name,
      mealId: null,
      items: [foodItem(dish.food, dish.amount)],
      food: dish,
    };
  const { entry } = dish;
  return {
    key: `food:${entry.foodId ?? entry.name}`,
    name: entry.name,
    mealId: null,
    items: [mealItem(entry)],
  };
}

type RowProps = ComponentProps<typeof ItemRow>;

/** A row of the food search; with `FoodPickContext` one to choose and to drag, without link, swipe and "+". */
export function DishRow({ dish, ...row }: RowProps & { dish?: RowDish }) {
  const pick = useFoodPick();
  if (!pick) return <ItemRow {...row} />;
  // A product this device does not know yet has no values to plan with.
  if (!dish) return <ItemRow title={row.title} pinned={row.pinned} value={row.value} onPage />;
  return <PickedRow row={row} dish={foundOf(dish)} pick={pick} />;
}

function PickedRow({ row, dish, pick }: { row: RowProps; dish: FoundDish; pick: FoodPick }) {
  const { found } = pick;
  const { key } = dish;
  // With the row, not after it: Enter in the field takes it as soon as it shows.
  useLayoutEffect(() => {
    found.set(key, dish);
  });
  const times = pick.times?.(key) ?? 0;
  return (
    <ItemRow
      title={row.title}
      subtitle={row.subtitle}
      leading={row.leading}
      value={row.value && (times > 0 ? { ...row.value, sub: `${times}× geplant` } : row.value)}
      pinned={row.pinned}
      onPage
      onOpen={() => pick.onPick(dish)}
      data-dish={key}
      data-chosen={pick.chosen === key ? '' : undefined}
    />
  );
}
