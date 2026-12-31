/** What a person does with rows of the foods list on a computer: the app's functions and toasts. No React. */
import type { Food, MealItem, Portion } from '@ft/shared';
import { copyFoodsToClipboard, copyFoodToClipboard, foodItem } from '@/db/clipboard';
import type { UserDb } from '@/db/dexie';
import { foodPin, readPinIndex, setPinned } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { getFood, rememberFood, rowFoodAmount, type FoodUsage } from '@/foods/foodService';
import { fmt0 } from '@/lib/format';
import { notify, notifyCopied } from '@/lib/notify';

export const nameOfFoods = (foods: readonly Food[]) =>
  foods.length === 1 ? `„${foods[0]!.name}“` : `${fmt0(foods.length)} Lebensmittel`;

interface Amounts {
  usage: FoodUsage;
  portions: ReadonlyMap<string, Portion[]>;
}

/** A food in the amount its row copies on the phone, with all its values where the server has more of them. */
export async function itemOf(db: UserDb, food: Food, { usage, portions }: Amounts): Promise<MealItem> {
  const full = food.source === 'bls' ? ((await getFood(db, food.id)) ?? food) : food;
  await rememberFood(db, full);
  return foodItem(full, rowFoodAmount(full, usage, portions.get(food.id)));
}

export async function copyFoods(db: UserDb, foods: readonly Food[], amounts: Amounts): Promise<void> {
  const [first] = foods;
  if (!first) return;
  if (foods.length === 1) {
    const amount = rowFoodAmount(first, amounts.usage, amounts.portions.get(first.id));
    const enrich = first.source === 'bls' ? () => getFood(db, first.id) : undefined;
    await copyFoodToClipboard(db, first, amount, enrich);
    notifyCopied(first.name);
    return;
  }
  const items = await Promise.all(foods.map((f) => itemOf(db, f, amounts)));
  const name = `${fmt0(foods.length)} Lebensmittel`;
  await copyFoodsToClipboard(db, name, items);
  notifyCopied(name);
}

export async function pinFoods(db: UserDb, foods: readonly Food[], on: boolean): Promise<void> {
  const pins = await readPinIndex(db);
  const changed = foods.filter((f) => pins.isPinned(foodPin(f)) !== on);
  for (const food of changed) await setPinned(db, foodPin(food), on, food);
  if (changed.length === 0) return;
  notify.undo(`${nameOfFoods(changed)} ${on ? 'angepinnt' : 'nicht mehr angepinnt'}`, () => {
    for (const food of changed) void setPinned(db, foodPin(food), !on, food);
  });
}

/** Own foods only: the others are not the person's to delete. */
export async function deleteFoods(db: UserDb, foods: readonly Food[]): Promise<void> {
  if (foods.length === 0) return;
  await db.transaction('rw', [db.customFoods, db.outbox], async () => {
    for (const food of foods) await deleteRecord(db, 'customFoods', food.id);
  });
  notify.undo(`${nameOfFoods(foods)} gelöscht`, () => {
    for (const food of foods) void restoreRecord(db, 'customFoods', food.id);
  });
}
