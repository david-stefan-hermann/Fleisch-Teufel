/**
 * The diary clipboard: one copied diary row (a single entry or a whole group) or a whole diary meal
 * ("Kopieren" in its ⋯ menu) on this device, filled by swiping a row to the right and pasted with the
 * paste icon of a diary meal. Lives in `kv` (not synced),
 * survives a reload and stays filled after pasting until it is cleared, something else is copied or
 * `CLIPBOARD_TTL_MS` after copying (pasting does not extend it).
 *
 * It holds a snapshot (item fields, group fields, photo ids), no references to the source entries: the
 * source may be changed or deleted afterwards. Photos are immutable, so their ids are shared, not copied.
 *
 * Trainings go into the same clipboard (`TrainingClipboard`, swipe right on a training row): only the
 * training card pastes them, only meals paste food.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  computeItem,
  EXERCISE_TYPE_MAP,
  get,
  groupTrainingEntries,
  isAutoTrainingKcal,
  isStepsEntry,
  metFor,
  N,
  ownPhotoIds,
  trainingItemsOf,
  trainingKcal,
  type ExerciseTemplate,
  type ExerciseType,
  type Food,
  type FoodEntry,
  type Intensity,
  type Meal,
  type MealItem,
  type ExerciseEntry,
  type TrainingItem,
} from '@ft/shared';
import type { UserDb } from './dexie';
import type { LogTarget } from './diaryMeals';
import type { MealPaste } from './mealDraft';
import type { PlanCopy } from './plan';
import type { TrainingPaste } from './trainingDraft';
import {
  diaryParts,
  entriesToMealItems,
  type TrainingToLog,
  entryToItem,
  firstPhotoId,
  firstTrainingPhoto,
  logParts,
  partsItems,
  type DiaryItem,
  type DiaryPart,
} from './entries';

export interface Clipboard {
  /**
   * `group`: entries logged together (saved meal, AI analysis); `entry`: one plain entry; `meal`: all
   * rows of a diary meal (`parts`).
   */
  kind: 'entry' | 'group' | 'meal';
  /** What the row showed: name for toasts, the menu and the default name when saving. */
  name: string;
  /** A single plain entry keeps the note of a quick entry. */
  items: DiaryItem[];
  mealId: string | null;
  groupName: string | null;
  aiAnalysisId: string | null;
  /**
   * A group's own photo list as stored (`ownPhotoIds`: a group whose photos were removed stays without,
   * null had none); a whole meal: the first photo of any group.
   */
  photoIds: string[] | null;
  /** Only `meal`: its rows, logged again with the same structure. `items` holds all their ingredients. */
  parts?: DiaryPart[];
  /**
   * Copied in the week plan: the dishes with their days, meals and portions, notes too. Only the plan pastes it; everybody
   * else takes the food above, which is empty when only notes were copied.
   */
  plan?: PlanCopy;
  copiedAt: number;
}

/** One copied training: what it was logged with, as a snapshot. */
export interface TrainingPart {
  typeKey: string;
  name: string;
  minutes: number;
  intensity: Intensity;
  met: number;
  note: string | null;
  kcal: number;
  /** The kcal were computed (they follow the weight of the day pasted into); false: typed, they stay. */
  auto: boolean;
  templateId: string | null;
  /** Parts with the same mark were logged together (a saved training) and are pasted together again. */
  group: string | null;
  /** The package's own name (`exerciseEntries.groupName`), kept on pasting; missing in older copies. */
  groupName?: string | null;
  /**
   * The package's own photo list as stored (`ownPhotoIds`), the same on all its parts; null: none (a single
   * training, a package without a list: pasting takes its saved training's photo). Missing in older copies.
   */
  photoIds?: string[] | null;
}

/** Copied trainings: a single one, or the activities of a saved training logged together. */
export interface TrainingClipboard {
  kind: 'training';
  name: string;
  parts: TrainingPart[];
  copiedAt: number;
}

/** Whatever the clipboard holds: food (`Clipboard`) or trainings. */
export type AnyClipboard = Clipboard | TrainingClipboard;

export const CLIPBOARD_KEY = 'clipboard';

/** The clipboard empties itself this long after copying. */
export const CLIPBOARD_TTL_MS = 30 * 60_000;

/** True once the content is older than `CLIPBOARD_TTL_MS` (or carries no copy time, broken data). */
export const clipboardExpired = (clip: { copiedAt?: unknown }, now: number): boolean =>
  typeof clip.copiedAt !== 'number' || now >= clip.copiedAt + CLIPBOARD_TTL_MS;

/** What the clipboard holds, null when empty or expired. Never writes: it runs inside live queries. */
export async function readClipboard(db: UserDb, now = Date.now()): Promise<AnyClipboard | null> {
  const row = await db.kv.get(CLIPBOARD_KEY);
  const clip = (row?.value as AnyClipboard | undefined) ?? null;
  return clip && !clipboardExpired(clip, now) ? clip : null;
}

/** Copies that read before they write and are not stored yet. */
let running = 0;
let copied: Promise<unknown> = Promise.resolve();

/** Announces a copy, so that a paste right after it waits for it (`readClipboardSettled`). */
export function whileCopying<T>(copy: Promise<T>): Promise<T> {
  running++;
  const done = copy.finally(() => void running--);
  copied = Promise.allSettled([copied, done]);
  return done;
}

export const isCopying = (): boolean => running > 0;

/** What a paste takes: what the clipboard holds once the running copies are stored, never what a page read before. */
export async function readClipboardSettled(db: UserDb): Promise<AnyClipboard | null> {
  await copied;
  return readClipboard(db);
}

/** Deletes the stored content once it has expired; something copied meanwhile stays. */
export async function pruneClipboard(db: UserDb, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const row = await db.kv.get(CLIPBOARD_KEY);
    const clip = row?.value as AnyClipboard | undefined;
    if (clip && clipboardExpired(clip, now)) await db.kv.delete(CLIPBOARD_KEY);
  });
}

/** The clipboard when it holds food (what meals paste), else null. */
export const foodClipboard = (clip: AnyClipboard | null | undefined): Clipboard | null =>
  clip && clip.kind !== 'training' && !(clip.plan && clip.items.length === 0) ? clip : null;

/** The clipboard when the week plan can paste it: food, or copied notes. */
export const planClipboard = (clip: AnyClipboard | null | undefined): Clipboard | null =>
  clip && clip.kind !== 'training' ? clip : null;

/** The clipboard when it holds trainings (what the training card pastes), else null. */
export const trainingClipboard = (clip: AnyClipboard | null | undefined): TrainingClipboard | null =>
  clip?.kind === 'training' ? clip : null;

// ---------------------------------------------------------------- pasting on the lists under "Mehr"
// One function per list decides what it takes (type safety): a training never reaches Meals or own
// foods, food never Trainings, a single ingredient never becomes a meal, a saved training never a sport.

/** What Mehr → Meals pastes as a new meal: a copied group or diary meal (the rule of "Als Meal speichern"). */
export function mealSource(clip: AnyClipboard | null | undefined): Clipboard | null {
  const food = foodClipboard(clip);
  return food && (food.kind === 'group' || food.kind === 'meal') && food.items.length > 0 ? food : null;
}

/** Sources an own food can be copied from (`/custom-food/new?copy=<id>`, the way of "Werte korrigieren"). */
const COPYABLE_SOURCES: ReadonlySet<string> = new Set(['bls', 'off', 'custom']);

/**
 * What Mehr → Eigene Lebensmittel pastes as a new own food: one copied entry of a food with an id (BLS,
 * Open Food Facts or own), never a quick entry or an analysed item without a food behind it.
 */
export function ownFoodSource(
  clip: AnyClipboard | null | undefined,
): { name: string; foodId: string } | null {
  const food = foodClipboard(clip);
  const item = food?.kind === 'entry' ? food.items[0] : undefined;
  return item?.foodId && COPYABLE_SOURCES.has(item.source) ? { name: item.name, foodId: item.foodId } : null;
}

/**
 * Whether the own food an `ownFoodSource` names is gone (deleted, or not on this device): the new own
 * food copies its values from it (`/custom-food/new?copy=`), so the list offers no paste then. Database
 * foods (BLS, Open Food Facts) never go.
 */
export async function ownFoodSourceGone(db: UserDb, foodId: string): Promise<boolean> {
  if (foodId.startsWith('bls:') || foodId.startsWith('off:')) return false;
  const food = await db.customFoods.get(foodId);
  return !food || food.deleted;
}

/** What a new own sport starts with. */
export interface SportPaste {
  name: string;
  met: number;
}

/**
 * What Mehr → Eigene Sportarten pastes as a new own sport: one copied sport or activity (never a saved
 * training or its package, never steps). An own sport gives its name and MET value of now, null once it is
 * gone (as `ownFoodSourceGone`); a built-in one the MET value of the copied intensity.
 */
export async function sportPaste(
  db: UserDb,
  clip: AnyClipboard | null | undefined,
): Promise<SportPaste | null> {
  const parts = trainingClipboard(clip)?.parts ?? [];
  const [part] = parts;
  if (!part || parts.length > 1 || part.group || part.templateId || isStepsEntry(part)) return null;
  if (EXERCISE_TYPE_MAP.has(part.typeKey)) return { name: part.name, met: part.met };
  const own = await db.exerciseTypes.get(part.typeKey);
  return own && !own.deleted ? { name: own.name, met: own.met } : null;
}

/** What a meal pasted from the clipboard starts with: name, ingredients, the first photo (shared). */
export function mealPaste(clip: Clipboard): MealPaste {
  return { name: clip.name, items: entriesToMealItems(clip.items), photoId: clip.photoIds?.[0] ?? null };
}

/**
 * What a training pasted from the clipboard starts with: its activities (sport, minutes, intensity,
 * note; kcal follow the day it is logged), and the first photo of any copied package
 * (`firstTrainingPhoto`, as "Als Training speichern" of the training card).
 */
export async function trainingPaste(db: UserDb, clip: TrainingClipboard): Promise<TrainingPaste> {
  const parts = clip.parts.filter((p) => !isStepsEntry(p));
  return {
    name: clip.name,
    items: parts.map((p) => ({
      typeKey: p.typeKey,
      typeName: p.name,
      minutes: p.minutes,
      intensity: p.intensity,
      note: p.note,
    })),
    photoId: await firstTrainingPhoto(db, parts),
  };
}

/** Training entries as parts to log again (diary order, a package keeps its mark). */
export function trainingParts(entries: readonly ExerciseEntry[]): TrainingPart[] {
  // Steps come from Apple Health once per day: they are never copied.
  return groupTrainingEntries(entries.filter((e) => !isStepsEntry(e))).flatMap((row) =>
    (row.kind === 'entry' ? [row.entry] : row.entries).map((e) => ({
      typeKey: e.typeKey,
      name: e.name,
      minutes: e.minutes,
      intensity: e.intensity,
      met: e.met,
      note: e.note ?? null,
      kcal: e.kcal,
      auto: isAutoTrainingKcal(e),
      templateId: e.templateId ?? null,
      group: row.kind === 'group' ? row.groupId : null,
      groupName: row.kind === 'group' ? (row.entries.find((g) => g.groupName)?.groupName ?? null) : null,
      photoIds: row.kind === 'group' ? ownPhotoIds(row.entries[0]!) : null,
    })),
  );
}

/** Copies trainings (a row or a package of the training card); replaces what was copied before. */
export async function copyTrainingToClipboard(
  db: UserDb,
  name: string,
  entries: readonly ExerciseEntry[],
): Promise<TrainingClipboard> {
  const clip: TrainingClipboard = {
    kind: 'training',
    name: name.trim().slice(0, 120),
    parts: trainingParts(entries),
    copiedAt: Date.now(),
  };
  await db.kv.put({ key: CLIPBOARD_KEY, value: clip });
  return clip;
}

/**
 * Parts as trainings to log on another day: computed kcal again with that day's weight (the stored
 * MET and minutes), typed kcal as they are; a package gets a new group (`logTrainings` gives each
 * mark a fresh `groupId`) and keeps its name and picture.
 */
export function copiesOf(parts: readonly TrainingPart[], weightKg: number): TrainingToLog[] {
  return parts
    .filter((p) => !isStepsEntry(p))
    .map((p) => ({
      typeKey: p.typeKey,
      name: p.name,
      minutes: p.minutes,
      intensity: p.intensity,
      met: p.met,
      weightKg,
      kcal: p.auto ? trainingKcal(p.met, weightKg, p.minutes) : p.kcal,
      note: p.note,
      templateId: p.templateId,
      photoIds: p.photoIds ?? null,
      ...(p.group && { group: p.group, groupName: p.groupName ?? null }),
    }));
}

/** kcal of the parts as they would be logged with `weightKg`. */
export const trainingPartsKcal = (parts: readonly TrainingPart[], weightKg: number) =>
  copiesOf(parts, weightKg).reduce((s, r) => s + r.kcal, 0);

export async function clearClipboard(db: UserDb): Promise<void> {
  await db.kv.delete(CLIPBOARD_KEY);
}

/** Copies a diary row; replaces what was copied before. A group keeps its group fields and photos. */
export async function copyToClipboard(
  db: UserDb,
  kind: 'entry' | 'group',
  name: string,
  entries: readonly FoodEntry[],
): Promise<Clipboard> {
  const first = entries[0];
  const group = kind === 'group' && first;
  const clip: Clipboard = {
    kind,
    name: name.trim().slice(0, 120),
    items: kind === 'entry' && first ? [entryToItem(first)] : entriesToMealItems(entries),
    mealId: group ? first.mealId : null,
    groupName: group ? first.groupName : null,
    aiAnalysisId: group ? first.aiAnalysisId : null,
    photoIds: group ? ownPhotoIds(first) : null,
    copiedAt: Date.now(),
  };
  await db.kv.put({ key: CLIPBOARD_KEY, value: clip });
  return clip;
}

/**
 * Copies a whole diary meal ("Kopieren" in its ⋯ menu): its rows keep their structure; `items` are all
 * ingredients and `photoIds` the first photo of any group (the meal photo when saving it).
 */
export async function copyMealToClipboard(
  db: UserDb,
  name: string,
  entries: readonly FoodEntry[],
): Promise<Clipboard> {
  const parts = diaryParts(entries);
  const photo = firstPhotoId(entries);
  const clip: Clipboard = {
    kind: 'meal',
    name: name.trim().slice(0, 120),
    items: partsItems(parts),
    mealId: null,
    groupName: null,
    aiAnalysisId: null,
    photoIds: photo ? [photo] : null,
    parts,
    copiedAt: Date.now(),
  };
  await db.kv.put({ key: CLIPBOARD_KEY, value: clip });
  return clip;
}

/**
 * Logs the clipboard into a diary meal: a group as a new group (new ids, new `groupId`, logged now) with
 * the same saved meal, name, analysis and photos; an entry as a plain entry; a meal row by row. Returns the new entry ids.
 */
export async function pasteClipboard(db: UserDb, clip: Clipboard, target: LogTarget): Promise<string[]> {
  if (clip.kind === 'meal') return logParts(db, clip.parts ?? [], target);
  return logParts(
    db,
    [
      {
        kind: clip.kind,
        items: clip.items,
        mealId: clip.mealId,
        // Without a saved meal a group needs a name to stay a group.
        groupName: clip.groupName ?? (clip.mealId ? null : clip.name),
        aiAnalysisId: clip.aiAnalysisId,
        photoIds: clip.photoIds,
      },
    ],
    target,
  );
}

/** Energy of the copied items (kcal). */
export function clipboardKcal(clip: Pick<Clipboard, 'items'>): number {
  return clip.items.reduce((s, i) => s + get(i.nutrients, N.kcal), 0);
}

// ---------------------------------------------------------------- copying from lists (search, editors)
// Each function replaces what was copied before and returns the clipboard; the toast is the caller's
// (`notifyCopied(clip.name)` in `lib/notify.ts`).

async function putClipboard<T extends AnyClipboard>(db: UserDb, clip: T): Promise<T> {
  await db.kv.put({ key: CLIPBOARD_KEY, value: clip });
  return clip;
}

/** One food item as the clipboard's single entry. */
function entryClip(item: DiaryItem, copiedAt = Date.now()): Clipboard {
  return {
    kind: 'entry',
    name: item.name.trim().slice(0, 120),
    items: [item],
    mealId: null,
    groupName: null,
    aiAnalysisId: null,
    photoIds: null,
    copiedAt,
  };
}

/** An amount of a food: `quantity` × the portion (`100 g` and 1 when the row shows values per 100 g). */
export interface FoodAmount {
  portionLabel: string;
  portionGrams: number;
  quantity: number;
}

/** The amount a row without one shows (values per 100 g or 100 ml). */
export const per100Amount = (food: Pick<Food, 'unit'>): FoodAmount => ({
  portionLabel: food.unit === 'ml' ? '100 ml' : '100 g',
  portionGrams: 100,
  quantity: 1,
});

/** A food at an amount as a logged item (what the food page would log). */
export function foodItem(food: Food, amount: FoodAmount): MealItem {
  const { grams, nutrients } = computeItem({ per100: food.nutrients, ...amount });
  return {
    foodId: food.id,
    source: food.source,
    name: food.name,
    brand: food.brand,
    grams,
    portionLabel: amount.portionLabel,
    portionGrams: amount.portionGrams,
    quantity: amount.quantity,
    per100: food.nutrients,
    nutrients,
  };
}

/** How long `copyFoodToClipboard` waits for the full nutrients of a BLS food before it keeps the compact ones. */
export const ENRICH_TIMEOUT_MS = 2500;

/**
 * Copies a food at an amount (a search row, an own food). With `enrich` (the full nutrients of a BLS food
 * from the server, `getFood(db, id, { enrich: true })`) the item is replaced once they arrive within
 * `ENRICH_TIMEOUT_MS`, while the clipboard still holds exactly this copy. Returns at once;
 * `enriched` settles when that step is over (tests).
 */
export async function copyFoodToClipboard(
  db: UserDb,
  food: Food,
  amount: FoodAmount,
  enrich?: () => Promise<Food | null>,
): Promise<Clipboard & { enriched?: Promise<void> }> {
  const clip = await putClipboard(db, entryClip(foodItem(food, amount)));
  if (!enrich) return clip;
  const enriched = (async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const full = await Promise.race([
      enrich().catch(() => null),
      new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), ENRICH_TIMEOUT_MS))),
    ]);
    clearTimeout(timer);
    if (!full) return;
    await db.transaction('rw', db.kv, async () => {
      const current = (await db.kv.get(CLIPBOARD_KEY))?.value as AnyClipboard | undefined;
      // Exactly this copy, not only the same `copiedAt`: a second copy in the same millisecond (a test, a
      // double write) would share the stamp and lose its content to the late values.
      if (JSON.stringify(current) !== JSON.stringify(clip)) return;
      await db.kv.put({ key: CLIPBOARD_KEY, value: entryClip(foodItem(full, amount), clip.copiedAt) });
    });
  })();
  return { ...clip, enriched };
}

/** Copies an ingredient (meal editor, group editor, AI review, "Meal eintragen") as it is. */
export async function copyItemToClipboard(db: UserDb, item: MealItem): Promise<Clipboard> {
  const [plain] = entriesToMealItems([item]);
  return putClipboard(db, entryClip(plain!));
}

/** Copies a saved meal at 1× as a group attached to it, with its photo (/meals, the food search). */
export async function copySavedMealToClipboard(
  db: UserDb,
  meal: Pick<Meal, 'id' | 'name' | 'items' | 'photoId'>,
): Promise<Clipboard> {
  return putClipboard(db, {
    kind: 'group',
    name: meal.name.trim().slice(0, 120),
    items: entriesToMealItems(meal.items),
    mealId: meal.id,
    groupName: null,
    aiAnalysisId: null,
    photoIds: meal.photoId ? [meal.photoId] : null,
    copiedAt: Date.now(),
  });
}

/** Copies several saved meals: one group per meal, pasted like a copied diary meal. */
export async function copySavedMealsToClipboard(
  db: UserDb,
  name: string,
  meals: readonly Pick<Meal, 'id' | 'name' | 'items' | 'photoId'>[],
): Promise<Clipboard> {
  const parts: DiaryPart[] = meals.map((meal) => ({
    kind: 'group',
    items: entriesToMealItems(meal.items),
    mealId: meal.id,
    groupName: null,
    aiAnalysisId: null,
    photoIds: meal.photoId ? [meal.photoId] : null,
  }));
  const photo = meals.find((m) => m.photoId)?.photoId;
  return putClipboard(db, {
    kind: 'meal',
    name: name.trim().slice(0, 120),
    items: partsItems(parts),
    mealId: null,
    groupName: null,
    aiAnalysisId: null,
    photoIds: photo ? [photo] : null,
    parts,
    copiedAt: Date.now(),
  });
}

/** Copies several foods at their amounts: one entry each, pasted like a copied diary meal. */
export async function copyFoodsToClipboard(
  db: UserDb,
  name: string,
  items: readonly MealItem[],
): Promise<Clipboard> {
  const parts: DiaryPart[] = items.map((item) => ({
    kind: 'entry',
    items: entriesToMealItems([item]),
    mealId: null,
    groupName: null,
    aiAnalysisId: null,
    photoIds: null,
  }));
  return putClipboard(db, {
    kind: 'meal',
    name: name.trim().slice(0, 120),
    items: partsItems(parts),
    mealId: null,
    groupName: null,
    aiAnalysisId: null,
    photoIds: null,
    parts,
    copiedAt: Date.now(),
  });
}

/** What a training part is made of: the sport (for its MET), the activity's values and the weight. */
export interface ActivityToCopy {
  typeKey: string;
  /** The sport's name as an entry carries it. */
  name: string;
  type: Pick<ExerciseType, 'met'>;
  minutes: number;
  intensity: Intensity;
  note?: string | null;
}

function activityPart(a: ActivityToCopy, weightKg: number, templateId: string | null, group: string | null) {
  const met = metFor(a.type, a.intensity);
  return {
    typeKey: a.typeKey,
    name: a.name,
    minutes: a.minutes,
    intensity: a.intensity,
    met,
    note: a.note?.trim() || null,
    kcal: trainingKcal(met, weightKg, a.minutes),
    // Computed kcal: pasting computes them again with that day's weight.
    auto: true,
    templateId,
    group,
    photoIds: null,
  } satisfies TrainingPart;
}

/** Copies a sport with the row's values (the training search) as one training. */
export async function copySportToClipboard(
  db: UserDb,
  sport: ActivityToCopy,
  weightKg: number,
): Promise<TrainingClipboard> {
  return putClipboard(db, {
    kind: 'training',
    name: sport.name.trim().slice(0, 120),
    parts: [activityPart(sport, weightKg, null, null)],
    copiedAt: Date.now(),
  });
}

/** Copies one activity (training editor, "Training eintragen", a part of a package) as one training. */
export async function copyActivityToClipboard(
  db: UserDb,
  activity: ActivityToCopy,
  weightKg: number,
): Promise<TrainingClipboard> {
  return copySportToClipboard(db, activity, weightKg);
}

/**
 * Copies a saved training with all its activities and its photo (attached to it by `templateId`, all under one mark, so
 * they paste as one package, also a single activity: a thing of a saved training is a package). `typeOf` resolves a sport by its key; an activity whose
 * sport is unknown on this device is left out. Null when none is left.
 */
export async function copySavedTrainingToClipboard(
  db: UserDb,
  training: Pick<
    ExerciseTemplate,
    'id' | 'name' | 'typeKey' | 'typeName' | 'minutes' | 'intensity' | 'note' | 'photoId'
  > & {
    extraItems?: TrainingItem[] | null;
  },
  typeOf: (typeKey: string) => Pick<ExerciseType, 'met'> | undefined,
  weightKg: number,
): Promise<TrainingClipboard | null> {
  const items = trainingItemsOf(training).flatMap((i) => {
    const type = typeOf(i.typeKey);
    return type ? [{ ...i, type, name: i.typeName }] : [];
  });
  if (items.length === 0) return null;
  const group = training.id;
  // Its photo of this moment, as `copySavedMealToClipboard`.
  const photoIds = training.photoId ? [training.photoId] : null;
  return putClipboard(db, {
    kind: 'training',
    name: training.name.trim().slice(0, 120),
    parts: items.map((i) => ({ ...activityPart(i, weightKg, training.id, group), photoIds })),
    copiedAt: Date.now(),
  });
}
