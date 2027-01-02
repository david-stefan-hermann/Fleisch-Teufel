/**
 * PostgreSQL schema (Drizzle, snake_case columns via `casing`). The synced tables mirror the
 * Dexie stores on the device; their TypeScript keys equal the wire keys of the Zod schemas in
 * `@ft/shared`, so a row maps to a wire record by dropping `userId` and `changeSeq`.
 *
 * Every synced table has:
 *   user_id + id   composite primary key (ids are generated on devices)
 *   updated_at     epoch ms of the last write on the device (last write wins)
 *   deleted        tombstone flag
 *   change_seq     server-assigned value from the global `sync_seq` sequence: the pull cursor.
 */
import type {
  ExerciseEntry,
  AiAnalysisResult,
  AssistantOp,
  AssistantQuestion,
  AssistantTurnResult,
  ClockEvent,
  DayTarget,
  DiaryMealBolus,
  GlucoseTrend,
  Look,
  MacroPlan,
  MealItem,
  NutrientMap,
  PlanUnit,
  Portion,
  RowContent,
  SetCells,
  StepsImportLog,
  WeightHistoryEntry,
  TrainingItem,
  WaterPhase,
} from '@ft/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const syncSeq = pgSequence('sync_seq');

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  passwordHash: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the session token; the token itself is never stored. */
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    userAgent: text(),
  },
  (t) => [index().on(t.userId)],
);

const syncColumns = () => ({
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  id: text().notNull(),
  updatedAt: bigint({ mode: 'number' }).notNull(),
  deleted: boolean().notNull().default(false),
  changeSeq: bigint({ mode: 'number' })
    .notNull()
    .default(sql`nextval('sync_seq')`),
});

type SyncCols = ReturnType<typeof syncColumns>;
const syncExtras = (t: { [K in keyof SyncCols]: any }) => [
  primaryKey({ columns: [t.userId, t.id] }),
  index().on(t.userId, t.changeSeq),
];

export const userSettings = pgTable(
  'user_settings',
  {
    ...syncColumns(),
    sex: text({ enum: ['male', 'female'] }),
    birthDate: date({ mode: 'string' }),
    heightCm: doublePrecision(),
    activityLevel: text({ enum: ['sedentary', 'light', 'moderate', 'active', 'very_active'] }).notNull(),
    targetWeightKg: doublePrecision(),
    weeklyRateKg: doublePrecision().notNull(),
    goalKind: text({ enum: ['lose', 'maintain', 'gain_beginner', 'gain_advanced'] }),
    goalSince: date({ mode: 'string' }),
    mealNames: jsonb().$type<string[]>().notNull(),
    addExerciseCalories: boolean().notNull(),
    onboardedAt: bigint({ mode: 'number' }),
    macroPlan: jsonb().$type<MacroPlan>(),
    weightStepKg: doublePrecision(),
    weightRangeKg: doublePrecision(),
    stepsMinimum: integer(),
    addStepsCalories: boolean(),
    customMealNames: jsonb().$type<string[]>(),
    legacyMealNames: jsonb().$type<string[]>(),
    dayStartHour: integer(),
    waterPhases: jsonb().$type<WaterPhase[]>(),
    poses: jsonb().$type<string[]>(),
    glucoseLowMmol: doublePrecision(),
    glucoseHighMmol: doublePrecision(),
    look: jsonb().$type<Look>(),
  },
  syncExtras,
);

export const goals = pgTable(
  'goals',
  {
    ...syncColumns(),
    validFrom: date({ mode: 'string' }).notNull(),
    days: jsonb().$type<DayTarget[]>().notNull(),
    micros: jsonb().$type<Record<string, number | null>>().notNull(),
  },
  syncExtras,
);

export const customFoods = pgTable(
  'custom_foods',
  {
    ...syncColumns(),
    name: text().notNull(),
    brand: text(),
    barcode: text(),
    unit: text({ enum: ['g', 'ml'] }).notNull(),
    nutrients: jsonb().$type<NutrientMap>().notNull(),
    portions: jsonb().$type<Portion[]>().notNull(),
  },
  syncExtras,
);

export const foodPortions = pgTable(
  'food_portions',
  {
    ...syncColumns(),
    foodId: text().notNull(),
    label: text().notNull(),
    grams: doublePrecision().notNull(),
  },
  syncExtras,
);

export const meals = pgTable(
  'meals',
  {
    ...syncColumns(),
    name: text().notNull(),
    items: jsonb().$type<MealItem[]>().notNull(),
    photoId: text(),
    cookedGrams: doublePrecision(),
    purgedAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

export const foodEntries = pgTable(
  'food_entries',
  {
    ...syncColumns(),
    date: date({ mode: 'string' }).notNull(),
    meal: integer().notNull(),
    loggedAt: bigint({ mode: 'number' }).notNull(),
    foodId: text(),
    source: text({ enum: ['bls', 'off', 'custom', 'quick', 'ai'] }).notNull(),
    name: text().notNull(),
    brand: text(),
    grams: doublePrecision(),
    portionLabel: text(),
    portionGrams: doublePrecision(),
    quantity: doublePrecision().notNull(),
    per100: jsonb().$type<NutrientMap>(),
    nutrients: jsonb().$type<NutrientMap>().notNull(),
    mealId: text(),
    aiAnalysisId: text(),
    groupId: text(),
    groupName: text(),
    photoId: text(),
    photoIds: jsonb().$type<string[]>(),
    note: text(),
    diaryMealId: text(),
  },
  (t) => [...syncExtras(t), index().on(t.userId, t.date)],
);

export const diaryMeals = pgTable(
  'diary_meals',
  {
    ...syncColumns(),
    date: date({ mode: 'string' }).notNull(),
    name: text().notNull(),
    eatenAt: bigint({ mode: 'number' }).notNull(),
    slot: integer().notNull(),
    timeEdited: boolean().notNull().default(false),
    bolus: jsonb().$type<DiaryMealBolus>(),
  },
  (t) => [...syncExtras(t), index().on(t.userId, t.date)],
);

export const exerciseTypes = pgTable(
  'exercise_types',
  {
    ...syncColumns(),
    name: text().notNull(),
    met: doublePrecision().notNull(),
  },
  syncExtras,
);

export const exerciseEntries = pgTable(
  'exercise_entries',
  {
    ...syncColumns(),
    date: date({ mode: 'string' }).notNull(),
    typeKey: text().notNull(),
    name: text().notNull(),
    minutes: doublePrecision().notNull(),
    intensity: text({ enum: ['light', 'moderate', 'vigorous'] }).notNull(),
    met: doublePrecision().notNull(),
    weightKg: doublePrecision().notNull(),
    kcal: doublePrecision().notNull(),
    loggedAt: bigint({ mode: 'number' }).notNull(),
    note: text(),
    templateId: text(),
    groupId: text(),
    groupName: text(),
    photoIds: jsonb().$type<string[]>(),
    steps: integer(),
    distanceM: doublePrecision(),
    fromPlan: jsonb().$type<ExerciseEntry['fromPlan']>(),
    purgedAt: bigint({ mode: 'number' }),
  },
  (t) => [...syncExtras(t), index().on(t.userId, t.date)],
);

export const exerciseTemplates = pgTable(
  'exercise_templates',
  {
    ...syncColumns(),
    name: text().notNull(),
    typeKey: text().notNull(),
    typeName: text().notNull(),
    minutes: doublePrecision().notNull(),
    intensity: text({ enum: ['light', 'moderate', 'vigorous'] }).notNull(),
    note: text(),
    extraItems: jsonb().$type<TrainingItem[]>(),
    pinned: boolean(),
    photoId: text(),
    purgedAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

export const weightEntries = pgTable(
  'weight_entries',
  {
    ...syncColumns(),
    date: date({ mode: 'string' }).notNull(),
    kg: doublePrecision().notNull(),
    history: jsonb().$type<WeightHistoryEntry[]>(),
    purgedAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

export const dayNotes = pgTable(
  'day_notes',
  {
    ...syncColumns(),
    date: date({ mode: 'string' }).notNull(),
    note: text().notNull(),
    completedAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

/** Progress photos (one record per photo); the images are `progressMedia`. */
export const progressPhotos = pgTable(
  'progress_photos',
  {
    ...syncColumns(),
    takenAt: text().notNull(),
    date: date({ mode: 'string' }).notNull(),
    takenAtSource: text({ enum: ['exif', 'file', 'manual'] }).notNull(),
    pose: text(),
    mediaId: text().notNull(),
    thumbId: text().notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    bytes: integer().notNull(),
    purgedAt: bigint({ mode: 'number' }),
  },
  (t) => [...syncExtras(t), index().on(t.userId, t.date)],
);

/** Pinned foods, saved meals and sports (one record per pin, id `p:<kind>:<ref>`); saved trainings pin by their field. */
export const pins = pgTable(
  'pins',
  {
    ...syncColumns(),
    kind: text({ enum: ['food', 'meal', 'sport'] }).notNull(),
    ref: text().notNull(),
    name: text().notNull(),
  },
  syncExtras,
);

/** The week plan (`packages/shared/src/plan.ts`). `meal_id` is no foreign key: a deleted meal stays planned. */
export const planEntries = pgTable(
  'plan_entries',
  {
    ...syncColumns(),
    date: date({ mode: 'string' }).notNull(),
    slot: integer().notNull(),
    mealName: text(),
    mealId: text(),
    items: jsonb().$type<MealItem[]>(),
    name: text().notNull(),
    portions: doublePrecision().notNull(),
    position: doublePrecision().notNull(),
    loggedAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

/**
 * Training plans (`packages/shared/src/trainingPlan.ts`). No foreign keys between the tables: records arrive in any
 * order, and the sessions of a deleted plan stay. `seen` and `marks`: `packages/shared/src/trainingMerge.ts`.
 */
export const trainingPlans = pgTable(
  'training_plans',
  {
    ...syncColumns(),
    name: text().notNull(),
    units: jsonb().$type<PlanUnit[]>().notNull(),
    cycle: jsonb().$type<string[]>().notNull(),
    purgedAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

export const trainingSessions = pgTable(
  'training_sessions',
  {
    ...syncColumns(),
    planId: text().notNull(),
    unitId: text().notNull(),
    unitName: text(),
    date: date({ mode: 'string' }).notNull(),
    state: text({ enum: ['open', 'done'] }).notNull(),
    log: jsonb().$type<ClockEvent[]>(),
    baseMs: integer(),
    minutes: integer(),
    logged: boolean(),
    seen: jsonb().$type<Record<string, number>>(),
    marks: jsonb().$type<Record<string, string>>(),
    purgedAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

export const trainingRows = pgTable(
  'training_rows',
  {
    ...syncColumns(),
    sessionId: text().notNull(),
    exerciseId: text().notNull(),
    name: text().notNull(),
    position: doublePrecision().notNull(),
    extra: boolean().notNull(),
    target: jsonb().$type<RowContent['target']>(),
    added: integer(),
    skipped: boolean().notNull(),
    by: jsonb().$type<RowContent['by']>(),
    sets: jsonb().$type<SetCells>().notNull(),
    seen: jsonb().$type<Record<string, number>>(),
    marks: jsonb().$type<Record<string, string>>(),
  },
  syncExtras,
);

export const trainingChanges = pgTable(
  'training_changes',
  {
    ...syncColumns(),
    sessionId: text().notNull(),
    kind: text({ enum: ['value', 'row', 'date', 'time'] }).notNull(),
    place: text().notNull(),
    label: text().notNull(),
    before: jsonb().$type<Record<string, unknown>>(),
    after: jsonb().$type<Record<string, unknown>>(),
    at: bigint({ mode: 'number' }).notNull(),
    lost: boolean(),
    purgedAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

/** Shopping lists (`packages/shared/src/shopping.ts`). `position` orders the rows of its list or group. */
export const shoppingLists = pgTable(
  'shopping_lists',
  {
    ...syncColumns(),
    name: text().notNull(),
    position: doublePrecision().notNull(),
    purgedAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

export const shoppingGroups = pgTable(
  'shopping_groups',
  {
    ...syncColumns(),
    listId: text().notNull(),
    name: text().notNull(),
    position: doublePrecision().notNull(),
  },
  syncExtras,
);

/** `list_id` and `group_id` are no foreign keys: records arrive in any order and may point to a deleted one. */
export const shoppingItems = pgTable(
  'shopping_items',
  {
    ...syncColumns(),
    listId: text().notNull(),
    groupId: text(),
    text: text().notNull(),
    autoNamed: boolean(),
    position: doublePrecision().notNull(),
    origin: text(),
  },
  syncExtras,
);

/** The tick of an entry, id `sc:<itemId>`. */
export const shoppingChecks = pgTable(
  'shopping_checks',
  {
    ...syncColumns(),
    itemId: text().notNull(),
    doneAt: bigint({ mode: 'number' }),
    hiddenAt: bigint({ mode: 'number' }),
  },
  syncExtras,
);

/** A photo of an entry; the picture is in `photos` (`cleanupPhotos` knows this table). */
export const shoppingPhotos = pgTable(
  'shopping_photos',
  {
    ...syncColumns(),
    itemId: text().notNull(),
    photoId: text().notNull(),
    position: doublePrecision().notNull(),
  },
  syncExtras,
);

/** Shared food catalog: BLS (seeded) and Open Food Facts (cached on lookup). Not per user. */
export const foods = pgTable(
  'foods',
  {
    id: text().primaryKey(),
    source: text({ enum: ['bls', 'off'] }).notNull(),
    sourceId: text().notNull(),
    name: text().notNull(),
    nameEn: text(),
    brand: text(),
    group: text(),
    unit: text({ enum: ['g', 'ml'] }).notNull(),
    nutrients: jsonb().$type<NutrientMap>().notNull(),
    portions: jsonb().$type<Portion[]>().notNull(),
    imageUrl: text(),
    fetchedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.source, t.sourceId)],
);

/**
 * The branded products of Open Food Facts sold in Germany, Austria and Switzerland, imported from
 * OFF's weekly data export (`off/import.ts`). Server only, never synced: the text search answers
 * from here; a product someone opens or scans is copied into `foods` under the id `off:<code>`.
 */
export const offCatalog = pgTable(
  'off_catalog',
  {
    code: text().primaryKey(),
    name: text().notNull(),
    brand: text(),
    unit: text({ enum: ['g', 'ml'] }).notNull(),
    nutrients: jsonb().$type<NutrientMap>().notNull(),
    portions: jsonb().$type<Portion[]>().notNull(),
    imageUrl: text(),
    /** Number of people who scanned the product. */
    popularity: integer().notNull().default(0),
    /** Sold in Germany (ranks before Austria and Switzerland on equal points). */
    german: boolean().notNull(),
    /** `searchKey` of name and brand: what the candidate query matches. */
    searchKey: text().notNull(),
    /** The import run that wrote the row last; rows of older runs are deleted when a run ends. */
    run: integer().notNull(),
  },
  (t) => [index().using('gin', t.searchKey.op('gin_trgm_ops')), index().on(t.run)],
);

/** Barcodes OFF does not know (cached briefly so repeated scans don't hit the rate limit). */
export const offMisses = pgTable('off_misses', {
  ean: text().primaryKey(),
  checkedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Log of AI photo analyses: cost tracking and later accuracy evaluation (photos are not stored). */
export const aiAnalyses = pgTable(
  'ai_analyses',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    model: text().notNull(),
    userText: text(),
    inputTokens: integer().notNull(),
    outputTokens: integer().notNull(),
    costUsd: doublePrecision().notNull(),
    durationMs: integer().notNull(),
    result: jsonb().notNull(),
    /** A failed call is logged too: its rounds were paid for and count towards the budget. */
    status: text({ enum: ['ok', 'failed'] })
      .notNull()
      .default('ok'),
    /** Error code of a failed call (ai_timeout, refused, upstream_error, no_result, upstream_rate_limited). */
    error: text(),
    /** Idempotency key of the device's queue item (meal analysis only). */
    requestId: text(),
    /** The complete answer sent to the device (items with candidates); null for labels, failed calls and older rows. */
    response: jsonb().$type<AiAnalysisResult>(),
  },
  (t) => [
    index().on(t.userId, t.createdAt),
    // A failed call must not block the repetition with the same key.
    uniqueIndex()
      .on(t.userId, t.requestId)
      .where(sql`status = 'ok' and request_id is not null`),
  ],
);

/**
 * Foods a person picked in an AI review instead of the proposed one, by normalized item name. Server
 * only (not synced): the model's food search marks them in later analyses.
 */
export const aiFoodChoices = pgTable(
  'ai_food_choices',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    term: text().notNull(),
    foodId: text().notNull(),
    count: integer().notNull().default(1),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.term, t.foodId] })],
);

/**
 * Web Push subscriptions for the daily reminder ("Erinnerung", one per device): endpoint and keys
 * from the browser, the local time of day and time zone the person chose, and the local date the
 * reminder was last sent for (or skipped because food was logged). Server only, not synced; gone
 * with the account (cascade) or when the push service reports the endpoint as expired.
 */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    endpoint: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    p256dh: text().notNull(),
    auth: text().notNull(),
    /** Local time of day, "HH:MM". */
    remindAt: text().notNull(),
    /** IANA time zone of the device, e.g. "Europe/Berlin". */
    tz: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Local date (YYYY-MM-DD) the reminder was handled for last; one per day at most. */
    lastSentOn: text(),
    /** Delivery errors since the last success (404/410 drop the subscription at once). */
    failures: integer().notNull().default(0),
    /** First delivery error since the last success; after `GIVE_UP_MS` of errors the subscription goes. */
    failingSince: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.userId)],
);

/**
 * Personal access tokens for programs outside the app (`auth/apiToken.ts`): the shortcut sending steps, and
 * programs working on the shopping lists, the iPhone app sending glucose readings. Only good for the routes of
 * their `kind`, never for the rest of the account. One steps and one glucose token per user (a new one replaces
 * the old), several named shopping tokens. Server only, survives a password change.
 */
export const apiTokens = pgTable(
  'api_tokens',
  {
    /** SHA-256 of what the program sends (`auth/apiToken.ts`); the token itself is shown once and never stored. */
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['steps', 'shopping', 'glucose'] }).notNull(),
    /** What the person called it (shopping tokens); null for the other kinds. */
    name: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }),
    /** The last calls with this token, newest first (at most `STEPS_LOG_SIZE`). */
    recent: jsonb().$type<StepsImportLog[]>(),
  },
  (t) => [
    uniqueIndex()
      .on(t.userId, t.kind)
      .where(sql`kind in ('steps', 'glucose')`),
  ],
);

/**
 * Glucose readings of a CGM (`routes/nightscout.ts`), one per account and time. Health data: server only, not
 * synced, not in the backup of a device, kept until the person deletes them or the account.
 */
export const glucoseReadings = pgTable(
  'glucose_readings',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Epoch ms as the program sent it: a repeated or corrected reading has exactly the same. */
    measuredAt: bigint({ mode: 'number' }).notNull(),
    mgdl: integer().notNull(),
    trend: text().$type<GlucoseTrend>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.measuredAt] })],
);

export const appMeta = pgTable('app_meta', {
  key: text().primaryKey(),
  value: text().notNull(),
});

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

/**
 * Meal photos (immutable: a changed photo gets a new id). Not part of the LWW sync: records only
 * reference them by `photoId`; devices upload/download them via `/api/photos/:id`.
 */
export const photos = pgTable(
  'photos',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    id: text().notNull(),
    mime: text().notNull(),
    bytes: integer().notNull(),
    data: bytea().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

/**
 * Images of progress photos (big image and thumbnail, immutable, JPEG). Not synced: records name them
 * by `mediaId`/`thumbId`; devices upload and fetch them via `/api/progress-media/:id`. Own table with
 * its own size limit, quota and housekeeping (`cleanupProgressMedia`).
 */
export const progressMedia = pgTable(
  'progress_media',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    id: text().notNull(),
    mime: text().notNull(),
    bytes: integer().notNull(),
    data: bytea().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

/**
 * Utterances to the assistant: what was said or typed, the device's context, what the model planned
 * and how it ended on the device. The id is the device's `requestId` (unique per user: a repeated
 * request gets `response` again instead of a second paid call). Server only, not synced.
 */
export const assistantTurns = pgTable(
  'assistant_turns',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    id: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    source: text({ enum: ['voice', 'text'] }).notNull(),
    /** Transcript of a recording, or the typed sentence; null while only the audio is there. */
    transcript: text(),
    context: jsonb(),
    ops: jsonb().$type<AssistantOp[]>(),
    question: jsonb().$type<AssistantQuestion>(),
    reply: text(),
    status: text({ enum: ['pending', 'ok', 'failed'] })
      .notNull()
      .default('pending'),
    error: text(),
    /** What the device did with the ops (applied, undone, discarded). */
    outcome: text({ enum: ['applied', 'undone', 'discarded'] }),
    /** The complete answer sent to the device (replayed for a repeated request). */
    response: jsonb().$type<AssistantTurnResult>(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] }), index().on(t.userId, t.createdAt)],
);

/** Recordings of utterances, kept `ASSISTANT_AUDIO_DAYS` (`cleanupAssistantAudio`), then only the text. */
export const assistantAudio = pgTable(
  'assistant_audio',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    turnId: text().notNull(),
    mime: text().notNull(),
    bytes: integer().notNull(),
    data: bytea().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.turnId] }), index().on(t.createdAt)],
);

/** Figure packs a person uploaded (zip as sent); devices keep a copy, the active one is chosen per device. */
export const assistantSkins = pgTable(
  'assistant_skins',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    id: text().notNull(),
    name: text().notNull(),
    bytes: integer().notNull(),
    data: bytea().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

/** Wire table name → Drizzle table. */
export const syncTables = {
  settings: userSettings,
  goals,
  customFoods,
  foodPortions,
  meals,
  diaryMeals,
  foodEntries,
  exerciseTypes,
  exerciseEntries,
  exerciseTemplates,
  weightEntries,
  dayNotes,
  progressPhotos,
  pins,
  planEntries,
  trainingPlans,
  trainingSessions,
  trainingRows,
  trainingChanges,
  shoppingLists,
  shoppingGroups,
  shoppingItems,
  shoppingChecks,
  shoppingPhotos,
} as const;
