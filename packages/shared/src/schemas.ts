/**
 * Zod schemas shared by client and server. They describe the *wire* shape of every synced
 * entity (camelCase, no `userId`, no server cursor) and the API payloads.
 *
 * Sync rules (see docs/sync.md): every synced record has
 * - `id`: generated on the device (UUID v7) or deterministic for one-per-day records
 *   (`w:2026-10-07` for weights, `n:…` for notes, `g:…` for goals, `s:…` for steps, `profile` for settings)
 * - `updatedAt`: epoch ms of the last local change (last write wins)
 * - `deleted`: soft delete (tombstone), so deletions sync too.
 */
import { z } from 'zod';
import { isISODate } from './dates.js';
import { tidyLook } from './look.js';
import { GOAL_KINDS, MACRO_PRESET_IDS } from './tdee.js';
import { MICRO_NUTRIENTS } from './nutrients.js';
import type { ShoppingSortGroup } from './shopping.js';

export const idSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9:_.-]+$/, 'invalid id');

export const isoDateSchema = z.string().refine(isISODate, 'expected YYYY-MM-DD');

export const nutrientMapSchema = z
  .record(z.string().min(1).max(16), z.number().finite())
  .refine((m) => Object.keys(m).length <= 200, 'too many nutrients');

export const portionSchema = z.object({
  label: z.string().trim().min(1).max(80),
  grams: z.number().positive().max(100_000),
});
export type Portion = z.infer<typeof portionSchema>;

const base = {
  id: idSchema,
  updatedAt: z.number().int().nonnegative(),
  deleted: z.boolean(),
};

export const sexSchema = z.enum(['male', 'female']);
export const activityLevelSchema = z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']);
export const foodSourceSchema = z.enum(['bls', 'off', 'custom']);
export type FoodSource = z.infer<typeof foodSourceSchema>;
export const entrySourceSchema = z.enum(['bls', 'off', 'custom', 'quick', 'ai']);
export type EntrySource = z.infer<typeof entrySourceSchema>;
export const intensitySchema = z.enum(['light', 'moderate', 'vigorous']);

export const MEAL_COUNT = 4;
export const DEFAULT_MEAL_NAMES = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'] as const;
export const SETTINGS_ID = 'profile';
/** Own meal names kept for the name picker (settings `customMealNames`). */
export const MAX_CUSTOM_MEAL_NAMES = 30;
const mealNameSchema = z.string().trim().min(1).max(40);

/** Raster of the weight tape in kg (settings `weightStepKg`); null in the record means the default. */
export const WEIGHT_STEPS = [0.01, 0.05, 0.1] as const;
export const DEFAULT_WEIGHT_STEP = 0.05;
/** Kilograms visible on each side of the tape's pointer (settings `weightRangeKg`). */
export const WEIGHT_RANGES = [0.5, 1, 2, 5] as const;
export const DEFAULT_WEIGHT_RANGE = 0.5;

/** The poses offered before the person changed the list (`settings.poses` null). */
export const DEFAULT_POSES = ['Vorne', 'Seite', 'Hinten', 'Doppelbizeps', 'Rücken', 'Beine', 'Frei'] as const;
export const MAX_POSES = 30;
/** A pose is its name; there are no keys and no "standard" poses apart from the default list. */
export const poseNameSchema = z.string().trim().min(1).max(30);

// ---------------------------------------------------------------- synced entities

export const WATER_PHASE_KINDS = ['creatine_load', 'creatine_stop'] as const;
export const MAX_WATER_PHASES = 20;
export const MAX_PHASE_OFFSET_KG = 5;
/**
 * A span in which water moves the scale (creatine loading or stopping): its days and a buffer
 * are left out of the trends and hold back a new target; the weight model lets its level jump there.
 */
export const waterPhaseSchema = z.object({
  kind: z.enum(WATER_PHASE_KINDS),
  /** First day of the phase (loading: first day with the loading dose; stop: first day without creatine). */
  start: isoDateSchema,
  /** Days the water moves. */
  days: z.number().int().min(1).max(60),
  /** Days after that which are left out as well. */
  bufferDays: z.number().int().min(0).max(30),
  /** Water in kg set by hand (signed: loading up, stopping down); null = estimated from the weigh-ins. */
  offsetKg: z.number().min(-MAX_PHASE_OFFSET_KG).max(MAX_PHASE_OFFSET_KG).nullable().default(null),
});
export type WaterPhase = z.infer<typeof waterPhaseSchema>;

export const settingsSchema = z.object({
  ...base,
  sex: sexSchema.nullable(),
  birthDate: isoDateSchema.nullable(),
  heightCm: z.number().min(50).max(272).nullable(),
  activityLevel: activityLevelSchema,
  targetWeightKg: z.number().min(20).max(400).nullable(),
  weeklyRateKg: z.number().min(-1.5).max(1),
  /** One of the four goals (`GOALS`); null: set up before goals existed, or never set up. */
  goalKind: z.enum(GOAL_KINDS).nullable().default(null),
  /** The day another kind of goal was chosen (`goalSinceOf`): the way to the target weight starts there. Null: with the first goal. */
  goalSince: isoDateSchema.nullable().default(null),
  mealNames: z.array(mealNameSchema).length(MEAL_COUNT),
  addExerciseCalories: z.boolean(),
  onboardedAt: z.number().int().nullable(),
  /** Chosen macro template (goal editor). Defaults to null for records from older app versions. */
  macroPlan: z
    .object({
      preset: z.enum(MACRO_PRESET_IDS),
      proteinPerKg: z.number().min(0.5).max(3.5),
      fatPct: z.number().min(10).max(70).nullable(),
      carbsPct: z.number().min(0).max(80).nullable(),
    })
    .nullable()
    .default(null),
  /** Weight tape: raster and visible range (null = default). Older records have neither. */
  weightStepKg: z
    .union([z.literal(0.01), z.literal(0.05), z.literal(0.1)])
    .nullable()
    .default(null),
  weightRangeKg: z
    .union([z.literal(0.5), z.literal(1), z.literal(2), z.literal(5)])
    .nullable()
    .default(null),
  /** Steps from Apple Health: logged from this many steps a day (null = `DEFAULT_STEPS_MINIMUM`). */
  stepsMinimum: z.number().int().min(0).max(100_000).nullable().default(null),
  /** Whether steps raise the day's budget, apart from trainings (null = yes). */
  addStepsCalories: z.boolean().nullable().default(null),
  /** Names the person typed for a meal, offered again in the name picker (null = none yet). */
  customMealNames: z.array(mealNameSchema).max(MAX_CUSTOM_MEAL_NAMES).nullable().default(null),
  /** The four names before the first rename: what meals without a record are called (null = `mealNames`). */
  legacyMealNames: z.array(mealNameSchema).length(MEAL_COUNT).nullable().default(null),
  /**
   * The hour the app's day begins at (null = `DEFAULT_DAY_START_HOUR`): before it the clock still
   * counts for the day before. The app offers `DAY_START_HOURS`.
   */
  dayStartHour: z.number().int().min(0).max(23).nullable().default(null),
  /** Creatine phases, sorted by `start` (null = none). Their spans must not overlap (the form checks). */
  waterPhases: z.array(waterPhaseSchema).max(MAX_WATER_PHASES).nullable().default(null),
  /**
   * The poses offered for progress photos, in their order (null = `DEFAULT_POSES`). The first change
   * writes the whole list; an empty list stays empty. Photos keep their pose when it leaves the list.
   */
  poses: z.array(poseNameSchema).max(MAX_POSES).nullable().default(null),
  /**
   * The range the glucose page shows and counts, mmol/l (null = its default, 3.9 and 10.0). Shown only: no dose and no
   * advice ever reads it. That the lower one lies below the other is checked by the form, so the settings of another
   * device are never refused.
   */
  glucoseLowMmol: z.number().min(3).max(7).nullable().default(null),
  glucoseHighMmol: z.number().min(5).max(15).nullable().default(null),
  /**
   * How the app looks on every device (null = nothing chosen yet), see `look.ts`. Never a reason to refuse the
   * settings: what cannot be kept of it is left out.
   */
  look: z.unknown().transform(tidyLook).default(null),
});
export type Settings = z.infer<typeof settingsSchema>;

export const dayTargetSchema = z.object({
  kcal: z.number().min(0).max(20_000),
  proteinG: z.number().min(0).max(2000),
  fatG: z.number().min(0).max(2000),
  carbsG: z.number().min(0).max(4000),
});
export type DayTarget = z.infer<typeof dayTargetSchema>;

export const microTargetsSchema = z.partialRecord(
  z.enum(MICRO_NUTRIENTS),
  z.number().min(0).max(1000).nullable(),
);

export const goalSchema = z.object({
  ...base,
  validFrom: isoDateSchema,
  /** Index 0 = Monday … 6 = Sunday. */
  days: z.array(dayTargetSchema).length(7),
  micros: microTargetsSchema,
});
export type Goal = z.infer<typeof goalSchema>;

export const customFoodSchema = z.object({
  ...base,
  name: z.string().trim().min(1).max(200),
  brand: z.string().trim().max(200).nullable(),
  barcode: z
    .string()
    .regex(/^\d{6,14}$/)
    .nullable(),
  unit: z.enum(['g', 'ml']),
  /** Per 100 g / 100 ml. */
  nutrients: nutrientMapSchema,
  portions: z.array(portionSchema).max(30),
});
export type CustomFood = z.infer<typeof customFoodSchema>;

/** User-defined portion sizes for any food (BLS has none, OFF often only one). */
export const foodPortionSchema = z.object({
  ...base,
  foodId: idSchema,
  label: z.string().trim().min(1).max(80),
  grams: z.number().positive().max(100_000),
});
export type FoodPortion = z.infer<typeof foodPortionSchema>;

/**
 * Longest hint or description of a meal analysis (characters); the server cuts off the rest. Also
 * the longest text of a quick entry (`foodEntries.note`): both come from the same field.
 */
export const MAX_HINT_LENGTH = 1000;

/** One logged item, shared by diary entries and saved meals. Nutrients are copied at log time. */
export const loggedItemShape = {
  foodId: idSchema.nullable(),
  source: entrySourceSchema,
  name: z.string().trim().min(1).max(200),
  brand: z.string().trim().max(200).nullable(),
  /** Total grams eaten; null for quick add. */
  grams: z.number().min(0).max(100_000).nullable(),
  portionLabel: z.string().max(80).nullable(),
  portionGrams: z.number().positive().max(100_000).nullable(),
  quantity: z.number().min(0).max(10_000),
  /** Per-100 g values of the food (null for quick add); allows re-scaling when edited. */
  per100: nutrientMapSchema.nullable(),
  /** Absolute nutrients of this item. */
  nutrients: nutrientMapSchema,
};

export const mealItemSchema = z.object(loggedItemShape);
export type MealItem = z.infer<typeof mealItemSchema>;

export const mealSchema = z.object({
  ...base,
  name: z.string().trim().min(1).max(120),
  items: z.array(mealItemSchema).min(1).max(100),
  /** Photo stored via `/api/photos` (immutable; a new photo gets a new id). Null for older records. */
  photoId: idSchema.nullable().default(null),
  /**
   * Recipe mode: weight of the whole meal after cooking (water lost or taken up). With it the meal
   * can be logged by grams eaten, and "Als Lebensmittel speichern" computes per 100 g cooked.
   * Null (default, older records): the ingredients' weights add up as they are.
   */
  cookedGrams: z.number().positive().max(100_000).nullable().default(null),
  /** Removed from the trash for good on some device (epoch ms); the tombstone stays for the sync. Null = shown in the trash. */
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
export type Meal = z.infer<typeof mealSchema>;

export const foodEntrySchema = z.object({
  ...base,
  ...loggedItemShape,
  date: isoDateSchema,
  meal: z
    .number()
    .int()
    .min(0)
    .max(MEAL_COUNT - 1),
  /** Position inside the meal (log time); keeps order stable across devices. */
  loggedAt: z.number().int().nonnegative(),
  /** Set when logged from a saved meal. */
  mealId: idSchema.nullable(),
  /** Set when logged from an AI photo analysis (for later accuracy evaluation). */
  aiAnalysisId: idSchema.nullable(),
  /**
   * Shared by all entries logged in one action from a saved meal; the diary shows them as one row.
   * Logging the same meal twice gives two groups. Defaults to null for records from older app versions.
   */
  groupId: idSchema.nullable().default(null),
  /**
   * Name of a group logged without a saved meal (AI analysis "Nur eintragen"); the diary row shows it.
   * Null for groups from a saved meal (their name comes from the meal) and for records from older app versions.
   */
  groupName: z.string().trim().max(120).nullable().default(null),
  /**
   * Photo of the group (`photos` id), the same on every entry of the group: the analysed photo of an AI
   * analysis or the meal photo at logging time. Diary rows prefer it to the saved meal's current photo.
   * Defaults to null for records from older app versions.
   */
  photoId: idSchema.nullable().default(null),
  /**
   * All photos of the group (`photos` ids) in the order they were analysed, the same on every entry of
   * the group; `photoId` is always the first of them (thumbnail, and what older app versions read).
   * Defaults to null for records from older app versions (then `photoId` alone, see `photoIdsOf`).
   */
  photoIds: z.array(idSchema).max(10).nullable().default(null),
  /**
   * What the person wrote about a quick entry ("Was hast du gegessen?"), in full; `name` is its
   * shortened first line (`quickEntryTitle`). Null for every other entry and for records from older
   * app versions.
   */
  note: z.string().trim().max(MAX_HINT_LENGTH).nullable().default(null),
  /**
   * The meal of the day this entry belongs to (`diaryMeals` id). Null for entries of a meal without a
   * record and for records from older app versions: those belong to their `meal` index.
   */
  diaryMealId: idSchema.nullable().default(null),
});
export type FoodEntry = z.infer<typeof foodEntrySchema>;

/** Classes of the bolus rules; `bolusAdvice` (`bolus.ts`) holds the order they are checked in. */
export const BOLUS_KINDS = ['pizza', 'fatty', 'fast', 'slow', 'normal', 'protein'] as const;

/**
 * The glucose row the person marked the meal's start with: low, near the lower end or falling, above that, and
 * high (only from rules version 6). The limits in mmol/l belong to the rules version (`BolusRules.glucose`).
 */
export const BOLUS_GLUCOSE = ['low', 'falling', 'steady', 'high'] as const;

/** A confirmed bolus advice of a diary meal (`diaryMeals.bolus`); see `bolus.ts`. */
export const diaryMealBolusSchema = z.object({
  /** Version of the rules (`BOLUS_RULES`). */
  rules: z.number().int().positive(),
  kind: z.enum(BOLUS_KINDS),
  drink: z.boolean(),
  /** Sums of the meal when confirmed, whole grams. */
  carbsG: z.number().nonnegative(),
  fatG: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  leadMin: z.number().int().min(0).max(15),
  nowPct: z.number().int().min(1).max(100),
  /** 0 = nothing extended. */
  extendedMin: z.number().int().min(0).max(480),
  /** The moment the meal's start was marked (the meal's `eatenAt` when it was set). */
  confirmedAt: z.number().int().nonnegative(),
  /** The glucose row tapped; null for a bolus of the first version of the panel (one check for all rows). */
  glucose: z.enum(BOLUS_GLUCOSE).nullable().default(null),
});
export type DiaryMealBolus = z.infer<typeof diaryMealBolusSchema>;

/** One meal of a day. Exists once it has something of its own to remember (name, time, moved entries). */
export const diaryMealSchema = z.object({
  ...base,
  date: isoDateSchema,
  name: mealNameSchema,
  /** Epoch ms. Set once from the first entry, afterwards only by the person. */
  eatenAt: z.number().int().nonnegative(),
  /** The index 0..3 its entries carry in `foodEntries.meal`. Never changes. */
  slot: z
    .number()
    .int()
    .min(0)
    .max(MEAL_COUNT - 1),
  /** The person set the time: a day from before meals had times sorts by time from then on. */
  timeEdited: z.boolean().default(false),
  /**
   * The bolus advice the person confirmed by marking the meal's start with a glucose row (`bolus.ts`), frozen: it keeps its values
   * when the rules or the entries change. Null (default, older records): no bolus confirmed.
   */
  bolus: diaryMealBolusSchema.nullable().default(null),
});
export type DiaryMeal = z.infer<typeof diaryMealSchema>;

export const exerciseTypeSchema = z.object({
  ...base,
  name: z.string().trim().min(1).max(80),
  met: z.number().min(1).max(25),
});
export type CustomExerciseType = z.infer<typeof exerciseTypeSchema>;

export const exerciseEntrySchema = z.object({
  ...base,
  date: isoDateSchema,
  /** Built-in key (`running`) or id of a custom exercise type. */
  typeKey: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  minutes: z.number().min(1).max(1440),
  intensity: intensitySchema,
  met: z.number().min(1).max(25),
  weightKg: z.number().min(20).max(400),
  /** Net kcal credited to the day ((MET − 1) × kg × h). */
  kcal: z.number().min(0).max(20_000),
  loggedAt: z.number().int().nonnegative(),
  /** Free text, e.g. exercises and sets. Defaults to null for records from older app versions. */
  note: z.string().trim().max(2000).nullable().default(null),
  /**
   * The saved training (`exerciseTemplates` id) the entry was logged from: the diary shows its
   * name (also after it was renamed, like the name of a saved meal) with the sport below it. Null
   * for a training logged by its sport and for records from older app versions.
   */
  templateId: idSchema.nullable().default(null),
  /**
   * Entries logged together from one saved training share it (new on every logging, like
   * `foodEntries.groupId`): the diary shows them as one row with the training's name. Null for a
   * single training and for records from older app versions.
   */
  groupId: idSchema.nullable().default(null),
  /**
   * Own name of a logged package (the entries of one `groupId`), the twin of `foodEntries.groupName`:
   * renamed by a tap on the package page's title, the same on every entry of the package. Null = the
   * diary shows the saved training's current name, else the sports; null for single trainings and for
   * records from older app versions.
   */
  groupName: z.string().trim().max(80).nullable().default(null),
  /**
   * The photo of a logged package (`packageIdOf`), the twin of `foodEntries.photoIds`: the saved training's
   * photo of the moment of logging, the same list on every entry of the package. An empty list is its own "no
   * picture". Null: never had a list (a free sport, the steps, a record from older app versions; read it with
   * `ownPhotoIds`). There is no `photoId` beside it.
   */
  photoIds: z.array(idSchema).max(10).nullable().default(null),
  /**
   * Steps of the day from Apple Health (`typeKey: 'steps'`, id `s:<date>`, written by the server's
   * import): the count and the walking distance in meters. Null for every other training and for
   * records from older app versions.
   */
  steps: z.number().int().min(0).max(200_000).nullable().default(null),
  distanceM: z.number().min(0).max(300_000).nullable().default(null),
  /**
   * Only on the entry of a training session (`te:…`): what the session said when the entry was written, so a change or a
   * deletion made in the diary can be told from it (`trainingEntry.ts`, which alone writes it). `details`, `at`: the rest of
   * what a person can change there and when that was. `version`: the `updatedAt` this was written with; a later one is a write
   * of an older app version, which carries the field along unchanged.
   */
  fromPlan: z
    .object({
      minutes: z.number().int().min(0).max(1440),
      date: isoDateSchema,
      deleted: z.boolean(),
      details: z.string().max(16),
      at: z.number().int().nonnegative(),
      version: z.number().int().nonnegative(),
    })
    .nullish(),
  /** Removed from the trash for good on some device (epoch ms); the tombstone stays for the sync. Null = shown in the trash. */
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
export type ExerciseEntry = z.infer<typeof exerciseEntrySchema>;

/** One activity of a saved training: sport, duration, intensity and note. */
export const trainingItemSchema = z.object({
  typeKey: z.string().min(1).max(64),
  typeName: z.string().trim().min(1).max(80),
  minutes: z.number().min(1).max(1440),
  intensity: intensitySchema,
  note: z.string().trim().max(2000).nullable(),
});
export type TrainingItem = z.infer<typeof trainingItemSchema>;

/**
 * A saved training ("gespeichertes Training"): a name and one or more activities; kcal are computed
 * when it is logged, with the weight of that day. The flat fields are activity 1 (what older app
 * versions read and edit), `extraItems` hold activities 2..n. Read them with `trainingItemsOf`.
 */
export const exerciseTemplateSchema = z.object({
  ...base,
  name: z.string().trim().min(1).max(80),
  typeKey: z.string().min(1).max(64),
  typeName: z.string().trim().min(1).max(80),
  minutes: z.number().min(1).max(1440),
  intensity: intensitySchema,
  note: z.string().trim().max(2000).nullable(),
  /** Activities after the first. Null (or empty) for a training of one activity and older records. */
  extraItems: z.array(trainingItemSchema).max(19).nullable().default(null),
  /**
   * Pinned trainings come first in the diary chips and the search. Null = not pinned. The one truth for
   * a saved training's pin (never a record in `pins`): older app versions read and write it.
   */
  pinned: z.boolean().nullable().default(null),
  /** Photo stored via `/api/photos`, like `meals.photoId`. Null = none (and older records). */
  photoId: idSchema.nullable().default(null),
  /** Removed from the trash for good on some device (epoch ms); the tombstone stays for the sync. Null = shown in the trash. */
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
export type ExerciseTemplate = z.infer<typeof exerciseTemplateSchema>;

/** A weight a day had before (`weightHistory.ts`). */
export const weightHistoryEntrySchema = z.object({
  kg: z.number().min(20).max(400),
  /** Epoch ms of the change that replaced it. */
  replacedAt: z.number().int().nonnegative(),
  /** Taken back ("Rückgängig") or removed for good: kept for the sync, never shown. */
  hidden: z.boolean().optional(),
});
export type WeightHistoryEntry = z.infer<typeof weightHistoryEntrySchema>;

export const weightEntrySchema = z.object({
  ...base,
  date: isoDateSchema,
  kg: z.number().min(20).max(400),
  /**
   * Earlier values of the day, oldest first, each value once. Null or missing (records of older app versions) = none.
   * Written only through `weightHistory.ts`, which keeps far fewer than a record may hold.
   */
  history: z.array(weightHistoryEntrySchema).max(200).nullish(),
  /** Removed from the trash for good on some device (epoch ms); the tombstone stays for the sync. Null = shown in the trash. */
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
export type WeightEntry = z.infer<typeof weightEntrySchema>;

export const dayNoteSchema = z.object({
  ...base,
  date: isoDateSchema,
  note: z.string().max(5000),
  completedAt: z.number().int().nullable(),
});
export type DayNote = z.infer<typeof dayNoteSchema>;

/**
 * A progress photo: one record per photo, its big image and thumbnail are immutable media on the
 * server (`/api/progress-media/<id>`), like `photoId` of meals.
 */
export const progressPhotoSchema = z.object({
  ...base,
  /** Local wall time of the shot, `yyyy-MM-ddTHH:mm`, no zone (what the camera showed). */
  takenAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'expected yyyy-MM-ddTHH:mm'),
  /** The app day it counts for (created: `today(takenAt, dayStartHour)`; the time dialog sets it directly). */
  date: isoDateSchema,
  /** Where `takenAt` came from: the photo's EXIF date, the file's date, or set by hand. */
  takenAtSource: z.enum(['exif', 'file', 'manual']),
  pose: poseNameSchema.nullable().default(null),
  mediaId: idSchema,
  thumbId: idSchema,
  width: z.number().int().positive().max(10_000),
  height: z.number().int().positive().max(10_000),
  /** Size of the big image in bytes. */
  bytes: z.number().int().positive(),
  /** Removed from the trash for good on some device (epoch ms); the tombstone stays for the sync. Null = shown in the trash. */
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
export type ProgressPhoto = z.infer<typeof progressPhotoSchema>;

/** What a record of `pins` can name; a saved training's pin is `exerciseTemplates.pinned` instead. */
export const PIN_KINDS = ['food', 'meal', 'sport'] as const;
export type PinKind = (typeof PIN_KINDS)[number];

/**
 * One pinned thing (food search, training search): one record per pin with the fixed id `pinId(kind, ref)`,
 * so each pin converges on its own. Unpinning deletes it (tombstone), pinning again revives the same id.
 */
export const pinSchema = z.object({
  ...base,
  /** food: a food id (`bls:…`, `off:…`, own food uuid); meal: a saved meal id; sport: a sport's `typeKey`. */
  kind: z.enum(PIN_KINDS),
  ref: idSchema,
  /** What the row is called, shown while the thing is not on this device yet (a catalog product). */
  name: z.string().trim().min(1).max(200),
});
export type Pin = z.infer<typeof pinSchema>;

/** The fixed id of a pin. Throws for a ref that would make the id longer than `idSchema` allows. */
export function pinId(kind: PinKind, ref: string): string {
  const id = `p:${kind}:${ref}`;
  if (!idSchema.safeParse(id).success) throw new Error(`pin id too long or invalid: ${id}`);
  return id;
}

// Shopping lists. The logic over these records is in `shopping.ts`.

/** Longest name of a planned entry: a note, or a food (`mealItemSchema`). */
export const MAX_PLAN_NAME = 200;
/** Most ingredients a planned entry brings along itself, as many as a saved meal. */
export const MAX_PLAN_ITEMS = 100;
/** A planned id with room for `pe:<id>:<n>`, the ids of the diary entries made from it (`planLogId`). */
const planEntryIdSchema = idSchema.max(56);

/**
 * One planned thing of the week plan (docs/features/plan.md): a saved meal (`mealId`), ingredients of its own (`items`: a
 * food, something copied from the diary) or, with neither, a note. With both `items` count.
 */
export const planEntrySchema = z.object({
  ...base,
  id: planEntryIdSchema,
  date: isoDateSchema,
  /** Which standard meal, as `foodEntries.meal`; an own one has 3 and its name. */
  slot: z
    .number()
    .int()
    .min(0)
    .max(MEAL_COUNT - 1),
  /** Name of an own meal of the day ("Pre-Workout"); null: the standard one of `slot`. */
  mealName: mealNameSchema.nullable().default(null),
  mealId: idSchema.nullable().default(null),
  /** One portion of it. */
  items: z.array(mealItemSchema).min(1).max(MAX_PLAN_ITEMS).nullable().default(null),
  /**
   * The text of a note, the name of the dish. Of a saved meal its name when it was planned: shown only while this device
   * does not have the meal.
   */
  name: z.string().trim().min(1).max(MAX_PLAN_NAME),
  /** Factor of the whole meal or of `items`; what a food weighs is its weight in `items` times this. */
  portions: z.number().positive().max(10_000).default(1),
  /** Order inside a meal of a day, like the entries of a shopping list. */
  position: z.number().finite(),
  /**
   * When it was taken over into the diary (epoch ms); null: planned. The entries made from it have fixed ids: when all of
   * them were deleted it counts as planned again (`isPlanLogged`).
   */
  loggedAt: z.number().int().nonnegative().nullable().default(null),
});
export type PlanEntry = z.infer<typeof planEntrySchema>;

/** Longest text of one entry; a longer pasted line becomes several entries (`splitEntries`). */
export const MAX_SHOPPING_TEXT = 500;
/** Longest name of a shopping list. */
export const MAX_SHOPPING_LIST_NAME = 120;
/** Longest name of a group of a shopping list. */
export const MAX_SHOPPING_GROUP_NAME = 60;
/** `position` of a new row: the last one plus this; a row dragged between two takes a number in between. */
export const SHOPPING_STEP = 1024;
const shoppingPosition = z.number().finite();
/** Shorter than `idSchema`, so the fixed id of its tick (`shoppingCheckId`) always fits. */
const shoppingItemIdSchema = idSchema.max(60);

export const shoppingListSchema = z.object({
  ...base,
  /** Empty: never named, shown as "Neue Liste". */
  name: z.string().trim().max(MAX_SHOPPING_LIST_NAME),
  position: shoppingPosition,
  /** Removed from the trash for good (epoch ms); the tombstone stays for the sync. Null = shown in the trash. */
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
export type ShoppingList = z.infer<typeof shoppingListSchema>;

export const shoppingGroupSchema = z.object({
  ...base,
  listId: idSchema,
  name: z.string().trim().min(1).max(MAX_SHOPPING_GROUP_NAME),
  position: shoppingPosition,
});
export type ShoppingGroup = z.infer<typeof shoppingGroupSchema>;

/** Longest `origin` of an entry; more meals than fit are cut off (`shoppingOrigin`). */
export const MAX_SHOPPING_ORIGIN = 300;

export const shoppingItemSchema = z.object({
  ...base,
  id: shoppingItemIdSchema,
  listId: idSchema,
  /** Null, or a group that is gone: the entry stands without a group. */
  groupId: idSchema.nullable().default(null),
  text: z.string().trim().min(1).max(MAX_SHOPPING_TEXT),
  /** True: made for photos sent without a text ("Fotos"), hidden once its last photo is gone. Null after a rename. */
  autoNamed: z.boolean().nullable().default(null),
  position: shoppingPosition,
  /** Put on the list from the week plan: the names of the dishes it is for. Null: typed, or from an older app version. */
  origin: z.string().trim().max(MAX_SHOPPING_ORIGIN).nullable().default(null),
});
export type ShoppingItem = z.infer<typeof shoppingItemSchema>;

/** The tick of an entry, a record of its own: ticking on one device and editing on another both stay. */
export const shoppingCheckSchema = z.object({
  ...base,
  itemId: shoppingItemIdSchema,
  /** When it was ticked (epoch ms); null: taken back. */
  doneAt: z.number().int().nonnegative().nullable(),
  /**
   * When the ticked entry was put away into "Erledigt" (epoch ms, never before `doneAt`); null: it stands ticked in its
   * place. It counts only for the tick it was set for: one older than `doneAt` is left from an earlier tick
   * (`isPutAway` in `shopping.ts`).
   */
  hiddenAt: z.number().int().nonnegative().nullable().default(null),
});
export type ShoppingCheck = z.infer<typeof shoppingCheckSchema>;

/** The fixed id of an entry's tick, so two devices ticking the same entry write one record. */
export const shoppingCheckId = (itemId: string) => `sc:${itemId}`;

/** One photo of an entry; the picture itself is in `photos` (`photoId`), like the photo of a meal. */
export const shoppingPhotoSchema = z.object({
  ...base,
  itemId: shoppingItemIdSchema,
  photoId: idSchema,
  position: shoppingPosition,
});
export type ShoppingPhoto = z.infer<typeof shoppingPhotoSchema>;

// ---------------------------------------------------------------- training plan

/** Ids of units and exercises: short, so that everything composed of them fits `idSchema` (`trainingRowId`). */
export const shortIdSchema = z.string().regex(/^[a-z0-9]{10}$/, 'invalid id');
/** The entry of `trainingPlans.cycle` for a day without training. */
export const CYCLE_REST = 'rest';
export const MAX_PLAN_UNITS = 14;
export const MAX_PLAN_EXERCISES = 40;
export const MAX_CYCLE = 21;
export const MAX_WARMUP_SETS = 5;
export const MAX_SETS = 12;
export const MAX_CLOCK_EVENTS = 200;
/** Most devices a record remembers, and most changes an older app version made in the diary (`trainingMerge.ts`). */
export const MAX_SEEN_DEVICES = 20;
export const MAX_SEEN_EDITS = 10;

const reps = z.number().int().min(0).max(999);
const exerciseName = z.string().trim().min(1).max(80);
/** A 3D exercise. Null: suggested by the name; `''`: none, chosen by the person. */
const clip = z.string().max(80).nullable().default(null);

export const planExerciseSchema = z.object({
  id: shortIdSchema,
  name: exerciseName,
  warmup: z.number().int().min(0).max(MAX_WARMUP_SETS),
  sets: z.number().int().min(1).max(MAX_SETS),
  from: reps,
  to: reps,
  /** `from` and `to` are seconds, not repetitions. */
  seconds: z.boolean(),
  perSide: z.boolean(),
  load: z.enum(['kg', 'band', 'body']),
  /** A superset with the next exercise. */
  superset: z.boolean(),
  alt: z.object({ name: exerciseName, from: reps, to: reps, clip }).nullable().default(null),
  note: z.string().max(500),
  clip,
});
export type PlanExercise = z.infer<typeof planExerciseSchema>;

export const planUnitSchema = z.object({
  id: shortIdSchema,
  /** "A1" */
  code: z.string().trim().min(1).max(12),
  name: z.string().trim().max(60),
  exercises: z.array(planExerciseSchema).max(MAX_PLAN_EXERCISES),
});
export type PlanUnit = z.infer<typeof planUnitSchema>;

/** A training plan with its units and their order. Plain last write wins: it holds no value of a training. */
export const trainingPlanSchema = z.object({
  ...base,
  name: z.string().trim().min(1).max(80),
  units: z.array(planUnitSchema).max(MAX_PLAN_UNITS),
  /** Ids of units and `CYCLE_REST`. */
  cycle: z.array(z.union([shortIdSchema, z.literal(CYCLE_REST)])).max(MAX_CYCLE),
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
export type TrainingPlan = z.infer<typeof trainingPlanSchema>;

/**
 * What a session and a row know of the devices that wrote them, set by `stampTraining` only (`trainingMerge.ts`):
 * `seen` the last write of every device this version builds on, `marks` which write each part of the record comes
 * from (`<device>:<time in base 36>`; `*` stands for every part without a mark of its own). A change an older app version
 * made in the diary has an id of its own, `_` and 7 characters (`trainingEntry.ts`).
 */
const tracked = {
  seen: z
    .record(z.string().regex(/^[a-z0-9_][a-z0-9]{7}$/), z.number().int().nonnegative())
    .refine((m) => Object.keys(m).length <= MAX_SEEN_DEVICES + MAX_SEEN_EDITS, 'too many devices')
    .nullable()
    .default(null),
  marks: z
    .record(z.string().min(1).max(16), z.string().regex(/^[a-z0-9_][a-z0-9]{7}:[0-9a-z]{1,11}$/))
    .refine((m) => Object.keys(m).length <= 100, 'too many marks')
    .nullable()
    .default(null),
};

export const clockEventSchema = z.object({
  t: z.number().int().nonnegative(),
  kind: z.enum(['start', 'pause', 'resume', 'end']),
});
export type ClockEvent = z.infer<typeof clockEventSchema>;

/** `ts:<unit>:<date it began>:<n>`; the date of the session may change later, its id never does. */
const sessionIdSchema = idSchema.regex(/^ts:[a-z0-9]{10}:\d{4}-\d{2}-\d{2}:\d{1,2}$/, 'invalid session id');

/** One training day of a unit, open or done. Its sets are in `trainingRows`. */
export const trainingSessionSchema = z.object({
  ...base,
  id: sessionIdSchema,
  planId: idSchema,
  unitId: shortIdSchema,
  /** "A1 Oberkörper" when it was finished: readable also after the unit is gone. */
  unitName: z.string().trim().max(80).nullable().default(null),
  date: isoDateSchema,
  state: z.enum(['open', 'done']),
  /** The clock (`trainingClock.ts`); null: never ran. */
  log: z.array(clockEventSchema).max(MAX_CLOCK_EVENTS).nullable().default(null),
  /** Duration that is not in `log`, may be negative (a duration typed below it). */
  baseMs: z.number().int().min(-86_400_000).max(86_400_000).nullable().default(null),
  /** Duration of a finished session; one changed in the diary is taken in (`effectiveSession`). */
  minutes: z.number().int().min(0).max(1440).nullable().default(null),
  /** Belongs into the diary. False: deleted there. Null: never was (taken over from elsewhere). */
  logged: z.boolean().nullable().default(null),
  ...tracked,
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
export type TrainingSession = z.infer<typeof trainingSessionSchema>;

const cellText = z.string().max(40).nullable().default(null);
/** One set: load and repetitions as typed. Null: not touched, shows what was done last time. */
export const setCellSchema = z.object({
  l: cellText,
  r: cellText,
  done: z.boolean(),
  /** When it was ticked (epoch ms). */
  at: z.number().int().nonnegative().nullable().default(null),
  /** What was typed but not ticked when the session was finished: "Weiter trainieren" brings it back. */
  open: z.object({ l: cellText, r: cellText }).nullable().default(null),
  /** Filled in by finishing, not by a person: gives way to everything a person entered elsewhere. */
  auto: z.boolean().default(false),
});
export type SetCell = z.infer<typeof setCellSchema>;

const setCellsSchema = z
  .record(z.string().regex(/^(W[1-5]|[1-9]|1\d|2[0-4])$/), setCellSchema)
  .refine((m) => Object.keys(m).length <= 29, 'too many sets');
export type SetCells = z.infer<typeof setCellsSchema>;

const rowContent = {
  /** The name back then: finds the values also after the exercise was renamed, moved or removed. */
  name: exerciseName,
  position: z.number().finite(),
  /** Only added on this day; its number of sets is `added`. */
  extra: z.boolean(),
  target: z.object({ from: reps, to: reps, seconds: z.boolean() }).nullable().default(null),
  /** Working sets more or less than in the plan. */
  added: z.number().int().min(-MAX_SETS).max(MAX_SETS).nullable().default(null),
  /** Left out by the person. A row with an `x` in every set counts as left out, too (`isLeftOut`). */
  skipped: z.boolean(),
  /** Done instead, with sets of its own; those of the exercise stay in `sets`. */
  by: z
    .object({ name: exerciseName, clip, from: reps, to: reps, seconds: z.boolean(), sets: setCellsSchema })
    .nullable()
    .default(null),
  /** Keys `W1` to `W5` and `1` to `24`. */
  sets: setCellsSchema,
};
export const rowContentSchema = z.object(rowContent);
export type RowContent = z.infer<typeof rowContentSchema>;

/** One exercise of one session with all its sets (`trainingRowId`). */
export const trainingRowSchema = z.object({
  ...base,
  sessionId: sessionIdSchema,
  exerciseId: shortIdSchema,
  ...rowContent,
  ...tracked,
});
export type SessionRow = z.infer<typeof trainingRowSchema>;

/** The row of an exercise in a session: fixed, so two devices meet in one record. */
export const trainingRowId = (sessionId: string, exerciseId: string): string =>
  `tr:${sessionId.replace(/^ts:/, '')}:${exerciseId}`;

const changeContent = z
  .record(z.string(), z.unknown())
  .refine((v) => JSON.stringify(v).length <= 30_000, 'too long')
  .nullable()
  .default(null);

/**
 * A value of a session that was replaced: by the person in a finished one, or (`lost`) by another device. Written
 * once, then only deleted. `before` and `after` by `kind`: a `SetCell`, a `RowContent`, `{ date }` or
 * `{ log, baseMs, minutes }`; null: there was nothing.
 */
export const trainingChangeSchema = z.object({
  ...base,
  sessionId: sessionIdSchema,
  kind: z.enum(['value', 'row', 'date', 'time']),
  /** `row:<exercise>/<set>`, `row:<exercise>/by/<set>`, `row:<exercise>`, `date`, `time`. */
  place: z.string().min(1).max(64),
  /** "Rudern, Satz 2" */
  label: z.string().trim().min(1).max(120),
  before: changeContent,
  after: changeContent,
  at: z.number().int().nonnegative(),
  /** Written by the sync (`mergeTraining`): two devices had changed the same place without knowing of each other. */
  lost: z.boolean().nullable().default(null),
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
export type TrainingChange = z.infer<typeof trainingChangeSchema>;

/** Registry of everything that syncs. Keys are the table names on the wire and in Dexie. */
export const SYNC_SCHEMAS = {
  settings: settingsSchema,
  goals: goalSchema,
  customFoods: customFoodSchema,
  foodPortions: foodPortionSchema,
  meals: mealSchema,
  diaryMeals: diaryMealSchema,
  foodEntries: foodEntrySchema,
  exerciseTypes: exerciseTypeSchema,
  exerciseEntries: exerciseEntrySchema,
  exerciseTemplates: exerciseTemplateSchema,
  weightEntries: weightEntrySchema,
  dayNotes: dayNoteSchema,
  progressPhotos: progressPhotoSchema,
  pins: pinSchema,
  planEntries: planEntrySchema,
  trainingPlans: trainingPlanSchema,
  trainingSessions: trainingSessionSchema,
  trainingRows: trainingRowSchema,
  trainingChanges: trainingChangeSchema,
  // Parents first: a JSON backup is restored in this order.
  shoppingLists: shoppingListSchema,
  shoppingGroups: shoppingGroupSchema,
  shoppingItems: shoppingItemSchema,
  shoppingChecks: shoppingCheckSchema,
  shoppingPhotos: shoppingPhotoSchema,
} as const;

export type SyncTable = keyof typeof SYNC_SCHEMAS;
export const SYNC_TABLES = Object.keys(SYNC_SCHEMAS) as SyncTable[];
export type SyncRecordMap = { [K in SyncTable]: z.infer<(typeof SYNC_SCHEMAS)[K]> };
export type AnySyncRecord = SyncRecordMap[SyncTable];

export const syncTableSchema = z.enum(SYNC_TABLES as [SyncTable, ...SyncTable[]]);

/** `typeKey` of the one training per day with the steps from Apple Health (id `dayId.steps`). */
export const STEPS_TYPE_KEY = 'steps';

/** Deterministic ids for one-record-per-day entities, so two offline devices converge. */
export const dayId = {
  weight: (date: string) => `w:${date}`,
  note: (date: string) => `n:${date}`,
  goal: (validFrom: string) => `g:${validFrom}`,
  steps: (date: string) => `s:${date}`,
  diaryMeal: (date: string, slot: number) => `dm:${date}:${slot}`,
};

// ---------------------------------------------------------------- sync protocol

export const MAX_PUSH_RECORDS = 500;
export const MAX_PULL_RECORDS = 1000;

export const pushRequestSchema = z.object({
  records: z
    .array(z.object({ table: syncTableSchema, data: z.record(z.string(), z.unknown()) }))
    .max(MAX_PUSH_RECORDS),
});
export type PushRequest = z.infer<typeof pushRequestSchema>;

/**
 * A record whose `updatedAt` lies further in the future than this is refused with `CLOCK_AHEAD`: a
 * device clock set wrong would otherwise win every conflict for good. The client re-versions the
 * record with the server time and sends it again.
 */
export const MAX_CLOCK_AHEAD_MS = 5 * 60_000;
export const CLOCK_AHEAD = 'clock_ahead';

export interface PushResult {
  /** Stored (newer than what the server had). */
  applied: number;
  /** Server already had a newer or equal version; it will arrive via pull. */
  stale: { table: SyncTable; id: string }[];
  /** Invalid records (validation errors); the client drops them from the outbox and reports. */
  rejected: { table: string; id: string | null; error: string }[];
  /** Server wall clock (epoch ms) when it answered; lets the device measure its own clock offset. */
  serverTime?: number;
}

export interface PullResult {
  changes: { table: SyncTable; data: AnySyncRecord }[];
  cursor: number;
  hasMore: boolean;
  serverTime?: number;
  /** Sync epoch of the server database; a new one means it was restored (optional for older servers). */
  epoch?: string;
  /** The cursor was above anything the server ever handed out: upload everything, pull from 0. */
  reset?: true;
}

// ---------------------------------------------------------------- auth

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8, 'Mindestens 8 Zeichen').max(256),
});
export type Credentials = z.infer<typeof credentialsSchema>;

/** Login only needs non-empty values; the length policy applies when setting a password. */
export const loginSchema = credentialsSchema.extend({ password: z.string().min(1).max(256) });

/** One signed-in device of the account (Konto → Geräte). */
export interface SessionInfo {
  id: string;
  createdAt: number;
  lastSeenAt: number;
  userAgent: string | null;
  /** The session making the request. */
  current: boolean;
}

export interface PublicUser {
  id: string;
  email: string;
  createdAt: string;
}

/** Features switched on for one account (`GET /api/auth/me`, `features`). */
export interface UserFeatures {
  /** Bolus advice per diary meal (server env `BOLUS_ACCOUNTS`). */
  bolus: boolean;
}

/** `GET /api/steps/status`: whether a steps access exists, when it was made and last used (epoch ms). */
export interface StepsStatus {
  configured: boolean;
  createdAt: number | null;
  lastUsedAt: number | null;
  /** The last imports, newest first (`STEPS_LOG_SIZE`); missing in answers of older servers. */
  recent?: StepsImportLog[];
}

/** One call of the shortcut as the server saw it. */
export interface StepsImportLog {
  /** Epoch ms (server time). */
  at: number;
  /** Days in the window that came with steps. */
  days: number;
  /** Days whose entry was created or changed. */
  written: number;
  /** Days that came with a usable distance. */
  withDistance: number;
  /** What was wrong with the call (German, shown as it is), null when it went through. */
  error: string | null;
  /** Things that went through but look wrong (German), e.g. a distance that does not fit the steps. */
  warnings: string[];
}

export const STEPS_LOG_SIZE = 10;

/** An access for a program (`GET /api/shopping/tokens`). The token itself is only in the answer that creates it. */
export interface ApiTokenInfo {
  /** Names the access when it is revoked; not the token. */
  id: string;
  name: string;
  /** Epoch ms. */
  createdAt: number;
  /** Epoch ms, exact to the minute; null: never used. */
  lastUsedAt: number | null;
}

/** Most entries of one "Mit KI gruppieren und sortieren". */
export const MAX_SORT_ITEMS = 300;

/**
 * `POST /api/ai/shopping-sort`: the entries to sort (with a selection only those) and every group of the list.
 */
export const shoppingSortRequestSchema = z.object({
  items: z
    .array(
      z.object({
        id: shoppingItemIdSchema,
        text: z.string().min(1).max(MAX_SHOPPING_TEXT),
        groupId: idSchema.nullable(),
      }),
    )
    .min(1)
    .max(MAX_SORT_ITEMS)
    .refine((items) => new Set(items.map((i) => i.id)).size === items.length, 'duplicate ids'),
  groups: z
    .array(z.object({ id: idSchema, name: z.string().min(1).max(60) }))
    .max(200)
    .refine((groups) => new Set(groups.map((g) => g.id)).size === groups.length, 'duplicate ids'),
});
export type ShoppingSortRequest = z.infer<typeof shoppingSortRequestSchema>;

/** The answer: every id was in the request and stands in one place only; entries the AI left out are missing. */
export interface ShoppingSortResult {
  /** For `applyShoppingSort` as they are. */
  groups: ShoppingSortGroup[];
  model: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
}

export interface ServerInfo {
  name: string;
  version: string;
  registrationOpen: boolean;
  aiEnabled: boolean;
  /** The assistant answers typed sentences (AI on). Missing on older servers. */
  assistantEnabled?: boolean;
  /** The assistant also takes recordings (a transcription key is set). */
  voiceEnabled?: boolean;
  blsVersion: string;
  /** Foods in the server's BLS catalog (a quick sanity check of the deployment). */
  blsFoods?: number;
  /** Branded products in the server's own Open Food Facts catalog (0 until the first import). */
  offProducts?: number;
  /** When that catalog was imported last (epoch ms). */
  offImportedAt?: number | null;
}

// ---------------------------------------------------------------- foods (catalog)

/** A food as served by the API / cached on the device. Nutrients per 100 g (or 100 ml). */
export const foodSchema = z.object({
  id: idSchema,
  source: foodSourceSchema,
  sourceId: z.string().nullable(),
  name: z.string(),
  nameEn: z.string().nullable(),
  brand: z.string().nullable(),
  group: z.string().nullable(),
  unit: z.enum(['g', 'ml']),
  nutrients: nutrientMapSchema,
  portions: z.array(portionSchema),
  imageUrl: z.string().nullable().optional(),
  /** Values estimated by the AI photo analysis (no database food matched); never a stored food. */
  estimated: z.boolean().optional(),
  /** Open Food Facts: how many people scanned the product (search ranking only, not stored). */
  popularity: z.number().int().min(0).optional(),
});
export type Food = z.infer<typeof foodSchema>;

/**
 * Compact BLS row for the offline client index (tuple keeps the JSON small):
 * [code, nameDe, nameEn, ENERCC, ENERCJ, PROT625, FAT, CHO, FIBT, SUGAR, FASAT, NACL, NA, ALC]
 * Missing values are `null`. The group is derived from the code's first letter.
 */
export type CompactBlsRow = [string, string, string, ...(number | null)[]];

export interface CompactBlsFile {
  version: string;
  keys: string[];
  rows: CompactBlsRow[];
}

// ---------------------------------------------------------------- AI photo analysis

/** Values per 100 g/ml the model estimates for an item no database food fits (last resort). */
export const aiEstimateSchema = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  sugar: z.number(),
  fat: z.number(),
  satFat: z.number(),
  fiber: z.number(),
  salt: z.number(),
});
export type AiEstimate = z.infer<typeof aiEstimateSchema>;

export const aiItemSchema = z.object({
  name: z.string(),
  grams: z.number(),
  confidence: z.enum(['low', 'medium', 'high']),
  preparation: z.string().nullable(),
  packaged: z.boolean(),
  searchTerms: z.array(z.string()),
  /** Id of the database food the model chose from its `search_foods` results; null when none fits. */
  foodId: z.string().nullable(),
  /** Other fitting ids from the search results, best first. */
  alternatives: z.array(z.string()),
  estimate: aiEstimateSchema.nullable(),
});
export type AiItem = z.infer<typeof aiItemSchema>;

/** Most photos one meal analysis takes (plates, courses, a label or ingredient list). */
export const MAX_ANALYSIS_PHOTOS = 5;

/** Most photos one label reading takes (front, nutrition table, barcode, ingredients): one call for all. */
export const MAX_LABEL_PHOTOS = 5;

/**
 * Values the person typed next to the description of a meal ("Eingeben": calories and macros of
 * the whole meal). They go to the analysis as a clue for the amounts, never as its result. A value
 * that is missing, zero or implausible is dropped on its own.
 */
export const aiTypedValuesSchema = z.object({
  kcal: z.number().positive().max(20_000).optional().catch(undefined),
  proteinG: z.number().positive().max(2_000).optional().catch(undefined),
  carbsG: z.number().positive().max(2_000).optional().catch(undefined),
  fatG: z.number().positive().max(2_000).optional().catch(undefined),
});
export type AiTypedValues = z.infer<typeof aiTypedValuesSchema>;

/** The typed values as sent and stored: only the ones that are there; null when none is. */
export function cleanTypedValues(input: unknown): AiTypedValues | null {
  const parsed = aiTypedValuesSchema.safeParse(input);
  if (!parsed.success) return null;
  const out = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
  return Object.keys(out).length > 0 ? (out as AiTypedValues) : null;
}

/** Id prefix of an estimated food (`est:<analysisId>:<index>`); such a food exists only in its analysis. */
export const ESTIMATED_ID_PREFIX = 'est:';
/** Shown where a food's brand goes, in the review and on the diary entry. */
export const ESTIMATED_BRAND = 'KI-Schätzung';

/**
 * Body of `POST /api/ai/choices`: the foods the person picked in the review instead of the proposed
 * one, by item name. The next analyses mark them in the model's search results.
 */
export const aiChoicesSchema = z.object({
  analysisId: z.uuid(),
  choices: z
    .array(z.object({ name: z.string().trim().min(1).max(200), foodId: idSchema }))
    .min(1)
    .max(40),
});
export type AiChoices = z.infer<typeof aiChoicesSchema>;

export interface AiCandidate {
  food: Food;
  score: number;
}

export interface AiAnalysisResult {
  analysisId: string;
  /** The model's own choice (`foodId`, `alternatives`, `estimate`) is missing in older results. */
  items: (Omit<AiItem, 'foodId' | 'alternatives' | 'estimate'> &
    Partial<Pick<AiItem, 'foodId' | 'alternatives' | 'estimate'>> & { candidates: AiCandidate[] })[];
  /** Short German name of the whole dish ("Spaghetti Bolognese"); null for older results. */
  dishName: string | null;
  notes: string | null;
  model: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
}

// ---------------------------------------------------------------- AI label reading

/** The ten values of a custom food, as read from a label (null: not printed or not legible). */
export const LABEL_NUTRIENT_KEYS = [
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
export type LabelNutrientKey = (typeof LABEL_NUTRIENT_KEYS)[number];

/**
 * Result of `POST /api/ai/label`: what a food label says, copied by the model, never estimated.
 * Values refer to 100 g/ml (`basis: 'per100'`) or to one serving of `servingGrams`. The barcode is
 * only set when it has a valid check digit.
 */
export interface AiLabelResult {
  analysisId: string;
  name: string | null;
  brand: string | null;
  barcode: string | null;
  unit: 'g' | 'ml';
  basis: 'per100' | 'perPortion';
  servingGrams: number | null;
  servingLabel: string | null;
  nutrients: Record<LabelNutrientKey, number | null>;
  notes: string | null;
  model: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
}

/**
 * Ids that must be deterministic so concurrent offline edits on two devices converge
 * on one record instead of creating duplicates. Returns null when any id is fine.
 */
export function requiredId(table: SyncTable, record: Record<string, unknown>): string | null {
  switch (table) {
    case 'settings':
      return SETTINGS_ID;
    case 'weightEntries':
      return dayId.weight(String(record.date));
    case 'dayNotes':
      return dayId.note(String(record.date));
    case 'goals':
      return dayId.goal(String(record.validFrom));
    case 'exerciseEntries':
      return record.typeKey === STEPS_TYPE_KEY ? dayId.steps(String(record.date)) : null;
    case 'diaryMeals':
      return String(record.id).startsWith('dm:')
        ? dayId.diaryMeal(String(record.date), Number(record.slot))
        : null;
    case 'pins':
      // Not `pinId`: a malformed record must be refused by its schema, not throw here.
      return `p:${String(record.kind)}:${String(record.ref)}`;
    case 'shoppingChecks':
      return shoppingCheckId(String(record.itemId));
    case 'trainingRows':
      return trainingRowId(String(record.sessionId), String(record.exerciseId));
    default:
      return null;
  }
}
