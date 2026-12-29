/**
 * What "Meal eintragen" changes for one entry only: the same draft as the meal editor's (`mealDraft.ts`), in a
 * store of its own, so it never meets the draft or the record of the saved meal. The ingredients stay those of
 * the whole meal; `factor` is the portion eaten and no change of the meal.
 *
 * A draft belongs to one visit of the page (`hooks/useLogVisit.ts`), and the visit is part of its slot: opened
 * again from the search, the same meal starts from its record, whatever an earlier visit left behind (the app was
 * ended on the page). `pruneVisitDrafts` removes such a rest a day later.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { rescaleItem, uuidv7, type Meal, type MealItem } from '@ft/shared';
import { currentItems } from './currentFood';
import type { UserDb } from './dexie';
import type { LogTarget } from './diaryMeals';
import { draftStore, visitSlot } from './editorDraft';
import { logItems } from './entries';
import { draftFromMeal, isDirty, mealItem, type MealDraft } from './mealDraft';
import { storePhotoBytes } from './photos';

export interface MealLogDraft extends MealDraft {
  visit: string;
  /** The portion of the whole meal that is eaten (0.5 = half). */
  factor: number;
}

export const mealLogDrafts = draftStore<MealLogDraft>({
  name: 'mealLogDraft',
  slotOf: (d) => visitSlot(d.mealId, d.visit),
});

/** An ingredient in a form or draft, with its React key (dropped on saving and logging). */
export type KeyedItem = MealItem & { key?: string };

const SAVED = 'saved:';

/**
 * The ingredients of the saved meal with keys that say which one each is (its food or name, the how manieth of
 * it): "Wiederherstellen" finds the missing ones by them, also after the meal changed.
 */
export function savedItems(items: readonly MealItem[]): KeyedItem[] {
  const seen = new Map<string, number>();
  return items.map((it) => {
    const part = it.foodId ?? `name:${it.name}`;
    const n = seen.get(part) ?? 0;
    seen.set(part, n + 1);
    return { ...it, key: `${SAVED}${part}#${n}` };
  });
}

/** Which ingredient of the saved meal this one is; null for one added for this entry. */
export const savedKeyOf = (item: KeyedItem): string | null => (item.key?.startsWith(SAVED) ? item.key : null);

export const mealLogStart =
  (visit: string) =>
  (meal: Meal): MealLogDraft => ({
    ...draftFromMeal(meal),
    items: savedItems(meal.items),
    visit,
    factor: 1,
  });

/** The ingredient at the portion eaten, as it is logged. */
export function portioned<T extends MealItem>(item: T, factor: number): T {
  // The whole meal is logged as it is, also an amount finer than the rounding below (1/3 of a loaf).
  if (factor === 1) return item;
  const quantity = Math.round(item.quantity * factor * 1000) / 1000;
  return quantity === item.quantity ? item : rescaleItem(item, quantity);
}

/** The way back: an ingredient at the amount eaten as part of the whole meal. */
export function unportioned<T extends MealItem>(item: T, factor: number): T {
  // Finer than `portioned` rounds, so the amount typed is the amount logged.
  return factor === 1 ? item : rescaleItem(item, Math.round((item.quantity / factor) * 1e6) / 1e6);
}

/** Appends ingredients at the amounts given ("Zutat hinzufügen"). Returns false when the meal is gone. */
export async function addItemsToMealLog(
  db: UserDb,
  mealId: string,
  visit: string,
  items: readonly MealItem[],
): Promise<boolean> {
  return db.transaction('rw', [db.meals, db.kv], async () => {
    const meal = await db.meals.get(mealId);
    if (!meal || meal.deleted) return false;
    const draft = (await mealLogDrafts.read(db, visitSlot(mealId, visit))) ?? mealLogStart(visit)(meal);
    const added = items.map((i) => unportioned(mealItem(i), draft.factor));
    await mealLogDrafts.write(db, { ...draft, items: [...draft.items, ...added] });
    return true;
  });
}

/**
 * Logs the draft as one group of its meal (`mealId`) and drops it. The saved meal is never written: a changed
 * name becomes the group's own, a picked photo the group's own (stored here, queued for upload), a removed one
 * leaves the group without; unchanged, the group is what logging the meal always gives. Returns the ids of the
 * entries, or null when the meal is gone.
 */
export async function logMealDraft(
  db: UserDb,
  draft: MealLogDraft,
  target: LogTarget,
): Promise<string[] | null> {
  if (draft.items.length === 0) throw new Error('An entry needs at least one ingredient');
  const slot = visitSlot(draft.mealId, draft.visit);
  const tables = [
    db.foodEntries,
    db.diaryMeals,
    db.meals,
    db.outbox,
    db.photos,
    db.kv,
    db.customFoods,
    db.foodCache,
  ];
  return db.transaction('rw', tables, async () => {
    const meal = await db.meals.get(draft.mealId);
    if (!meal || meal.deleted) return null;
    // Before the photo: a photo younger than its group is one a person added (`addedPhotoId`).
    const groupId = uuidv7();
    const picked = draft.photo === 'pending' ? await mealLogDrafts.readPhoto(db, slot) : null;
    const photoIds = picked
      ? [await storePhotoBytes(db, picked.bytes, picked.type)]
      : draft.photo === 'remove'
        ? []
        : null;
    const name = draft.name.trim().slice(0, 120);
    const items = (await currentItems(db, draft.items)).map((i) => portioned(i, draft.factor));
    const ids = await logItems(db, items, target, {
      mealId: meal.id,
      groupId,
      groupName: name === meal.name ? null : name,
      photoIds,
    });
    await mealLogDrafts.clear(db, slot);
    return ids;
  });
}

/** Whether something differs from the saved meal; the portion alone does not count. */
export const isMealLogChanged = (draft: MealLogDraft, meal: Meal): boolean => isDirty(draft, meal);
