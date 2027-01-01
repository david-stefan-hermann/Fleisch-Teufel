/**
 * Local database (IndexedDB via Dexie). One database per user (`ft-user-<id>`) holds the
 * synced tables (mirror of the Postgres tables), the sync outbox and device-only caches.
 * A shared database (`ft-common`) holds the offline BLS catalog, which is the same for everyone.
 *
 * Keep this file free of `@/` aliases: the API test suite imports it to run real
 * device ↔ server sync tests.
 */
import Dexie, {
  type DBCore,
  type EntityTable,
  type PromiseExtended,
  type Table,
  type TransactionMode,
} from 'dexie';
import type { LocalPhoto } from './photos';
import type { LocalProgressMedia } from './progressMedia';
import { shortId } from '@ft/shared';
import type {
  AiAnalysisResult,
  AssistantOp,
  AssistantQuestion,
  SkinManifest,
  AiTypedValues,
  AnySyncRecord,
  CustomExerciseType,
  CustomFood,
  DayNote,
  DiaryMeal,
  ExerciseEntry,
  ExerciseTemplate,
  Food,
  FoodEntry,
  FoodPortion,
  Goal,
  Meal,
  Pin,
  PlanEntry,
  Portion,
  ProgressPhoto,
  SessionRow,
  Settings,
  ShoppingCheck,
  ShoppingGroup,
  ShoppingItem,
  ShoppingList,
  ShoppingPhoto,
  SyncTable,
  TrainingChange,
  TrainingPlan,
  TrainingSession,
  WeightEntry,
} from '@ft/shared';

export interface OutboxItem {
  /** `${table}:${id}` */
  key: string;
  table: SyncTable;
  id: string;
  /** Version of the record when it was queued; cleared only if unchanged after the push. */
  updatedAt: number;
}

export interface CachedFood extends Food {
  /** Last time the food was opened/logged on this device (for "Kürzlich"). */
  lastUsedAt: number;
}

export interface AiQueueItem {
  localId?: number;
  createdAt: number;
  date: string;
  meal: number;
  /**
   * The meal of the day picked when the analysis was queued. Null or missing: found through `meal`,
   * like an entry without a meal of its own (also every item queued by an older app version).
   */
  diaryMealId?: string | null;
  /**
   * Name, time and index of the meal `diaryMealId` begins, fixed when the analysis was queued. The
   * first entry written into that meal creates its record from these.
   */
  newMeal?: { name: string; eatenAt: number; slot: number };
  text: string;
  /**
   * Legacy (app versions before Dexie v4): the photo inline as Blob. New items keep their photos in
   * `aiPhotos`; `migrateLegacyImages` moves old ones over. See `AiPhoto`.
   */
  image?: Blob;
  /** pending → (analyzing) → done | failed; removed once saved to the diary or discarded. */
  status: 'pending' | 'analyzing' | 'done' | 'failed';
  error?: string;
  result?: AiAnalysisResult;
  /** Review state of a done analysis (rows edited/added by the user), kept across navigation. */
  draft?: AiDraft;
  /**
   * The first analysis had to wait for a connection, or the person left the photo page while it ran
   * (`leaveAnalysis`). Such an item shows as a placeholder row in the diary and is logged by itself
   * once analysed (`logDeferred`), without a review.
   */
  deferred?: boolean;
  /**
   * `aiPhotos` ids that went into the current result. Photos added in the review after it are not in
   * it (marked "Neu" until ↻). Missing on items from older app versions: then all count as analysed.
   */
  analyzedPhotoIds?: number[];
  /**
   * "Eingeben" with a text: the meal was described in `text`, there are no photos (unless
   * some were added in the review later). Analysed with the same call, without images.
   */
  textOnly?: boolean;
  /**
   * Calories and macros the person typed next to the description ("Eingeben"): sent with every
   * analysis of this item as a clue for the amounts. The review shows what the AI found.
   */
  typed?: AiTypedValues;
  /**
   * Idempotency key of the analysis request (uuidv7, not `localId`, which repeats across devices):
   * the server answers a repeated request with the stored result instead of a second paid call. Kept
   * by "Wiederholen" and after a lost connection, new for every ↻.
   */
  requestId?: string;
  /**
   * Diary entries these photos replace (the assistant's "ich hab Fotos davon" for an entry already
   * logged): soft-deleted in the transaction that logs the analysis, never before.
   */
  replaces?: string[];
}

/** One ingredient while reviewing an analysis. `confidence` is null for rows the user added. */
export interface AiDraftRow {
  key: string;
  name: string;
  grams: number | null;
  confidence: 'low' | 'medium' | 'high' | null;
  candidates: Food[];
  foodId: string | null;
  /**
   * Unit chosen in the amount editor (e.g. "1 EL"); null or missing counts grams. `grams` stays the
   * amount either way; logging stores the portion with its count.
   */
  portion?: Portion | null;
}

export interface AiDraft {
  rows: AiDraftRow[];
  meal: number;
  /** The meal picked in the review (`new`: the next one of the day); missing: the one of the queue item. */
  diaryMealId?: string | null;
  /** With `diaryMealId: 'new'`: the name picked for the new meal; missing or null: the automatic one. */
  newMealName?: string | null;
  /** Name of the group or meal; prefilled from the analysis, changed in the save dialog. */
  mealName: string;
  /** Set once the review was saved as a meal ("Als Meal speichern"); logging then attaches to it. */
  savedMealId?: string | null;
  /**
   * Row whose food the person is looking up right now ("Selbst suchen"): the food picked in the
   * search replaces this row's food instead of becoming a new row.
   */
  searchRowKey?: string | null;
}

/**
 * Photo of an AI queue item, as bytes in its own table. Two WebKit pitfalls made inline Blobs
 * unreliable: IndexedDB Blobs are file-backed, and a Blob object read earlier becomes unreadable
 * once its record is written again (`WebKitBlobResource error 1`). The queue item is rewritten on
 * every status change and review edit, so the photo lives apart from it, as an ArrayBuffer (always
 * copied on read, never a file reference).
 */
export interface AiImage {
  /** Same key as the queue item. */
  localId: number;
  bytes: ArrayBuffer;
  type: string;
}

/**
 * One photo of an AI queue item (Dexie v5): an analysis takes several (plates, courses, a label).
 * Bytes like `AiImage`, ordered by `id`. Replaces `aiImages`, whose rows `migrateLegacyImages` moves here.
 */
export interface AiPhoto {
  id?: number;
  /** The queue item it belongs to. */
  localId: number;
  bytes: ArrayBuffer;
  type: string;
  createdAt: number;
}

/** One record a save wrote: as it was before (null: it did not exist) and as the save left it. */
export interface RecordChange {
  table: SyncTable;
  prev: AnySyncRecord | null;
  record: AnySyncRecord;
}

/** Everything one save wrote (`trackChange` in `write.ts`), for `undoChange`. */
export type Change = RecordChange[];

/**
 * One undo step (`runUndo` in `undo.ts`), serializable (it is kept on the assistant's turn, so "Rückgängig"
 * works from the toast and from the history). `change` puts back what the records of a save were, unless they
 * changed since; the assistant writes only this one. The others do not look for newer changes: `delete` removes
 * records that were created, `restore` brings back deleted ones, `patch` puts back field values. They serve the
 * shopping lists and turns stored before `change` existed.
 */
export type UndoStep =
  | { kind: 'change'; records: Change }
  | { kind: 'delete'; table: SyncTable; ids: string[] }
  | { kind: 'restore'; table: SyncTable; ids: string[] }
  | { kind: 'patch'; table: SyncTable; id: string; fields: Record<string, unknown> };

/** What one operation did, for the toast and the history. */
export interface AppliedOp {
  kind: AssistantOp['kind'];
  /** "Mittagessen: Magerquark, Banane" */
  text: string;
  /** History line: "Mittagessen: Magerquark, 200 g · Banane, 1 Stück (120 g)". */
  detail?: string;
  kcal?: number;
  /** Some amounts were assumed by the model ("geschätzt"). */
  guessed?: boolean;
  /**
   * Day and meal it wrote to (the next utterance's follow-ups go there). Turns stored before meals
   * had ids have neither `diaryMealId` nor `name`.
   */
  target?: { date: string; meal: number; diaryMealId?: string | null; name?: string };
  /** New or changed diary entries (the diary scrolls to them). */
  entryIds?: string[];
}

/**
 * One utterance to the assistant on this device (Dexie v6). A recording waits here as bytes until
 * it is sent (offline: `waiting`); afterwards the turn keeps what the server answered and what the
 * device did with it (undo steps, summary). Device only; the server keeps its own log.
 */
export interface AssistantTurn {
  localId?: number;
  /** Idempotency key of the request (uuidv7), also the server's turn id. */
  requestId: string;
  createdAt: number;
  source: 'voice' | 'text';
  /** The recording while it waits (dropped once the server has it). */
  audio?: ArrayBuffer;
  audioType?: string;
  durationMs?: number;
  /** A typed sentence, or the text the recording was edited to. */
  text?: string;
  /** The day the diary showed when the person spoke. */
  shownDate: string;
  /** The shopping list that was on screen when the person spoke. */
  shownListId?: string;
  status: 'waiting' | 'sending' | 'asking' | 'done' | 'failed' | 'discarded';
  /** Sent later than spoken (it waited for a connection): no open microphone, the camera asks first. */
  late?: boolean;
  /** The turn whose question this utterance answers. */
  answersTo?: number;
  transcript?: string;
  ops?: AssistantOp[];
  question?: AssistantQuestion | null;
  reply?: string | null;
  applied?: AppliedOp[];
  /** Operations whose records this device does not have (left out). */
  skipped?: number;
  undo?: UndoStep[];
  undoneAt?: number;
  error?: string;
}

/** An uploaded figure pack (copy of the account's zip, unpacked). */
export interface AssistantSkin {
  id: string;
  name: string;
  manifest: SkinManifest;
  /** Picture files by name. */
  images: Record<string, { bytes: ArrayBuffer; type: string }>;
  /** Width of the rest picture in pixels (pixel art is drawn at whole device pixels from it). */
  width: number;
  bytes: number;
  createdAt: number;
}

export interface KvItem {
  key: string;
  value: unknown;
}

/**
 * A shopping entry as stored: `gone` says on this device only whether it is deleted (IndexedDB cannot index
 * `deleted`). Deleted entries stay for good, for the sync, and become far more than those a list shows; with
 * this index they need not be read. An app version before v11 writes entries without it: a missing mark means
 * nothing, readers have to notice it (`livingItems` in `shopping.ts`), never leave the entry out.
 */
type StoredShoppingItem = ShoppingItem & { gone?: 0 | 1 };

const markGone = (item: StoredShoppingItem): StoredShoppingItem => ({
  ...item,
  gone: item.deleted ? 1 : 0,
});

/** Sets `gone` with every write of an entry, whoever writes it (the app, a pull, a backup). */
const markEntries = (core: DBCore): DBCore => ({
  ...core,
  table: (name) => {
    const table = core.table(name);
    if (name !== 'shoppingItems') return table;
    return {
      ...table,
      mutate: (req) =>
        table.mutate(
          req.type === 'add' || req.type === 'put'
            ? { ...req, values: (req.values as StoredShoppingItem[]).map(markGone) }
            : req,
        ),
    };
  },
});

/** Gives the entries without a right mark theirs. No record changes for the sync, nothing is queued. */
export const markStoredEntries = (items: Table<StoredShoppingItem, string>): PromiseExtended<number> =>
  items
    .filter((i) => i.gone !== (i.deleted ? 1 : 0))
    .modify((i) => {
      i.gone = i.deleted ? 1 : 0;
    });

const DEVICE_KEY = 'sync.device';

export class UserDb extends Dexie {
  settings!: EntityTable<Settings, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  customFoods!: EntityTable<CustomFood, 'id'>;
  foodPortions!: EntityTable<FoodPortion, 'id'>;
  meals!: EntityTable<Meal, 'id'>;
  diaryMeals!: EntityTable<DiaryMeal, 'id'>;
  foodEntries!: EntityTable<FoodEntry, 'id'>;
  exerciseTypes!: EntityTable<CustomExerciseType, 'id'>;
  exerciseEntries!: EntityTable<ExerciseEntry, 'id'>;
  exerciseTemplates!: EntityTable<ExerciseTemplate, 'id'>;
  weightEntries!: EntityTable<WeightEntry, 'id'>;
  dayNotes!: EntityTable<DayNote, 'id'>;
  progressPhotos!: EntityTable<ProgressPhoto, 'id'>;
  pins!: EntityTable<Pin, 'id'>;
  planEntries!: EntityTable<PlanEntry, 'id'>;
  trainingPlans!: EntityTable<TrainingPlan, 'id'>;
  trainingSessions!: EntityTable<TrainingSession, 'id'>;
  trainingRows!: EntityTable<SessionRow, 'id'>;
  trainingChanges!: EntityTable<TrainingChange, 'id'>;
  shoppingLists!: EntityTable<ShoppingList, 'id'>;
  shoppingGroups!: EntityTable<ShoppingGroup, 'id'>;
  shoppingItems!: EntityTable<ShoppingItem, 'id'>;
  shoppingChecks!: EntityTable<ShoppingCheck, 'id'>;
  shoppingPhotos!: EntityTable<ShoppingPhoto, 'id'>;
  outbox!: EntityTable<OutboxItem, 'key'>;
  foodCache!: EntityTable<CachedFood, 'id'>;
  aiQueue!: EntityTable<AiQueueItem, 'localId'>;
  kv!: EntityTable<KvItem, 'key'>;
  photos!: EntityTable<LocalPhoto, 'id'>;
  aiImages!: EntityTable<AiImage, 'localId'>;
  aiPhotos!: EntityTable<AiPhoto, 'id'>;
  assistantTurns!: EntityTable<AssistantTurn, 'localId'>;
  assistantSkins!: EntityTable<AssistantSkin, 'id'>;
  progressMedia!: EntityTable<LocalProgressMedia, 'id'>;

  /**
   * Server clock minus this device's clock (ms), measured by the sync engine. Local versions are
   * stamped with `Date.now() + clockOffset`, so a device whose clock is set wrong neither wins every
   * conflict (ahead) nor loses every one (behind). 0 until the first server answer.
   */
  clockOffset = 0;

  /**
   * Random id of this database, the `device` of the stamps (`stampTraining`). Kept in `kv`, not in the backup. Read
   * before the first query goes through, so no write can come without it.
   */
  device = shortId(8);

  /** Per stored version of a day's note (`noteKey`): the version its text was entered under (`noteEntered`). */
  readonly noteEntries = new Map<string, number>();

  constructor(name: string, options?: ConstructorParameters<typeof Dexie>[1]) {
    super(name, options);
    this.version(1).stores({
      settings: 'id',
      goals: 'id, validFrom',
      customFoods: 'id, barcode',
      foodPortions: 'id, foodId',
      meals: 'id, name',
      foodEntries: 'id, date, [date+meal], foodId, loggedAt',
      exerciseTypes: 'id',
      exerciseEntries: 'id, date',
      weightEntries: 'id, date',
      dayNotes: 'id, date',
      outbox: 'key, table',
      foodCache: 'id, sourceId, lastUsedAt',
      aiQueue: '++localId, createdAt',
      kv: 'key',
    });
    // v2: saved trainings. New fields (exerciseEntries.note, foodEntries.groupId) are not indexed.
    this.version(2).stores({ exerciseTemplates: 'id, name' });
    // v3: meal photos (device copy + upload state). AiQueueItem.draft needs no index.
    this.version(3).stores({ photos: 'id, uploaded' });
    // v4: AI queue photos as bytes in their own table (see `AiImage`). No `.upgrade()`: reading a Blob
    // needs a non-IndexedDB promise, which would end the upgrade transaction; `migrateLegacyImages`
    // moves old queue photos at runtime instead. Meal photos keep their table (`bytes` needs no index).
    this.version(4).stores({ aiImages: 'localId' });
    // v5: several photos per AI queue item. `aiImages` stays declared: its rows are moved over at runtime
    // (`migrateLegacyImages`, same reason as v4 for no `.upgrade()`), then it stays empty.
    this.version(5).stores({ aiPhotos: '++id, localId' });
    // v6: the assistant's utterances (device log, waiting recordings, undo) and uploaded figures.
    this.version(6).stores({ assistantTurns: '++localId, createdAt, status', assistantSkins: 'id' });
    // v7: the meals of a day. `foodEntries.diaryMealId` needs no index, a day is read by `date`.
    this.version(7).stores({ diaryMeals: 'id, date' });
    // v8: progress photos (synced) and their media on this device (bytes, upload state).
    this.version(8).stores({ progressPhotos: 'id, date', progressMedia: 'id, uploaded, photoId' });
    // v9: pins (synced, one record per pinned food, meal or sport; `db/pins.ts`). `exerciseTemplates.photoId`
    // needs no index.
    this.version(9).stores({ pins: 'id, kind' });
    // v10: shopping lists (synced, `db/shopping.ts`). New tables only, nothing stored is touched.
    this.version(10).stores({
      shoppingLists: 'id',
      shoppingGroups: 'id, listId',
      shoppingItems: 'id, listId',
      shoppingChecks: 'id',
      shoppingPhotos: 'id, itemId, photoId',
    });
    // v11: the living entries of a list (`StoredShoppingItem`) and its last position, without reading the
    // deleted ones.
    this.version(11)
      .stores({ shoppingItems: 'id, listId, gone, [listId+gone], [listId+position]' })
      .upgrade((tx) => markStoredEntries(tx.table('shoppingItems')));
    // v12: the week plan (synced, `db/plan.ts`). `shoppingItems.origin` needs no index.
    this.version(12).stores({ planEntries: 'id, date' });
    // v13: training plans (synced). The rows of a session are read through `sessionId`, never the whole table.
    this.version(13).stores({
      trainingPlans: 'id',
      trainingSessions: 'id, planId, state',
      trainingRows: 'id, sessionId',
      trainingChanges: 'id, sessionId',
    });
    // A transaction that writes `exerciseEntries` may write the training session of the entry, too (`writeRecord`): its tables
    // come along here, so no caller can forget them.
    const begin = this.transaction as (mode: TransactionMode, tables: unknown[], scope: unknown) => unknown;
    const transaction = (mode: TransactionMode, ...rest: unknown[]) => {
      const scope = rest.pop();
      const tables = rest.flat() as (Table | string)[];
      const writesEntries =
        mode.startsWith('rw') &&
        tables.some((t) => (typeof t === 'string' ? t : t.name) === 'exerciseEntries');
      const along = writesEntries ? [this.trainingSessions, this.trainingChanges, this.outbox] : [];
      return begin.call(this, mode, [...tables, ...along], scope);
    };
    Object.assign(this, { transaction });
    // Every opening, also after the browser closed the database.
    this.on('ready', () => this.readDevice(), true);
    this.use({ stack: 'dbcore', name: 'markEntries', create: markEntries });
    // Nobody sees the mark: a record goes to the server and into a backup as it came.
    this.shoppingItems.hook('reading', (item: StoredShoppingItem | undefined) => {
      if (item?.gone === undefined) return item;
      const { gone: _, ...record } = item;
      return record;
    });
    // Every write of a day's note passes here, one of the sync too.
    this.dayNotes.hook('updating', (mods, _key, before: DayNote) => {
      const { updatedAt = before.updatedAt, ...changed } = mods as Partial<DayNote>;
      // The same content under a newer version: entered again. Under an older one: the sync took the server's time.
      const again = Object.keys(changed).length === 0 && updatedAt > before.updatedAt;
      const entered = 'note' in changed || again ? updatedAt : noteEntered(this, before);
      this.noteEntries.set(noteKey({ id: before.id, updatedAt }), entered);
    });
  }

  /** Two tabs at once: the one that comes second takes the id of the first. */
  private async readDevice(): Promise<void> {
    const stored = async () => (await this.kv.get(DEVICE_KEY))?.value as string | undefined;
    try {
      const known = await stored();
      if (known) this.device = known;
      else await this.kv.add({ key: DEVICE_KEY, value: this.device });
    } catch {
      // Another tab was faster. Or the storage refuses: then the id lasts until the next start, which costs
      // nothing but an entry in `seen`, and is no reason to keep the whole app from opening.
      this.device = (await stored().catch(() => undefined)) ?? this.device;
    }
  }

  syncTable(name: SyncTable): Table<AnySyncRecord, string> {
    return this.table(name) as unknown as Table<AnySyncRecord, string>;
  }
}

const noteKey = ({ id, updatedAt }: Pick<DayNote, 'id' | 'updatedAt'>) => `${id}:${updatedAt}`;

/**
 * The version under which the text of this day's note was entered: closing or reopening the day keeps it, the same
 * text entered again does not. In memory, for undo; a version this tab did not see written counts as entered.
 */
export const noteEntered = (db: UserDb, note: Pick<DayNote, 'id' | 'updatedAt'>): number =>
  db.noteEntries.get(noteKey(note)) ?? note.updatedAt;

export interface BlsRow {
  id: string;
  row: unknown[];
}

export class CommonDb extends Dexie {
  bls!: EntityTable<BlsRow, 'id'>;
  kv!: EntityTable<KvItem, 'key'>;

  constructor(options?: ConstructorParameters<typeof Dexie>[1]) {
    super('ft-common', options);
    this.version(1).stores({ bls: 'id', kv: 'key' });
  }
}

export const userDbName = (userId: string) => `ft-user-${userId}`;
