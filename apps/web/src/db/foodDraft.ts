/**
 * Unsaved edits of an own food (its editor): the food's kind of the editor draft (`editorDraft.ts`), under
 * `foodDraft:<id>` in `kv`, the twin of `mealDraft.ts` and `trainingDraft.ts`. Nothing is written to the
 * synced `customFoods` record until "Speichern". A new food is a draft with `isNew` and no record. An own
 * food has no photo.
 *
 * The pure logic of the form (couplings of the nutrients, per 100 g or per portion) is
 * `features/foods/customFoodForm.ts`; here is what the device keeps of it.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { latestPortions, ownPortions, portionKey, uuidv7, type CustomFood, type Portion } from '@ft/shared';
import type { Change, UserDb } from './dexie';
import { draftStore, recordsVersion, type EditorDraftBase, type RecordVersion } from './editorDraft';
import { saveCustomFood } from './portions';
import { trackChange } from './write';

/** The value fields of the form. */
export const FORM_CODES = [
  'kcal',
  'kj',
  'protein',
  'carbs',
  'sugar',
  'fat',
  'satFat',
  'fiber',
  'salt',
  'sodium',
] as const;
export type FormCode = (typeof FORM_CODES)[number];
export type FormValues = Record<FormCode, number | null>;

export interface NutrientFormState {
  values: FormValues;
  /** kcal are the formula result of the macros. */
  kcalAuto: boolean;
  /** kJ are derived from the kcal (false: typed kJ, the kcal come from them). */
  kjAuto: boolean;
  /** Sodium is derived from the salt (false: typed sodium, the salt comes from it). */
  sodiumAuto: boolean;
}

/** The values and what they are for: 100 g, or one portion of `servingGrams`. */
export interface BasisState {
  mode: 'per100' | 'perPortion';
  servingGrams: number | null;
  nutrients: NutrientFormState;
  /**
   * Per portion only: the same values per 100 g, when the form had values as "pro Portion" was chosen. They
   * are what is saved, and what the fields show for the portion follows from them. Null when the values were
   * typed (or read from a label) per portion: then they count for whatever size is given.
   */
  base: NutrientFormState | null;
}

/** What the form shows of a food: the start of its draft (`foodStart` in `customFoodForm.ts`). */
export interface FoodStart {
  name: string;
  brand: string;
  /** As typed; its digits are what is saved. */
  barcode: string;
  unit: 'g' | 'ml';
  basis: BasisState;
  portions: Portion[];
}

export interface FoodDraft extends FoodStart, EditorDraftBase<FoodStart> {
  foodId: string;
  /** Portions of the food page (`foodPortions`) the list began with: saving takes their records over. */
  takenOver: string[];
  /** The row below the list, typed but not added yet. */
  newPortion: { label: string; grams: number | null };
  /** The name of the food a copy was made of (badge). */
  copyOf?: string;
  /** The model's note on the label (what was missing), shown until saving. */
  labelNote?: string | null;
  /** The form was filled from a label. */
  fromLabel?: true;
}

/** The drafts of the own food editor; the slot is the food's id. */
export const foodDrafts = draftStore<FoodDraft>({ name: 'foodDraft', slotOf: (d) => d.foodId });

/**
 * An own food as its editor shows it: with the portions added on the food page (`foodPortions`), which its
 * list holds too. `updatedAt` is the version of all of it (the food's, then id and version of every portion),
 * so a portion added, changed or deleted elsewhere counts as a change of what the draft started from.
 */
export interface OwnFood extends Omit<CustomFood, 'updatedAt'> {
  updatedAt: RecordVersion;
  added: (Portion & { id: string })[];
}

export async function readOwnFood(db: UserDb, id: string): Promise<OwnFood | undefined> {
  const food = await db.customFoods.get(id);
  if (!food) return undefined;
  const added = latestPortions(
    await db.foodPortions
      .where('foodId')
      .equals(id)
      .filter((p) => !p.deleted)
      .toArray(),
  );
  return {
    ...food,
    added,
    updatedAt: added.length ? `${food.updatedAt} ${recordsVersion(added)}` : food.updatedAt,
  };
}

/** The portions the form lists: the person's own before the food's. */
export const listedPortions = (food: { portions: Portion[] }, added: readonly Portion[]): Portion[] =>
  ownPortions(food, added).map(({ label, grams }) => ({ label, grams }));

/** The draft of an unchanged food; `start`: what the form shows of it. */
export const draftFromFood = (food: OwnFood, start: FoodStart): FoodDraft => ({
  ...start,
  foodId: food.id,
  takenOver: food.added.map((p) => p.id),
  newPortion: { label: '', grams: null },
  baseUpdatedAt: food.updatedAt,
});

/**
 * A new food: a draft under a new id with what it begins with (empty, a name or barcode of the search, a
 * copy), the record follows on "Speichern". Returns the id for the editor.
 */
export async function startNewFood(db: UserDb, start: FoodStart, copyOf?: string): Promise<string> {
  const foodId = uuidv7();
  await foodDrafts.write(db, {
    ...start,
    foodId,
    takenOver: [],
    newPortion: { label: '', grams: null },
    isNew: true,
    pasted: start,
    ...(copyOf !== undefined && { copyOf }),
  });
  return foodId;
}

/** Stand-in for the record of a new food while only its draft exists (as `newMealPlaceholder`). */
export const newFoodPlaceholder = (id: string): OwnFood => ({
  id,
  name: '',
  brand: null,
  barcode: null,
  unit: 'g',
  nutrients: {},
  portions: [],
  added: [],
  updatedAt: 0,
  deleted: false,
});

const comparable = (f: FoodStart) =>
  JSON.stringify([
    f.name.trim(),
    f.brand.trim(),
    f.barcode.replace(/\D/g, ''),
    f.unit,
    f.basis.mode,
    f.basis.servingGrams,
    f.basis.nutrients,
    f.portions.map((p) => [p.label, p.grams]),
  ]);

/** Whether the draft holds anything of the person's own against `start` (a half typed portion counts). */
export const isFoodDirty = (draft: FoodDraft, start: FoodStart): boolean =>
  draft.newPortion.label.trim() !== '' ||
  draft.newPortion.grams !== null ||
  comparable(draft) !== comparable(start);

/**
 * The list after an undo put a removed portion back: one added under its name meanwhile gives way (one
 * portion per name). `before`: the list as it was without it.
 */
export const withReturned = (before: readonly Portion[], after: readonly Portion[]): Portion[] => {
  const back = new Set(after.filter((p) => !before.includes(p)).map(portionKey));
  return after.filter((p) => !before.includes(p) || !back.has(portionKey(p)));
};

/**
 * Writes the draft to the food (one synced change; fields the form does not know stay) and drops it; a new
 * food's draft creates the record. Returns it and what the save wrote (`undoChange`), null when the food is gone: saving never brings it back.
 */
export async function saveFoodDraft(
  db: UserDb,
  draft: Pick<FoodDraft, 'foodId' | 'isNew' | 'takenOver'>,
  fields: Omit<CustomFood, 'id' | 'updatedAt' | 'deleted'>,
): Promise<{ record: CustomFood; change: Change } | null> {
  return db.transaction('rw', [db.customFoods, db.foodPortions, db.outbox, db.kv], async () => {
    const change = trackChange();
    const stored = await db.customFoods.get(draft.foodId);
    if (stored ? stored.deleted : !draft.isNew) return null;
    const record = await saveCustomFood(db, draft.foodId, fields, draft.takenOver);
    await foodDrafts.clear(db, draft.foodId);
    return { record, change };
  });
}
