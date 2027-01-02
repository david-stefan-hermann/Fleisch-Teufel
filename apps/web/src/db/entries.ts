/** Diary write operations used by several screens (kept outside components: pure data logic). */
import {
  foodFromMeal,
  groupDiaryEntries,
  groupTrainingEntries,
  isStepsEntry,
  MAX_HINT_LENGTH,
  QUICK_ENTRY_DEFAULT_NAMES,
  QUICK_ENTRY_NAME,
  quickAddNutrients,
  quickEntryTitle,
  rescaleItem,
  scaleNutrients,
  trainingWeight,
  uuidv7,
  type AiAnalysisResult,
  type ExerciseEntry,
  type TrainingItem,
  type FoodEntry,
  type ISODate,
  type Meal,
  type MealItem,
  type TrainingRow,
  groupPicture,
  ownPhotoIds,
  photoIdsOf,
  stableStringify,
} from '@ft/shared';
import type { AiItem } from './aiDraft';
import type { Change, UserDb } from './dexie';
import {
  applyLogTarget,
  placeMovedEntry,
  prepareMealTarget,
  type LogTarget,
  type MealRef,
} from './diaryMeals';
import { addItemToMealDraft } from './mealDraft';
import { storePhoto, storePhotoBytes } from './photos';
import { renumberRows, rowKey } from './rowOrder';
import { patchRecord, saveRecord, trackChange, upsertRecord } from './write';

export type NewFoodEntry = Omit<
  FoodEntry,
  | 'id'
  | 'updatedAt'
  | 'deleted'
  | 'date'
  | 'loggedAt'
  | 'groupId'
  | 'groupName'
  | 'photoId'
  | 'photoIds'
  | 'note'
  | 'diaryMealId'
>;

/** A logged item that may carry the note of the quick entry it was copied from (`entryToItem`). */
export type DiaryItem = MealItem & { note?: string | null };

/** Logs one food on a day (the food page). Returns the id of the new entry. */
export async function logFoodEntry(
  db: UserDb,
  item: NewFoodEntry,
  date: string,
  target: LogTarget = { date, meal: item.meal },
): Promise<string> {
  const id = uuidv7();
  await db.transaction('rw', [db.foodEntries, db.diaryMeals, db.outbox], async () => {
    await saveRecord(db, 'foodEntries', {
      ...item,
      ...(await applyLogTarget(db, target)),
      id,
      date,
      loggedAt: Date.now(),
      groupId: null,
      groupName: null,
      photoId: null,
      photoIds: null,
      note: null,
    });
  });
  return id;
}

/** What the food page changes of an entry it edits. */
export type EditedFoodFields = Omit<NewFoodEntry, 'meal' | 'mealId' | 'aiAnalysisId'>;

/**
 * "Änderungen übernehmen" of the food page: the fields over the record as stored. The entry changes
 * its meal only with `move` (the person picked another one).
 */
export async function updateFoodEntry(
  db: UserDb,
  entry: FoodEntry,
  fields: EditedFoodFields,
  move: MealRef | null,
): Promise<Change> {
  const target = move && (await prepareMealTarget(db, move));
  return db.transaction('rw', [db.foodEntries, db.diaryMeals, db.settings, db.outbox], async () => {
    const change = trackChange();
    const place = target ? await placeMovedEntry(db, entry.id, target) : null;
    await upsertRecord(db, 'foodEntries', entry.id, (prev) => ({
      ...(prev ?? entry),
      ...fields,
      ...place,
    }));
    return change;
  });
}

/** The own portion of a food made from a quick entry: its values count for an assumed 100 g. */
export const QUICK_FOOD_PORTION = { label: 'Portion', grams: 100 } as const;

/** What the quick entry form holds: the text and the typed values. */
export interface QuickEntryValues {
  meal: number;
  /** "Was hast du gegessen?", in full; may be empty. */
  text: string;
  kcal: number;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

/** The fields of a quick entry from the form: values without a food, the text as note and title. */
function quickEntryFields(v: QuickEntryValues, keepName?: string) {
  const text = v.text.trim().slice(0, MAX_HINT_LENGTH);
  return {
    source: 'quick' as const,
    foodId: null,
    // Without a text an entry of an older app version keeps the name it has.
    name: text ? quickEntryTitle(text) : (keepName ?? QUICK_ENTRY_NAME),
    brand: null,
    grams: null,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: quickAddNutrients({
      kcal: v.kcal,
      proteinG: v.proteinG ?? undefined,
      carbsG: v.carbsG ?? undefined,
      fatG: v.fatG ?? undefined,
    }),
    meal: v.meal,
    mealId: null,
    aiAnalysisId: null,
    note: text || null,
  };
}

/**
 * "Eintragen" of the quick entry form: a plain entry with the typed values (no food, no group). The
 * full text goes into `note`, its shortened first line is the name. Returns the id of the new entry.
 */
export async function logQuickEntry(
  db: UserDb,
  date: ISODate,
  values: QuickEntryValues,
  target: LogTarget = { date, meal: values.meal },
): Promise<string> {
  const id = uuidv7();
  await db.transaction('rw', [db.foodEntries, db.diaryMeals, db.outbox], async () => {
    await saveRecord(db, 'foodEntries', {
      ...quickEntryFields(values),
      ...(await applyLogTarget(db, target)),
      id,
      date,
      loggedAt: Date.now(),
      groupId: null,
      groupName: null,
      photoId: null,
      photoIds: null,
    });
  });
  return id;
}

/**
 * "Änderungen übernehmen" of a quick entry: text and values over the record as stored; day, time and
 * group stay. The entry changes its meal only with `move` (the person picked another one in the head),
 * placed like a moved entry of the food page (`updateFoodEntry`).
 */
export async function saveQuickEntry(
  db: UserDb,
  entry: FoodEntry,
  values: QuickEntryValues,
  move: MealRef | null = null,
): Promise<Change> {
  const keep = QUICK_ENTRY_DEFAULT_NAMES.includes(entry.name) ? entry.name : undefined;
  const target = move && (await prepareMealTarget(db, move));
  return db.transaction('rw', [db.foodEntries, db.diaryMeals, db.settings, db.outbox], async () => {
    const change = trackChange();
    const place = target ? await placeMovedEntry(db, entry.id, target) : null;
    await upsertRecord(db, 'foodEntries', entry.id, (prev) => {
      const stored = prev ?? entry;
      const fields = quickEntryFields(values, keep);
      return { ...stored, ...fields, ...(stored.source !== 'quick' && keptFood(stored, fields)), ...place };
    });
    return change;
  });
}

/**
 * A quick entry pinned while its form held changes is a food entry by now: the values are saved as that
 * food's one portion, so the entry stays with the pinned food.
 */
function keptFood(stored: FoodEntry, fields: ReturnType<typeof quickEntryFields>) {
  return {
    source: stored.source,
    foodId: stored.foodId,
    brand: stored.brand,
    name: fields.note ? fields.name : stored.name,
    grams: QUICK_FOOD_PORTION.grams,
    portionLabel: QUICK_FOOD_PORTION.label,
    portionGrams: QUICK_FOOD_PORTION.grams,
    per100: fields.nutrients,
  };
}

/** The text a quick entry shows in its form: the note, else the name the person gave it. */
export function quickEntryText(entry: Pick<FoodEntry, 'name' | 'note'>): string {
  return entry.note ?? (QUICK_ENTRY_DEFAULT_NAMES.includes(entry.name) ? '' : entry.name);
}

/** Saves a training entry; editing keeps its day, time, group, picture and saved training. */
export async function saveExercise(
  db: UserDb,
  { group: _group, groupName: _name, photoIds: _photos, ...data }: TrainingToLog & { date: ISODate },
  existing: ExerciseEntry | null,
): Promise<void> {
  if (existing?.fromPlan) {
    // The entry of a training session follows it, also while this form is open: only what was changed here is written.
    const changed = Object.entries(data).filter(
      ([key, value]) =>
        key !== 'date' &&
        value !== undefined &&
        stableStringify(value) !== stableStringify(existing[key as keyof ExerciseEntry] ?? null),
    );
    await patchRecord(db, 'exerciseEntries', existing.id, Object.fromEntries(changed));
  } else if (existing)
    // Over the record as stored: one deleted meanwhile stays deleted.
    await upsertRecord(db, 'exerciseEntries', existing.id, (now = existing) => ({
      ...now,
      ...data,
      groupId: now.groupId ?? null,
      groupName: now.groupName ?? null,
      photoIds: now.photoIds ?? null,
      templateId: data.templateId === undefined ? (now.templateId ?? null) : data.templateId,
      date: now.date,
    }));
  else
    await saveRecord(db, 'exerciseEntries', {
      ...data,
      templateId: data.templateId ?? null,
      groupId: null,
      groupName: null,
      photoIds: null,
      steps: null,
      distanceM: null,
      id: uuidv7(),
      loggedAt: Date.now(),
    });
}

/**
 * The weight a training's computed kcal use on a date (`trainingWeight` over the live weights), read
 * inside the caller's transaction when it includes `weightEntries`.
 */
export async function readTrainingWeight(
  db: UserDb,
  date: ISODate,
): Promise<{ kg: number; standard: boolean }> {
  const weights = await db.weightEntries.filter((w) => !w.deleted).toArray();
  return trainingWeight(weights, date);
}

/**
 * A training to log: the fields of an `ExerciseEntry` without ids, date and times. Newer optional
 * fields may be left out (filled with null here, like `NewFoodEntry`).
 */
export type TrainingToLog = Omit<
  ExerciseEntry,
  | 'id'
  | 'updatedAt'
  | 'deleted'
  | 'purgedAt'
  | 'loggedAt'
  | 'date'
  | 'templateId'
  | 'groupId'
  | 'groupName'
  | 'photoIds'
  | 'steps'
  | 'distanceM'
> & {
  templateId?: string | null;
  /** Rows with the same mark share a new `groupId` (the activities of one saved training). */
  group?: string;
  /** Own name of the package a marked row goes into (a pasted package keeps its name); null without. */
  groupName?: string | null;
  /** The package's own photo list (a pasted package keeps its picture); null: the saved training's photo now. */
  photoIds?: string[] | null;
};

/**
 * Logs several trainings of one day at once (the activities of a saved training), each as its own
 * entry, in one transaction, in the given order (`loggedAt` ascending). Rows with the same `group`
 * mark share a fresh `groupId`. What is logged is logged: every row of a package gets the package's own
 * photo list (`photoIds`, else `loggedPhotoIds`: the saved training's photo of this moment), so a later
 * change or deletion of the training never reaches it. `groupIds`: the package ids by mark, when the caller
 * needs one before (`logTrainingDraft`). Returns the new ids (undo deletes them).
 */
export async function logTrainings(
  db: UserDb,
  date: ISODate,
  rows: readonly TrainingToLog[],
  groupIds: ReadonlyMap<string, string> = new Map(),
): Promise<string[]> {
  const now = Date.now();
  return db.transaction('rw', [db.exerciseEntries, db.exerciseTemplates, db.outbox], async () => {
    const ids: string[] = [];
    const groups = new Map(groupIds);
    const groupPhotos = new Map<string, string[] | null>();
    /** The list of a package's rows; a row without a mark but with a saved training is a package of its own. */
    const photosOf = async (mates: readonly TrainingToLog[]): Promise<string[] | null> => {
      const given = mates.find((r) => r.photoIds)?.photoIds ?? null;
      const templateId = mates.find((r) => r.templateId)?.templateId;
      // A package without a saved training has nothing a photo could come from.
      if (!templateId) return given ?? [];
      return loggedPhotoIds(given, await db.exerciseTemplates.get(templateId));
    };
    for (const [i, source] of rows.entries()) {
      const { group, groupName, photoIds: _given, ...row } = source;
      const id = uuidv7();
      let groupId: string | null = null;
      if (group !== undefined) {
        groupId = groups.get(group) ?? uuidv7();
        groups.set(group, groupId);
        if (!groupPhotos.has(group))
          groupPhotos.set(group, await photosOf(rows.filter((r) => r.group === group)));
      }
      await saveRecord(db, 'exerciseEntries', {
        ...row,
        templateId: row.templateId ?? null,
        groupId,
        groupName: groupId ? groupName?.trim().slice(0, 80) || null : null,
        photoIds:
          group !== undefined ? groupPhotos.get(group)! : row.templateId ? await photosOf([source]) : null,
        steps: null,
        distanceM: null,
        id,
        date,
        loggedAt: now + i,
      });
      ids.push(id);
    }
    return ids;
  });
}

/** Key of a training card row: the entry id, or `group:<groupId>` for a package (`rowKey`). */
export const trainingRowKey = (row: TrainingRow<ExerciseEntry>) => rowKey(row);

/**
 * New order of the day's training rows (steps excluded; drag in the training card). The rows take the
 * day's existing `loggedAt` values in the new order (`renumberRows`, the same rule as a diary meal's
 * rows), a package's activities together in their inner order; keys without a live row are ignored,
 * rows missing from `orderedKeys` keep their relative place at the end. Only entries whose `loggedAt`
 * changes are written. `loggedAt` is the only order key (card, day image, CSV); the training
 * suggestions use it only as a tie-break within a day. Returns the previous key order (undo).
 */
export async function reorderTrainings(
  db: UserDb,
  date: ISODate,
  orderedKeys: readonly string[],
): Promise<string[]> {
  return db.transaction('rw', [db.exerciseEntries, db.outbox], () =>
    renumberTrainingDay(db, date, orderedKeys),
  );
}

/**
 * The renumbering of `reorderTrainings` without its own transaction: call it inside one that writes
 * `exerciseEntries` and `outbox` (also used after activities were added to a package). Returns the
 * previous key order.
 */
export async function renumberTrainingDay(
  db: UserDb,
  date: ISODate,
  orderedKeys: readonly string[],
): Promise<string[]> {
  const { previous, changes } = renumberRows(
    groupTrainingEntries(await liveTrainings(db, date)),
    orderedKeys,
  );
  for (const { entry, loggedAt } of changes) await patchRecord(db, 'exerciseEntries', entry.id, { loggedAt });
  return previous;
}

/** The live trainings of a day without its steps (the training card's rows). */
export async function liveTrainings(db: UserDb, date: ISODate): Promise<ExerciseEntry[]> {
  return (await db.exerciseEntries.where('date').equals(date).toArray()).filter(
    (e) => !e.deleted && !isStepsEntry(e),
  );
}

/** The fields of a saved training from its activities: activity 1 in the flat fields, the rest in `extraItems`. */
export function trainingFields(items: readonly TrainingItem[]) {
  const [first, ...rest] = items;
  if (!first) throw new Error('A saved training needs an activity');
  return {
    typeKey: first.typeKey,
    typeName: first.typeName,
    minutes: first.minutes,
    intensity: first.intensity,
    note: first.note?.trim() || null,
    // Only its own fields: a draft's activity also carries its key.
    extraItems: rest.length
      ? rest.map(({ typeKey, typeName, minutes, intensity, note }) => ({
          typeKey,
          typeName,
          minutes,
          intensity,
          note: note?.trim() || null,
        }))
      : null,
  };
}

/**
 * Saves a training for reuse ("gespeichertes Training") with one or more activities and an optional
 * photo; returns its id. A new saved training is never pinned (pins go through `db/pins.ts`).
 */
export async function saveTraining(
  db: UserDb,
  data: { name: string; items: readonly TrainingItem[]; photoId?: string | null },
  /** The id of a new training whose draft already has one ("Neues Training"). */
  id: string = uuidv7(),
): Promise<string> {
  await saveRecord(db, 'exerciseTemplates', {
    id,
    name: data.name.trim().slice(0, 80),
    ...trainingFields(data.items),
    pinned: null,
    photoId: data.photoId ?? null,
  });
  return id;
}

/** The most activities a saved training holds (activity 1 plus `extraItems`, max 19 in the schema). */
export const MAX_TRAINING_ITEMS = 20;

/**
 * The day's trainings as the activities of one saved training ("Als Training speichern" of the training
 * card): every training in diary order, a package taken apart into its activities (as "Als Meal
 * speichern" takes groups apart into ingredients), steps never. Each keeps sport, minutes, intensity and
 * note; kcal are not kept (a saved training computes them with the weight of the day it is logged).
 */
export function trainingItemsFromEntries(entries: readonly ExerciseEntry[]): TrainingItem[] {
  return groupTrainingEntries(entries.filter((e) => !isStepsEntry(e)))
    .flatMap((row) => (row.kind === 'entry' ? [row.entry] : row.entries))
    .map((e) => ({
      typeKey: e.typeKey,
      typeName: e.name,
      minutes: e.minutes,
      intensity: e.intensity,
      note: e.note?.trim() || null,
    }));
}

/**
 * Saves the day's trainings as one new saved training ("Als Training speichern" of the training card);
 * returns its id. The entries stay as they are (not attached), the new training is not pinned; it
 * shares the first photo of any package (`firstTrainingPhoto`, as a meal shares the first group photo).
 */
export async function saveTrainingFromEntries(
  db: UserDb,
  name: string,
  entries: readonly ExerciseEntry[],
): Promise<string> {
  const items = trainingItemsFromEntries(entries);
  if (items.length > MAX_TRAINING_ITEMS) throw new Error('Too many activities for a saved training');
  const packages = groupTrainingEntries(entries.filter((e) => !isStepsEntry(e))).flatMap((row) =>
    row.kind === 'group' ? [{ templateId: row.templateId, photoIds: row.entries[0]!.photoIds }] : [],
  );
  return saveTraining(db, { name, items, photoId: await firstTrainingPhoto(db, packages) });
}

/**
 * The first photo any of these packages shows, in order (`groupPicture`: its own, else its saved
 * training's), or null: the twin of `firstPhotoId` for a training made from the day or from a copy.
 */
export async function firstTrainingPhoto(
  db: UserDb,
  packages: readonly { templateId?: string | null; photoIds?: string[] | null }[],
): Promise<string | null> {
  for (const p of packages) {
    const saved = p.templateId ? await db.exerciseTemplates.get(p.templateId) : undefined;
    const id = groupPicture(p, saved).ids[0];
    if (id) return id;
  }
  return null;
}

/**
 * "Als Training speichern" on the page of a logged single training: saves the training and attaches the
 * entry to it in one transaction. The entry is a package from then on, with what it shows as its own
 * picture; the training takes the first of it. Returns the training's id.
 */
export async function saveEntryAsTraining(
  db: UserDb,
  entryId: string,
  data: { name: string; items: readonly TrainingItem[] },
): Promise<string> {
  return db.transaction('rw', [db.exerciseEntries, db.exerciseTemplates, db.outbox], async () => {
    const entry = await db.exerciseEntries.get(entryId);
    const saved = entry?.templateId ? await db.exerciseTemplates.get(entry.templateId) : undefined;
    const photoIds = groupPicture(entry, saved).ids;
    const templateId = await saveTraining(db, { ...data, photoId: photoIds[0] ?? null });
    await patchRecord(db, 'exerciseEntries', entryId, { templateId, photoIds });
    return templateId;
  });
}

/**
 * Changes a saved training: name, activities and photo, each only when given. The pin is never touched
 * here (`setPinned` in `db/pins.ts`). False when it is gone (deleted meanwhile, also on another device).
 */
export async function updateTraining(
  db: UserDb,
  id: string,
  patch: { name?: string; items?: readonly TrainingItem[]; photoId?: string | null },
): Promise<boolean> {
  const prev = await db.exerciseTemplates.get(id);
  if (!prev || prev.deleted) return false;
  await patchRecord(db, 'exerciseTemplates', id, {
    ...(patch.name !== undefined && { name: patch.name.trim().slice(0, 80) || prev.name }),
    ...(patch.items && trainingFields(patch.items)),
    ...(patch.photoId !== undefined && { photoId: patch.photoId }),
  });
  return true;
}

/** An ingredient of so many portions of its meal, as it is logged. */
export const atFactor = <T extends MealItem>(item: T, factor: number): T =>
  factor === 1 ? item : rescaleItem(item, Math.round(item.quantity * factor * 1000) / 1000);

/**
 * Logs items into a diary meal. With `mealId` (a saved meal) or `groupName` (a group without a
 * saved meal, e.g. an AI analysis logged with "Meal eintragen") all entries share one `groupId`,
 * so the diary shows them as one expandable row; `factor` scales every item (0.5 = half).
 * `photoIds` go on every entry of the group, the first also as `photoId` (the diary row shows it).
 * What is logged is logged: a group of a saved meal always gets a list of its own, without `photoIds`
 * the meal's photo of this moment (`groupPicture`, an empty list when it has none), so a later change
 * or deletion of the meal never reaches it. A plain entry (no group) keeps the note of the quick entry
 * it was copied from. Returns the ids of the new entries, in order.
 */
export async function logItems(
  db: UserDb,
  items: DiaryItem[],
  target: LogTarget,
  opts: {
    factor?: number;
    mealId?: string | null;
    aiAnalysisId?: string | null;
    groupName?: string | null;
    /**
     * Photos of the group in order; the first becomes `photoId` (thumbnail). An empty list stays one (a
     * copied group whose photos were removed stays without, `groupPicture`). Null: the saved meal's photo
     * of this moment with `mealId`, else no list.
     */
    photoIds?: readonly string[] | null;
    /** The id of the group, when the caller needs it before (`logMealDraft`). */
    groupId?: string;
    /** The id of the entry of each item, when it is a fixed one (`planLogId`); else a new one. */
    entryId?: (n: number) => string;
    /** Log time of the first item, when several calls log one after the other. */
    loggedAt?: number;
  } = {},
): Promise<string[]> {
  const factor = opts.factor ?? 1;
  const groupName = opts.groupName?.trim().slice(0, 120) || null;
  const groupId = opts.mealId || groupName ? (opts.groupId ?? uuidv7()) : null;
  const now = opts.loggedAt ?? Date.now();
  const ids: string[] = [];
  // One transaction: the app being killed or one invalid item never leaves half a group behind.
  await db.transaction('rw', [db.foodEntries, db.diaryMeals, db.meals, db.outbox], async () => {
    const meal = opts.mealId ? await db.meals.get(opts.mealId) : undefined;
    const photoIds = groupId ? loggedPhotoIds(opts.photoIds ?? null, meal) : null;
    const placed = await applyLogTarget(db, target);
    for (const [i, item] of items.entries()) {
      const id = opts.entryId?.(i) ?? uuidv7();
      ids.push(id);
      const scaled = atFactor(item, factor);
      const { foodId, source, name, brand, grams, portionLabel, portionGrams, quantity, per100, nutrients } =
        scaled;
      await saveRecord(db, 'foodEntries', {
        // Only the item fields: `items` may also be diary entries (copying a meal from another day).
        foodId,
        source,
        name,
        brand,
        grams,
        portionLabel,
        portionGrams,
        quantity,
        per100,
        nutrients,
        id,
        date: target.date,
        ...placed,
        loggedAt: now + i,
        mealId: opts.mealId ?? null,
        aiAnalysisId: opts.aiAnalysisId ?? null,
        groupId,
        groupName,
        photoId: photoIds?.[0] ?? null,
        photoIds,
        note: groupId ? null : (item.note ?? null),
      });
    }
  });
  return ids;
}

/**
 * The photo list a meal group or training package is logged with: the given one; with neither a list nor a
 * saved meal or training on this device none; else the photo it would show (`groupPicture`: the saved
 * thing's photo of this moment, an empty list without one), its own from now on. The suggestion tiles show
 * the first of it (`MealSuggestion.photoId`, `TrainingSuggestion.photoId`).
 */
export function loggedPhotoIds(
  photoIds: readonly string[] | null,
  saved: { photoId?: string | null } | undefined,
): string[] | null {
  if (photoIds) return [...photoIds];
  return saved ? groupPicture(null, saved).ids : null;
}

/**
 * Appends an ingredient to a saved meal from the food search ("Zutat hinzufügen" in the meal editor).
 * It goes into the editor's draft, not into the record: the editor saves explicitly.
 */
export async function addItemToMeal(db: UserDb, mealId: string, item: MealItem): Promise<boolean> {
  return addItemToMealDraft(db, mealId, item);
}

/**
 * Confirmed ingredients of an AI analysis as logged items (source "ai"): grams as 1 g / 1 ml
 * portions, or the count of the portion chosen in the review ("1,5 × EL"). A food with estimated
 * values is no database food: its item has no food id and keeps the values as a snapshot.
 */
export function aiMealItems(items: AiItem[]): MealItem[] {
  return items.map(({ food, grams, portion }) => {
    const p =
      portion && portion.grams > 0 ? portion : { label: food.unit === 'ml' ? '1 ml' : '1 g', grams: 1 };
    // The quantity is what gets stored and edited later (editor: quantity × portion); the grams
    // follow it, so the entry never shows one amount and computes with another.
    const quantity = Math.round((grams / p.grams) * 100) / 100;
    const exact = p.grams === 1 ? grams : Math.round(quantity * p.grams * 100) / 100;
    return {
      foodId: food.estimated ? null : food.id,
      source: 'ai',
      name: food.name,
      brand: food.brand,
      grams: exact,
      portionLabel: p.label,
      portionGrams: p.grams,
      quantity,
      per100: food.nutrients,
      nutrients: scaleNutrients(food.nutrients, exact),
    };
  });
}

/**
 * Saves the confirmed items of an AI photo analysis as a reusable meal with the analysed photo,
 * without logging anything ("Als Meal speichern" in the review). Returns the id of the new meal.
 */
export async function createAiMeal(
  db: UserDb,
  name: string,
  items: AiItem[],
  /** The analysed photo; becomes the meal photo. */
  photo: Blob | null = null,
): Promise<string> {
  const mealId = uuidv7();
  const photoId = photo ? await storePhoto(db, photo) : null;
  await saveRecord(db, 'meals', {
    id: mealId,
    name: name.trim().slice(0, 120),
    items: aiMealItems(items),
    photoId,
    cookedGrams: null,
  });
  return mealId;
}

/**
 * "Meal eintragen" of an AI analysis that was saved as a meal: the meal first takes over the current
 * ingredients and name (it always matches what gets logged), then the items are logged as a group
 * attached to it. A meal deleted meanwhile (another device, the trash) is never revived from the
 * review (a deletion is never undone from a draft): the items are logged as a named group without a
 * meal, as the review does when it sees the deletion first (`logAiItemsRows`). The entries keep the analysed photos (stored
 * and uploaded); without any, the meal's photo of this moment. Returns the ids of the logged entries.
 *
 * Takes the photos as bytes (`readPhotoBytes` before), so it awaits only IndexedDB and runs inside
 * the caller's transaction (`logReview`) or its own.
 */
export async function logAiMeal(
  db: UserDb,
  mealId: string,
  name: string,
  items: AiItem[],
  target: LogTarget,
  analysis: Pick<AiAnalysisResult, 'analysisId'>,
  /** The analysed photos (already compressed by the AI queue), in order. */
  photos: readonly PhotoBytes[] = [],
): Promise<string[]> {
  const mealItems = aiMealItems(items);
  return db.transaction('rw', [db.meals, db.foodEntries, db.diaryMeals, db.outbox, db.photos], async () => {
    const existing = await db.meals.get(mealId);
    if (existing?.deleted) return logAiItemsRows(db, name, items, target, analysis, photos);
    if (existing)
      await patchRecord(db, 'meals', mealId, { name: name.trim().slice(0, 120), items: mealItems });
    else
      await saveRecord(db, 'meals', {
        id: mealId,
        name: name.trim().slice(0, 120),
        items: mealItems,
        photoId: null,
        cookedGrams: null,
      });
    const photoIds = await storePhotoRows(db, photos);
    return logItems(db, mealItems, target, {
      mealId,
      aiAnalysisId: analysis.analysisId,
      // Without analysed photos the meal's photo of this moment (`logItems`).
      photoIds: photoIds.length ? photoIds : null,
    });
  });
}

/**
 * "Meal eintragen" of an AI analysis that was not saved: logs the confirmed items as one named group in the diary,
 * without a saved meal. The analysed photos are stored (and uploaded) and kept on every entry; the
 * diary row shows the first. Returns the ids of the logged entries.
 */
export async function logAiItems(
  db: UserDb,
  name: string,
  items: AiItem[],
  target: LogTarget,
  analysis: Pick<AiAnalysisResult, 'analysisId'>,
  /** The analysed photos (already compressed by the AI queue), in order; none keeps the row without photo. */
  photos: readonly Blob[] = [],
): Promise<string[]> {
  // Bytes first (not an IndexedDB promise), then photos and entries in one transaction: the app
  // being killed in between can neither leave orphaned photos nor a group without its photos.
  return logAiItemsRows(db, name, items, target, analysis, await readPhotoBytes(photos));
}

/**
 * The transactional core of `logAiItems`: photos already read as bytes, so it awaits only IndexedDB
 * and runs inside the caller's transaction (`logReview`) or its own.
 */
export async function logAiItemsRows(
  db: UserDb,
  name: string,
  items: AiItem[],
  target: LogTarget,
  analysis: Pick<AiAnalysisResult, 'analysisId'>,
  photos: readonly PhotoBytes[] = [],
): Promise<string[]> {
  return db.transaction('rw', [db.foodEntries, db.diaryMeals, db.meals, db.outbox, db.photos], async () => {
    const photoIds = await storePhotoRows(db, photos);
    return logItems(db, aiMealItems(items), target, {
      groupName: name.trim() || 'Meal vom Foto',
      aiAnalysisId: analysis.analysisId,
      photoIds: photoIds.length ? photoIds : null,
    });
  });
}

/** The images as bytes, read outside any IndexedDB transaction. */
export async function readPhotoBytes(photos: readonly Blob[]): Promise<PhotoBytes[]> {
  return Promise.all(photos.map(async (p) => ({ bytes: await p.arrayBuffer(), type: p.type })));
}

export interface PhotoBytes {
  bytes: ArrayBuffer;
  type: string;
}

/** Stores photos on the device (uploaded with the next sync) and returns their ids in order. */
export async function storePhotoRows(db: UserDb, photos: readonly PhotoBytes[]): Promise<string[]> {
  const ids: string[] = [];
  for (const p of photos) ids.push(await storePhotoBytes(db, p.bytes, p.type));
  return ids;
}

/**
 * One diary entry as something to log again on its own (clipboard, "Wie gestern", suggestions): the
 * item fields plus the note of a quick entry. Ingredients of a meal or a group never carry a note
 * (`entriesToMealItems`).
 */
export function entryToItem(entry: DiaryItem): DiaryItem {
  const [item] = entriesToMealItems([entry]);
  return entry.note ? { ...item!, note: entry.note } : item!;
}

/** Diary entries (or items) as ingredients of a saved meal (only the item fields). */
export function entriesToMealItems(entries: readonly MealItem[]): MealItem[] {
  return entries.map(
    ({ foodId, source, name, brand, grams, portionLabel, portionGrams, quantity, per100, nutrients }) => ({
      foodId,
      source,
      name,
      brand,
      grams,
      portionLabel,
      portionGrams,
      quantity,
      per100,
      nutrients,
    }),
  );
}

/**
 * One row of a diary meal as something that can be logged again: a plain entry, or a group (entries
 * logged together) with its saved meal, own name, analysis and photos. A snapshot, no references to
 * the source entries ("Wie gestern", the clipboard, suggestions).
 */
export interface DiaryPart {
  kind: 'entry' | 'group';
  /** `entry`: one item, with the note of a quick entry. */
  items: DiaryItem[];
  mealId: string | null;
  groupName: string | null;
  aiAnalysisId: string | null;
  /** A group's own photo list as stored (`ownPhotoIds`: an empty list stays empty, null had none). */
  photoIds: string[] | null;
}

/** The rows of a diary meal as parts, in diary order (`entries` sorted by `loggedAt`). */
export function diaryParts(entries: readonly FoodEntry[]): DiaryPart[] {
  return groupDiaryEntries([...entries]).map((row) => {
    if (row.kind === 'entry')
      return {
        kind: 'entry',
        items: [entryToItem(row.entry)],
        mealId: null,
        groupName: null,
        aiAnalysisId: null,
        photoIds: null,
      };
    const first = row.entries[0]!;
    return {
      kind: 'group',
      items: entriesToMealItems(row.entries),
      mealId: row.mealId,
      groupName: row.groupName,
      aiAnalysisId: first.aiAnalysisId,
      photoIds: ownPhotoIds(first),
    };
  });
}

/**
 * Logs parts into a diary meal in one transaction: a group as a new group (new ids, new `groupId`)
 * with the same saved meal, name, analysis and photos, an entry as a plain entry. A group with neither
 * saved meal nor name is called "Meal" (it needs one to stay a group). Returns the new entry ids.
 */
export async function logParts(
  db: UserDb,
  parts: readonly DiaryPart[],
  target: LogTarget,
): Promise<string[]> {
  const ids: string[] = [];
  // One running log time: parts logged within the same millisecond keep their order.
  const start = Date.now();
  await db.transaction('rw', [db.foodEntries, db.diaryMeals, db.meals, db.outbox], async () => {
    for (const p of parts) {
      const loggedAt = start + ids.length;
      if (p.kind === 'entry') ids.push(...(await logItems(db, p.items, target, { loggedAt })));
      else
        ids.push(
          ...(await logItems(db, p.items, target, {
            mealId: p.mealId,
            groupName: p.groupName ?? (p.mealId ? null : 'Meal'),
            aiAnalysisId: p.aiAnalysisId,
            photoIds: p.photoIds,
            loggedAt,
          })),
        );
    }
  });
  return ids;
}

/** All ingredients of the parts, groups taken apart (saving a meal, kcal). */
export function partsItems(parts: readonly DiaryPart[]): MealItem[] {
  return entriesToMealItems(parts.flatMap((p) => p.items));
}

/** The first photo of any group (the analysed or the meal photo it was logged with), or null. */
export function firstPhotoId(entries: readonly FoodEntry[]): string | null {
  for (const e of entries) {
    const id = photoIdsOf(e)[0];
    if (id) return id;
  }
  return null;
}

/** Saves the entries of a diary meal as a reusable meal ("Als Meal speichern"); returns its id. */
export async function saveMealFromEntries(
  db: UserDb,
  name: string,
  entries: readonly FoodEntry[],
): Promise<string> {
  // All ingredients one by one (groups taken apart); the photo of the first group that has one.
  return saveMealFromItems(db, name, entriesToMealItems(entries), firstPhotoId(entries));
}

/**
 * Saves items as a reusable meal with an optional photo (an existing photo id, shared, not copied);
 * returns its id. Used by "Als Meal speichern" of the diary meal page and of the clipboard.
 */
export async function saveMealFromItems(
  db: UserDb,
  name: string,
  items: readonly MealItem[],
  photoId: string | null,
): Promise<string> {
  const id = uuidv7();
  await saveRecord(db, 'meals', {
    id,
    name: name.trim().slice(0, 120),
    items: entriesToMealItems(items),
    photoId,
    cookedGrams: null,
  });
  return id;
}

/**
 * "Als Lebensmittel speichern" in the meal editor: the meal per 100 g (cooked weight when known) as an
 * own food, so leftovers and meal prep are logged like anything packaged. Returns the new food's id, or
 * null when the meal has no weight.
 */
export async function saveMealAsFood(
  db: UserDb,
  meal: Pick<Meal, 'name' | 'items'> & Partial<Pick<Meal, 'cookedGrams'>>,
  name: string,
): Promise<string | null> {
  const food = foodFromMeal(meal, uuidv7(), name);
  if (!food) return null;
  await saveRecord(db, 'customFoods', food);
  return food.id;
}
