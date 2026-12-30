/**
 * Pins: the one place that writes them (`docs/plans/2026-12-anpinnen-wischen-suche.md`, "Data").
 *
 * - Foods, saved meals and sports are records of the synced table `pins` (fixed id `pinId(kind, ref)`):
 *   pinning saves the record, unpinning deletes it (a tombstone), pinning again revives the same id.
 * - A saved training is pinned through its own field `exerciseTemplates.pinned` (`true` / `null`), which
 *   older app versions read and write; nothing goes into `pins` for it.
 * - A row whose thing does not exist yet (a quick entry, an AI estimate, a photo group without saved meal,
 *   a package whose saved training was deleted) resolves to a `PinSource`; `pinCreating` saves the thing
 *   silently in one transaction, attaches the row to it and pins it. Unpinning never deletes it again.
 *
 * Every row kind has a pure resolver here (`…Pin`), returning a `PinTarget`, a `PinSource` or null (the
 * rows that neither copy nor pin: steps, pending analyses, bolus).
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  ESTIMATED_BRAND,
  ESTIMATED_ID_PREFIX,
  get,
  groupPicture,
  isStepsEntry,
  N,
  pinId,
  QUICK_ENTRY_DEFAULT_NAMES,
  quickEntryTitle,
  searchKey,
  packageIdOf,
  uuidv7,
  type CustomFood,
  type ExerciseEntry,
  type ExerciseTemplate,
  type Food,
  type FoodEntry,
  type Meal,
  type MealItem,
  type NutrientMap,
  type Pin,
  type PinKind,
  type PinTarget,
} from '@ft/shared';
import { currentDraft } from './aiDraft';
import type { AiDraftRow, UserDb } from './dexie';
import { entriesToMealItems, QUICK_FOOD_PORTION } from './entries';
import { followGroupDraft, groupEntries, groupVersion } from './groupDraft';
import { followTrainingDraft } from './trainingDraft';
import { followTrainingGroupDraft, trainingGroupEntries } from './trainingGroupDraft';
import { followTrainingLogDrafts } from './trainingLogDraft';
import { deleteRecord, patchRecord, purgedFields, restoreRecord, saveRecord } from './write';

export type { PinTarget } from '@ft/shared';

// ---------------------------------------------------------------- sources

/** A photo group without a live saved meal: pinning restores its deleted meal or saves a new one. */
export interface GroupPinSource {
  create: 'meal';
  from: 'group';
  /** The row's title (the group's name). */
  name: string;
  groupId: string;
  date: string;
}

/** A quick entry: pinning makes an own food of it (or reuses an equal one) and attaches the entry. */
export interface QuickPinSource {
  create: 'food';
  from: 'quick';
  name: string;
  entryId: string;
}

/**
 * An AI estimate (no food id, values per 100 g): pinning makes an own food of it (or reuses an equal one).
 * `entryId` is the diary entry that gets attached; null for an ingredient that is no entry (a saved meal's).
 */
export interface EstimatePinSource {
  create: 'food';
  from: 'estimate';
  name: string;
  entryId: string | null;
  item: MealItem;
}

/** An estimated candidate of the AI review (`est:…`): its own food replaces the candidate in the row. */
export interface ReviewPinSource {
  create: 'food';
  from: 'review';
  name: string;
  localId: number;
  rowKey: string;
  food: Food;
}

/** A single training or a package whose saved training was deleted (or never reached this device). */
export interface TrainingPinSource {
  create: 'training';
  from: 'entries';
  /** The row's title (the saved training's last known name). */
  name: string;
  entryIds: string[];
  /** The saved training the entries name, null when they name none. */
  templateId: string | null;
}

export type PinSource =
  GroupPinSource | QuickPinSource | EstimatePinSource | ReviewPinSource | TrainingPinSource;

export const isPinSource = (x: PinTarget | PinSource): x is PinSource => 'create' in x;

// ---------------------------------------------------------------- index

/** Key of a target in a `PinIndex`. */
export const pinKey = (t: Pick<PinTarget, 'kind' | 'ref'>) => `${t.kind}:${t.ref}`;

/** What is pinned on this device right now: live pins plus pinned saved trainings. */
export interface PinIndex {
  isPinned(t: Pick<PinTarget, 'kind' | 'ref'>): boolean;
  /** `pinKey` of every pinned thing. */
  keys: ReadonlySet<string>;
  /** The live pin records (food, meal, sport), e.g. a catalog product this device has not fetched yet. */
  pins: readonly Pin[];
}

export function pinIndexOf(pins: readonly Pin[], templates: readonly ExerciseTemplate[]): PinIndex {
  const live = pins.filter((p) => !p.deleted);
  const keys = new Set(live.map((p) => pinKey(p)));
  for (const t of templates)
    if (!t.deleted && t.pinned === true) keys.add(pinKey({ kind: 'training', ref: t.id }));
  return { isPinned: (t) => keys.has(pinKey(t)), keys, pins: live };
}

/** Reads the index (inside a `useLiveQuery`, once per page or card). */
export async function readPinIndex(db: UserDb): Promise<PinIndex> {
  const [pins, templates] = await Promise.all([db.pins.toArray(), db.exerciseTemplates.toArray()]);
  return pinIndexOf(pins, templates);
}

// ---------------------------------------------------------------- writing

/**
 * Pins or unpins a target. A saved training patches its field; the others write or delete their pin
 * record. `food` (the row's food) puts a catalog product into `foodCache`, so the pinned row shows on
 * this device without the server.
 */
export async function setPinned(db: UserDb, target: PinTarget, on: boolean, food?: Food): Promise<void> {
  if (target.kind === 'training') {
    await patchTemplatePin(db, target.ref, { pinned: on ? true : null });
    return;
  }
  const kind: PinKind = target.kind;
  const id = pinId(kind, target.ref);
  await db.transaction('rw', [db.pins, db.outbox, db.foodCache], async () => {
    if (!on) {
      const prev = await db.pins.get(id);
      if (prev && !prev.deleted) await deleteRecord(db, 'pins', id);
      return;
    }
    await saveRecord(db, 'pins', { id, kind, ref: target.ref, name: pinName(target.name) });
    if (food && food.id === target.ref && food.source === 'off') {
      const cached = await db.foodCache.get(food.id);
      await db.foodCache.put({ ...food, lastUsedAt: cached?.lastUsedAt ?? 0 });
    }
  });
}

const pinName = (name: string) => name.trim().slice(0, 200) || '?';

/**
 * Every pin write on a saved training (pin, unpin, restore and pin, and their undo): patches the record
 * and lets an open editor draft of it and what is changed while logging it follow in the same transaction
 * (`followTrainingDraft`, `followTrainingLogDrafts`), so pinning on their pages or on a list never turns a draft
 * stale.
 */
async function patchTemplatePin(
  db: UserDb,
  id: string,
  patch: Partial<Pick<ExerciseTemplate, 'pinned' | 'deleted'>>,
): Promise<void> {
  await db.transaction('rw', [db.exerciseTemplates, db.outbox, db.kv], async () => {
    const before = (await db.exerciseTemplates.get(id))?.updatedAt;
    const next = await patchRecord(db, 'exerciseTemplates', id, patch);
    if (!next || before === undefined) return;
    await followTrainingDraft(db, id, before, next.updatedAt);
    await followTrainingLogDrafts(db, id, before, next.updatedAt);
  });
}

export interface PinCreated {
  /** What got pinned; its `name` is the pinned thing's name (for the toast). */
  target: PinTarget;
  /** `created` a new record, `restored` a deleted one from the trash, `reused` an existing equal one. */
  outcome: 'created' | 'restored' | 'reused';
  /** Removes the pin and the creation together (the entries get their old fields back). */
  undo: () => Promise<void>;
}

/** Name of an own food made from a quick entry: its diary title, or "Schnelleingabe 450 kcal" without text. */
export function quickFoodName(entry: Pick<FoodEntry, 'name' | 'note' | 'nutrients'>): string {
  const title = entry.note ? quickEntryTitle(entry.note) : entry.name;
  if (!QUICK_ENTRY_DEFAULT_NAMES.includes(title)) return title;
  const kcal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(
    get(entry.nutrients, N.kcal),
  );
  return `Schnelleingabe ${kcal} kcal`;
}

/** Equal values per 100 g (each to 0.01; a missing value counts as 0). */
function sameValues(a: NutrientMap, b: NutrientMap): boolean {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    if (Math.abs((a[k] ?? 0) - (b[k] ?? 0)) >= 0.01) return false;
  return true;
}

/** A live own food with the same folded name and equal values, to pin instead of a twin (D18). */
async function equalOwnFood(db: UserDb, name: string, per100: NutrientMap): Promise<CustomFood | undefined> {
  const key = searchKey(name);
  return db.customFoods
    .filter((c) => !c.deleted && searchKey(c.name) === key && sameValues(c.nutrients, per100))
    .first();
}

/** The own food a `Food` of the catalog shape stands for (as `customToFood` maps it back). */
function ownFoodAsFood(c: CustomFood): Food {
  return {
    id: c.id,
    source: 'custom',
    sourceId: c.barcode,
    name: c.name,
    nameEn: null,
    brand: c.brand,
    group: 'Eigene Lebensmittel',
    unit: c.unit,
    nutrients: c.nutrients,
    portions: c.portions,
    imageUrl: null,
  };
}

/** Undo steps collected while writing, run in reverse in one transaction. */
type Step = () => Promise<unknown>;

/**
 * Pins a row whose thing does not exist yet: creates (or restores, or reuses) it, attaches the row's
 * entries to it and pins it, all in one transaction ("Pinning what does not exist yet").
 */
export async function pinCreating(db: UserDb, source: PinSource): Promise<PinCreated> {
  const tables = [
    db.pins,
    db.outbox,
    db.meals,
    db.foodEntries,
    db.customFoods,
    db.exerciseTemplates,
    db.exerciseEntries,
    db.aiQueue,
    db.foodCache,
    // An open draft of a diary group follows the attachment (`followGroupDraft`).
    db.kv,
  ];
  const undoSteps: Step[] = [];
  const result = await db.transaction('rw', tables, async () => {
    switch (source.from) {
      case 'group':
        return pinGroup(db, source, undoSteps);
      case 'quick':
      case 'estimate':
      case 'review':
        return pinOwnFood(db, source, undoSteps);
      case 'entries':
        return pinTraining(db, source, undoSteps);
    }
  });
  return {
    ...result,
    undo: () =>
      db.transaction('rw', tables, async () => {
        for (const step of [...undoSteps].reverse()) await step();
      }),
  };
}

/** Saves the pin record and its undo (which deletes it again, unless it was pinned before). */
async function writePin(db: UserDb, target: PinTarget, undo: Step[]): Promise<void> {
  const prev = target.kind === 'training' ? undefined : await db.pins.get(pinId(target.kind, target.ref));
  const was = !!prev && !prev.deleted;
  await setPinned(db, target, true);
  if (!was) undo.push(() => setPinned(db, target, false));
}

/**
 * Attaches entries of one diary group (`attach` writes them and pushes their undo steps) so that an
 * open draft of that group follows, now and on undo (`followGroupDraft`): the draft takes the fields
 * each entry got (`fields`, by entry id; back to `restore` on undo) and keeps its base. Undo steps run
 * in reverse, so the version before the undo is read first and the draft follows last.
 */
async function attachInGroup(
  db: UserDb,
  group: { groupId: string; date: string },
  undo: Step[],
  fields: ReadonlyMap<string, Partial<MealItem>>,
  restore: ReadonlyMap<string, Partial<MealItem>>,
  attach: () => Promise<void>,
): Promise<void> {
  const { groupId, date } = group;
  let undoBefore = '';
  undo.push(() => followGroupDraft(db, groupId, date, undoBefore, restore));
  const before = groupVersion(await groupEntries(db, groupId, date));
  await attach();
  await followGroupDraft(db, groupId, date, before, fields);
  undo.push(async () => {
    undoBefore = groupVersion(await groupEntries(db, groupId, date));
  });
}

/** Purges a record this pin created, so it never shows in the trash. */
const unCreate = (db: UserDb, table: 'meals' | 'exerciseTemplates' | 'customFoods', id: string) => () =>
  patchRecord(db, table, id, { deleted: true, ...purgedFields(db, table) } as never);

/**
 * The same for an own food, whose content that takes away for good: one that was changed since, or that something
 * else was logged with, is the person's by now and goes into the trash like any other.
 */
const unCreateFood =
  (db: UserDb, { id, updatedAt }: CustomFood) =>
  async () => {
    const now = await db.customFoods.get(id);
    const used = await db.foodEntries
      .where('foodId')
      .equals(id)
      .filter((e) => !e.deleted)
      .count();
    if (now?.updatedAt === updatedAt && used === 0) await unCreate(db, 'customFoods', id)();
    else await deleteRecord(db, 'customFoods', id);
  };

async function pinGroup(db: UserDb, source: GroupPinSource, undo: Step[]): Promise<Omit<PinCreated, 'undo'>> {
  const entries = (await db.foodEntries.where('date').equals(source.date).toArray())
    .filter((e) => e.groupId === source.groupId && !e.deleted)
    .sort((a, b) => a.loggedAt - b.loggedAt);
  const first = entries[0];
  if (!first) throw new Error('The group is gone');
  const old = first.mealId ? await db.meals.get(first.mealId) : undefined;
  if (old && !old.deleted) {
    // Saved meanwhile (another device): only the pin.
    const target: PinTarget = { kind: 'meal', ref: old.id, name: old.name };
    await writePin(db, target, undo);
    return { target, outcome: 'reused' };
  }
  if (old && !old.purgedAt) {
    // Restore rather than recreate: the entries already name it.
    await restoreRecord(db, 'meals', old.id);
    undo.push(() => deleteRecord(db, 'meals', old.id));
    const target: PinTarget = { kind: 'meal', ref: old.id, name: old.name };
    await writePin(db, target, undo);
    return { target, outcome: 'restored' };
  }
  const name = (first.groupName?.trim() || source.name).slice(0, 120);
  const id = uuidv7();
  // The group keeps the photos it shows as its own (none stays none; without a list its purged meal's):
  // the new meal takes the first, its later photo never reaches the group.
  const photoIds = groupPicture(first, old).ids;
  await saveRecord(db, 'meals', {
    id,
    name,
    items: entriesToMealItems(entries),
    photoId: photoIds[0] ?? null,
    cookedGrams: null,
  });
  undo.push(unCreate(db, 'meals', id));
  // The draft's items hold no meal fields: it only keeps its base.
  await attachInGroup(db, source, undo, new Map(), new Map(), async () => {
    for (const e of entries) {
      const before = {
        mealId: e.mealId,
        groupName: e.groupName,
        photoId: e.photoId,
        photoIds: e.photoIds ?? null,
      };
      // A name equal to the meal's is no own name: the row follows the meal (as "Als Meal speichern").
      await patchRecord(db, 'foodEntries', e.id, {
        mealId: id,
        groupName: e.groupName && e.groupName.trim() !== name ? e.groupName : null,
        photoId: photoIds[0] ?? null,
        photoIds,
      });
      undo.push(() => patchRecord(db, 'foodEntries', e.id, before));
    }
  });
  const target: PinTarget = { kind: 'meal', ref: id, name };
  await writePin(db, target, undo);
  return { target, outcome: 'created' };
}

async function pinOwnFood(
  db: UserDb,
  source: QuickPinSource | EstimatePinSource | ReviewPinSource,
  undo: Step[],
): Promise<Omit<PinCreated, 'undo'>> {
  // What the own food would be.
  let entry: FoodEntry | undefined;
  let spec: Pick<CustomFood, 'name' | 'brand' | 'unit' | 'nutrients' | 'portions'>;
  if (source.from === 'quick') {
    entry = await db.foodEntries.get(source.entryId);
    if (!entry || entry.deleted) throw new Error('The entry is gone');
    spec = {
      name: quickFoodName(entry),
      brand: null,
      unit: 'g',
      nutrients: entry.nutrients,
      portions: [{ ...QUICK_FOOD_PORTION }],
    };
  } else if (source.from === 'estimate') {
    entry = source.entryId ? await db.foodEntries.get(source.entryId) : undefined;
    if (source.entryId && (!entry || entry.deleted)) throw new Error('The entry is gone');
    const item = entry ?? source.item;
    if (!item.per100) throw new Error('An estimate needs values per 100 g');
    spec = { name: item.name, brand: ESTIMATED_BRAND, unit: 'g', nutrients: item.per100, portions: [] };
  } else {
    spec = {
      name: source.food.name,
      brand: ESTIMATED_BRAND,
      unit: source.food.unit,
      nutrients: source.food.nutrients,
      portions: [],
    };
  }
  spec.name = spec.name.trim().slice(0, 200);

  let food = await equalOwnFood(db, spec.name, spec.nutrients);
  const outcome: PinCreated['outcome'] = food ? 'reused' : 'created';
  if (!food) {
    const id = uuidv7();
    food = await saveRecord(db, 'customFoods', { id, barcode: null, ...spec });
    undo.push(unCreateFood(db, food));
  }
  const foodId = food.id;

  // Attach the row.
  if (entry) {
    const e = entry;
    const before = {
      foodId: e.foodId,
      source: e.source,
      name: e.name,
      grams: e.grams,
      portionLabel: e.portionLabel,
      portionGrams: e.portionGrams,
      quantity: e.quantity,
      per100: e.per100,
    };
    const patch: Partial<MealItem> =
      source.from === 'quick'
        ? {
            foodId,
            source: 'custom',
            name: food.name,
            grams: QUICK_FOOD_PORTION.grams,
            portionLabel: QUICK_FOOD_PORTION.label,
            portionGrams: QUICK_FOOD_PORTION.grams,
            quantity: 1,
            per100: e.nutrients,
          }
        : { foodId, source: 'custom' };
    const write = async () => {
      await patchRecord(db, 'foodEntries', e.id, patch);
      undo.push(() => patchRecord(db, 'foodEntries', e.id, before));
    };
    // An entry of a diary group: an open draft of the group takes the food over (never `foodId: null` back).
    if (e.groupId)
      await attachInGroup(
        db,
        { groupId: e.groupId, date: e.date },
        undo,
        new Map([[e.id, patch]]),
        new Map([[e.id, before]]),
        write,
      );
    else await write();
  }
  if (source.from === 'review') {
    const own = ownFoodAsFood(food);
    const swap = (row: AiDraftRow): AiDraftRow => ({
      ...row,
      candidates: row.candidates.map((c) => (c.id === source.food.id ? own : c)),
      foodId: row.foodId === source.food.id ? own.id : row.foodId,
    });
    const back = (row: AiDraftRow): AiDraftRow => ({
      ...row,
      candidates: row.candidates.map((c) => (c.id === own.id ? source.food : c)),
      foodId: row.foodId === own.id ? source.food.id : row.foodId,
    });
    const rewrite = async (change: (row: AiDraftRow) => AiDraftRow) => {
      const item = await db.aiQueue.get(source.localId);
      if (!item?.result) return;
      const draft = currentDraft(item);
      await db.aiQueue.update(source.localId, {
        draft: { ...draft, rows: draft.rows.map((r) => (r.key === source.rowKey ? change(r) : r)) },
      });
    };
    await rewrite(swap);
    undo.push(() => rewrite(back));
  }

  const target: PinTarget = { kind: 'food', ref: foodId, name: food.name };
  await writePin(db, target, undo);
  return { target, outcome };
}

async function pinTraining(
  db: UserDb,
  source: TrainingPinSource,
  undo: Step[],
): Promise<Omit<PinCreated, 'undo'>> {
  const old = source.templateId ? await db.exerciseTemplates.get(source.templateId) : undefined;
  const pinTemplate = async (t: ExerciseTemplate) => {
    const before = t.pinned ?? null;
    await patchTemplatePin(db, t.id, { pinned: true });
    return before;
  };
  if (old && !old.deleted) {
    const before = await pinTemplate(old);
    undo.push(() => patchTemplatePin(db, old.id, { pinned: before }));
    return { target: { kind: 'training', ref: old.id, name: old.name }, outcome: 'reused' };
  }
  if (old && !old.purgedAt) {
    // Restore rather than recreate: the entries already name it.
    const before = old.pinned ?? null;
    await patchTemplatePin(db, old.id, { deleted: false, pinned: true });
    undo.push(() => patchTemplatePin(db, old.id, { deleted: true, pinned: before }));
    return { target: { kind: 'training', ref: old.id, name: old.name }, outcome: 'restored' };
  }
  const entries = (await db.exerciseEntries.bulkGet(source.entryIds))
    .filter((e): e is ExerciseEntry => !!e && !e.deleted && !isStepsEntry(e))
    .sort((a, b) => a.loggedAt - b.loggedAt);
  const [first, ...rest] = entries.map((e) => ({
    typeKey: e.typeKey,
    typeName: e.name,
    minutes: e.minutes,
    intensity: e.intensity,
    note: null,
  }));
  if (!first) throw new Error('The training is gone');
  const id = uuidv7();
  const name = source.name.trim().slice(0, 80) || first.typeName;
  // As `pinGroup`: the package keeps the picture it shows as its own, the new training takes the first.
  const photoIds = groupPicture(entries[0], old).ids;
  await saveRecord(db, 'exerciseTemplates', {
    id,
    name,
    ...first,
    extraItems: rest.length ? rest.slice(0, 19) : null,
    pinned: true,
    photoId: photoIds[0] ?? null,
  });
  undo.push(unCreate(db, 'exerciseTemplates', id));
  const attach = async () => {
    for (const e of entries) {
      const before = {
        templateId: e.templateId ?? null,
        groupName: e.groupName ?? null,
        photoIds: e.photoIds ?? null,
      };
      // A name equal to the training's is no own name: the row follows the training (as `pinGroup`).
      await patchRecord(db, 'exerciseEntries', e.id, {
        templateId: id,
        groupName: e.groupName && e.groupName.trim() !== name ? e.groupName : null,
        photoIds,
      });
      undo.push(() => patchRecord(db, 'exerciseEntries', e.id, before));
    }
  };
  const groupId = entries[0] && packageIdOf(entries[0]);
  if (groupId) await attachInTrainingGroup(db, { groupId, date: entries[0]!.date }, undo, attach);
  else await attach();
  return { target: { kind: 'training', ref: id, name }, outcome: 'created' };
}

/**
 * The package twin of `attachInGroup`: an open draft of the package (`trainingGroupDraft.ts`) follows
 * the `templateId` the pin attaches, now and on undo (`followTrainingGroupDraft`), instead of turning
 * stale as if another device had changed the entries.
 */
async function attachInTrainingGroup(
  db: UserDb,
  group: { groupId: string; date: string },
  undo: Step[],
  attach: () => Promise<void>,
): Promise<void> {
  const { groupId, date } = group;
  let undoBefore = '';
  undo.push(() => followTrainingGroupDraft(db, groupId, date, undoBefore));
  const before = groupVersion(await trainingGroupEntries(db, groupId, date));
  await attach();
  await followTrainingGroupDraft(db, groupId, date, before);
  undo.push(async () => {
    undoBefore = groupVersion(await trainingGroupEntries(db, groupId, date));
  });
}

// ---------------------------------------------------------------- resolvers (pure, one per row kind)

type Resolved = PinTarget | PinSource | null;

/** A food (search rows, own foods, an ingredient with a food). */
export const foodPin = (food: Pick<Food, 'id' | 'name'>): PinTarget => ({
  kind: 'food',
  ref: food.id,
  name: food.name,
});

/** A saved meal (search, /meals, "Meal eintragen"). */
export const mealPin = (meal: Pick<Meal, 'id' | 'name'>): PinTarget => ({
  kind: 'meal',
  ref: meal.id,
  name: meal.name,
});

/** A sport by its `typeKey` (training search, activities, a part of a package). */
export const sportPin = (typeKey: string, name: string): PinTarget | null =>
  typeKey === 'steps' ? null : { kind: 'sport', ref: typeKey, name };

/** A saved training (training search, /trainings, "Training eintragen"). */
export const trainingPin = (t: Pick<ExerciseTemplate, 'id' | 'name'>): PinTarget => ({
  kind: 'training',
  ref: t.id,
  name: t.name,
});

/** An AI estimate as a logged item: no food id, values per 100 g. */
const isEstimate = (i: Pick<MealItem, 'foodId' | 'per100' | 'source'>) =>
  i.foodId === null && i.per100 !== null && i.source !== 'quick';

/**
 * An ingredient (meal editor, "Meal eintragen", the diary group editor, an open diary group): its food;
 * an estimate makes an own food (`entryId` attaches that diary entry, null for an ingredient of a saved meal).
 */
export function ingredientPin(item: MealItem, entryId: string | null = null): Resolved {
  if (item.foodId) return foodPin({ id: item.foodId, name: item.name });
  if (isEstimate(item)) return { create: 'food', from: 'estimate', name: item.name, entryId, item };
  return null;
}

/** A diary food entry: its food; a quick entry or an AI estimate makes an own food of it. */
export function entryPin(entry: FoodEntry): Resolved {
  if (entry.source === 'quick')
    return { create: 'food', from: 'quick', name: quickFoodName(entry), entryId: entry.id };
  return ingredientPin(entry, entry.id);
}

/**
 * A diary group row: the saved meal it came from while that is live; else (no meal, or a deleted one)
 * the group is saved as a meal (a deleted one is restored). `meal` is the record `mealId` names, if any.
 */
export function groupPin(
  entries: readonly FoodEntry[],
  meal: Pick<Meal, 'id' | 'name' | 'deleted'> | undefined,
  title: string,
): Resolved {
  const first = entries[0];
  if (!first?.groupId) return null;
  if (first.mealId && meal && meal.id === first.mealId && !meal.deleted) return mealPin(meal);
  return { create: 'meal', from: 'group', name: title, groupId: first.groupId, date: first.date };
}

/**
 * A single diary training: its saved training while that is live, a deleted (or missing) one is restored
 * or saved anew; without a saved training its sport. Steps never pin.
 */
export function trainingEntryPin(
  entry: ExerciseEntry,
  template: Pick<ExerciseTemplate, 'id' | 'name' | 'deleted'> | undefined,
  title: string,
): Resolved {
  if (isStepsEntry(entry)) return null;
  if (!entry.templateId) return sportPin(entry.typeKey, entry.name);
  if (template && template.id === entry.templateId && !template.deleted) return trainingPin(template);
  return {
    create: 'training',
    from: 'entries',
    name: title,
    entryIds: [entry.id],
    templateId: entry.templateId,
  };
}

/** A diary package (activities logged together from a saved training): that training, restored or saved anew. */
export function trainingGroupPin(
  entries: readonly ExerciseEntry[],
  template: Pick<ExerciseTemplate, 'id' | 'name' | 'deleted'> | undefined,
  title: string,
): Resolved {
  const live = entries.filter((e) => !isStepsEntry(e));
  if (live.length === 0) return null;
  const templateId = live.find((e) => e.templateId)?.templateId ?? null;
  if (templateId && template && template.id === templateId && !template.deleted) return trainingPin(template);
  return { create: 'training', from: 'entries', name: title, entryIds: live.map((e) => e.id), templateId };
}

/** A part of an open diary package: its sport. */
export const trainingPartPin = (entry: Pick<ExerciseEntry, 'typeKey' | 'name'>): Resolved =>
  sportPin(entry.typeKey, entry.name);

/** An AI review row: the chosen candidate; an estimated one (`est:…`) makes an own food. */
export function reviewRowPin(localId: number, row: AiDraftRow): Resolved {
  const food = row.candidates.find((c) => c.id === row.foodId);
  if (!food) return null;
  if (food.estimated || food.id.startsWith(ESTIMATED_ID_PREFIX))
    return { create: 'food', from: 'review', name: food.name, localId, rowKey: row.key, food };
  return foodPin(food);
}

// ---------------------------------------------------------------- catalog products of pins

/** Food ids whose fetch for a pin runs right now (a row shows `Spinner` meanwhile). */
const running = new Set<string>();
let runningSnapshot: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const tried = new WeakMap<UserDb, Set<string>>();

function setRunning(id: string, on: boolean) {
  if (on) running.add(id);
  else running.delete(id);
  runningSnapshot = new Set(running);
  for (const l of listeners) l();
}

/** For `useSyncExternalStore`: which pinned catalog products are being fetched. */
export const pinFetches = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  snapshot: (): ReadonlySet<string> => runningSnapshot,
};

/**
 * After a sync: fetches once (per app run) each pinned catalog product (`off:`) that is not in
 * `foodCache` yet, e.g. pinned on another device. `fetchFood` is `getFood` of the food service (it puts
 * what it found into the cache); a miss (offline, failed) leaves the row on the pin's name. Never throws.
 */
export async function ensurePinnedFoods(
  db: UserDb,
  fetchFood: (id: string) => Promise<Food | null>,
): Promise<void> {
  const done = tried.get(db) ?? new Set<string>();
  tried.set(db, done);
  const pins = await db.pins.where('kind').equals('food').toArray();
  for (const p of pins) {
    if (p.deleted || !p.ref.startsWith('off:') || done.has(p.ref) || running.has(p.ref)) continue;
    if (await db.foodCache.get(p.ref)) continue;
    done.add(p.ref);
    setRunning(p.ref, true);
    try {
      const food = await fetchFood(p.ref);
      if (food && !(await db.foodCache.get(food.id))) await db.foodCache.put({ ...food, lastUsedAt: 0 });
    } catch {
      // Offline or failed: the row keeps the pin's name until the next app run.
    } finally {
      setRunning(p.ref, false);
    }
  }
}
