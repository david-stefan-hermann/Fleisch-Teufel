/**
 * Unsaved edits of a saved meal (meal editor): the meal's kind of the editor draft (`editorDraft.ts`), under
 * `mealDraft:<id>` in `kv`. Nothing is written to the synced `meals` record until "Speichern"; the way through
 * the ingredient search (`/add?into=meal:<id>` → food page → back) keeps the draft.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { uuidv7, type Meal, type MealItem } from '@ft/shared';
import type { Change, UserDb } from './dexie';
import { draftStore, isDraftStale, type EditorDraftBase } from './editorDraft';
import { storePhotoBytes } from './photos';
import { patchRecord, saveRecord, trackChange } from './write';

/** `pasted`: `photo: 'keep'` keeps the copied photo on saving (shared by id, photos are immutable). */
export interface MealDraft extends EditorDraftBase<MealPaste> {
  mealId: string;
  name: string;
  items: MealItem[];
  /** `keep` the saved photo, `remove` it, or replace it with the `pending` draft photo. */
  photo: 'keep' | 'remove' | 'pending';
  /** Recipe mode: weight after cooking (see `Meal.cookedGrams`); missing on older drafts counts as null. */
  cookedGrams?: number | null;
}

/** The start of a meal pasted from the clipboard (`mealPaste` in `db/clipboard.ts`). */
export interface MealPaste {
  name: string;
  items: MealItem[];
  photoId: string | null;
}

/** The drafts of the meal editor; the slot is the meal's id. */
export const mealDrafts = draftStore<MealDraft>({ name: 'mealDraft', slotOf: (d) => d.mealId });
export const draftKey = mealDrafts.key;
export const draftPhotoKey = mealDrafts.photoKey;
export const readMealDraft = mealDrafts.read;
export const writeMealDraft = mealDrafts.write;
export const patchMealDraft = mealDrafts.patch;
export const clearMealDraft = mealDrafts.clear;
export const readMealDraftPhoto = mealDrafts.readPhoto;
export const setMealDraftPhoto = mealDrafts.setPhoto;
export const isMealDraftStale = isDraftStale;

export function draftFromMeal(
  meal: Pick<Meal, 'id' | 'name' | 'items' | 'updatedAt'> & Partial<Pick<Meal, 'cookedGrams'>>,
): MealDraft {
  return {
    mealId: meal.id,
    name: meal.name,
    items: meal.items,
    photo: 'keep',
    cookedGrams: meal.cookedGrams ?? null,
    baseUpdatedAt: meal.updatedAt,
  };
}

/** Only the item fields (diary entries or other objects may carry more). */
export function mealItem(i: MealItem): MealItem {
  const { foodId, source, name, brand, grams, portionLabel, portionGrams, quantity, per100, nutrients } = i;
  return { foodId, source, name, brand, grams, portionLabel, portionGrams, quantity, per100, nutrients };
}

/**
 * An ingredient as `isDirty` compares it: one with a food is that food at an amount, the rest is a copy that
 * follows the food (`currentFood.ts`), so a food changed meanwhile is no unsaved change of the meal.
 */
function comparableItem(i: MealItem) {
  const { foodId, source, grams, portionLabel, portionGrams, quantity } = i;
  return foodId ? { foodId, source, grams, portionLabel, portionGrams, quantity } : mealItem(i);
}

/** Whether the draft differs from the saved meal (name, ingredients and amounts, photo, cooked weight). */
export function isDirty(
  draft: MealDraft,
  meal: Pick<Meal, 'name' | 'items'> & Partial<Pick<Meal, 'cookedGrams'>>,
): boolean {
  return (
    draft.photo !== 'keep' ||
    (draft.name.trim() || meal.name) !== meal.name ||
    (draft.cookedGrams ?? null) !== (meal.cookedGrams ?? null) ||
    JSON.stringify(draft.items.map(comparableItem)) !== JSON.stringify(meal.items.map(comparableItem))
  );
}

/**
 * "Neues Meal" (Mehr → Meals): an empty draft under a new id, the record follows on "Speichern".
 * With `pasted` (the paste icon of the list) the draft starts as a copy of it. Returns the id for the
 * editor.
 */
export async function startNewMeal(db: UserDb, pasted?: MealPaste): Promise<string> {
  const mealId = uuidv7();
  const start = pasted && {
    name: pasted.name.trim().slice(0, 120),
    items: pasted.items.slice(0, 100).map(mealItem),
    photoId: pasted.photoId,
  };
  await writeMealDraft(db, {
    mealId,
    name: start?.name ?? '',
    items: start?.items ?? [],
    photo: 'keep',
    cookedGrams: null,
    isNew: true,
    ...(start && { pasted: start }),
  });
  return mealId;
}

/**
 * Stand-in for the record of a new meal while only its draft exists (the editor needs a `Meal`): empty,
 * or what a pasted draft started with (`MealDraft.pasted`), so the editor shows its photo and counts
 * only changes against it.
 */
export function newMealPlaceholder(mealId: string, pasted?: MealPaste | null): Meal {
  return {
    id: mealId,
    name: pasted?.name ?? '',
    items: pasted?.items ?? [],
    photoId: pasted?.photoId ?? null,
    cookedGrams: null,
    purgedAt: null,
    updatedAt: 0,
    deleted: false,
  };
}

/**
 * Writes the draft to the meal (one synced change) and drops it; a new meal's draft creates the record.
 * A pending photo is stored (and queued for upload) only now. Returns what it
 * wrote (`undoChange`), null when the meal is gone.
 */
export async function saveMealDraft(db: UserDb, draft: MealDraft): Promise<Change | null> {
  if (draft.items.length === 0) throw new Error('A meal needs at least one ingredient');
  // Photo, meal and draft in one transaction: an empty or vanished meal leaves no orphaned photo
  // behind, and a kill in between leaves no half-saved state.
  return db.transaction('rw', [db.meals, db.outbox, db.photos, db.kv], async () => {
    const change = trackChange();
    const meal = await db.meals.get(draft.mealId);
    if (!meal && draft.isNew) {
      const name = draft.name.trim().slice(0, 120);
      if (!name) throw new Error('A meal needs a name');
      const photo = draft.photo === 'pending' ? await readMealDraftPhoto(db, draft.mealId) : null;
      await saveRecord(db, 'meals', {
        id: draft.mealId,
        name,
        items: draft.items.map(mealItem),
        // `keep` on a pasted meal keeps the copied photo (shared by id), `remove` drops it.
        photoId: photo
          ? await storePhotoBytes(db, photo.bytes, photo.type)
          : draft.photo === 'keep'
            ? (draft.pasted?.photoId ?? null)
            : null,
        cookedGrams: draft.cookedGrams ?? null,
      });
      await clearMealDraft(db, draft.mealId);
      return change;
    }
    if (!meal || meal.deleted) return null;
    let photoId = meal.photoId;
    if (draft.photo === 'remove') photoId = null;
    if (draft.photo === 'pending') {
      const photo = await readMealDraftPhoto(db, draft.mealId);
      if (photo) photoId = await storePhotoBytes(db, photo.bytes, photo.type);
    }
    await patchRecord(db, 'meals', draft.mealId, {
      name: draft.name.trim().slice(0, 120) || meal.name,
      items: draft.items.map(mealItem),
      photoId,
      cookedGrams: draft.cookedGrams ?? null,
    });
    await clearMealDraft(db, draft.mealId);
    return change;
  });
}

/**
 * Appends an ingredient to the draft of a saved meal ("Zutat hinzufügen" in the editor), starting a
 * draft from the saved meal when there is none. Returns false when the meal is gone.
 */
export async function addItemToMealDraft(db: UserDb, mealId: string, item: MealItem): Promise<boolean> {
  return addItemsToMealDraft(db, mealId, [item]);
}

/** Like `addItemToMealDraft` for several ingredients at once (another saved meal taken apart). */
export async function addItemsToMealDraft(
  db: UserDb,
  mealId: string,
  items: readonly MealItem[],
): Promise<boolean> {
  return db.transaction('rw', [db.meals, db.kv], async () => {
    const meal = await db.meals.get(mealId);
    const saved = await readMealDraft(db, mealId);
    // A new meal has only its draft.
    if (!meal && !saved?.isNew) return false;
    if (meal?.deleted) return false;
    const draft = saved ?? draftFromMeal(meal!);
    await writeMealDraft(db, { ...draft, items: [...draft.items, ...items.map(mealItem)] });
    return true;
  });
}
