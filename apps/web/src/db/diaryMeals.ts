/**
 * The meals of a day on this device: reading them (`buildDayMeals` in shared holds the rules), choosing
 * where the next entries go, and the changes a person makes to a meal.
 */
import {
  buildDayMeals,
  dayId,
  EXTRA_MEAL_NAME,
  groupDiaryEntries,
  MAX_CUSTOM_MEAL_NAMES,
  newMealEatenAt,
  nextMealName,
  parseUnrecordedMealId,
  sameMealName,
  SETTINGS_ID,
  slotForNewMeal,
  uuidv7,
  DEFAULT_MEAL_NAMES,
  type DayMeal,
  type DiaryMeal,
  type FoodEntry,
  type ISODate,
  type PendingMealItem,
  type Settings,
} from '@ft/shared';
import type { AiQueueItem, UserDb } from './dexie';
import { placedKeys, renumberRows, rowKey } from './rowOrder';
import { DEFAULT_SETTINGS, saveSettings } from './settings';
import { saveRecord, patchRecord, upsertRecord } from './write';

/** A meal of a day on this device: the analyses that still wait stand in it. */
export type DiaryDayMeal = DayMeal<AiQueueItem>;

/** Where the next entries go. `{ date, meal }` alone still means the old slot. */
export interface LogTarget {
  date: ISODate;
  meal: number;
  diaryMealId?: string | null;
  /** Written with the first entry when the meal has no record yet. */
  create?: { name: string; eatenAt: number } | null;
  /**
   * The meal `dm:<date>:<index>` when it shares the index of the new one: written down with it (if it
   * has no record yet) and its entries (`entryIds`, those the day shows in it) attached to it, or the
   * ones without a meal id would join the new meal.
   */
  keep?: KeptMeal | null;
}

/** A meal written down before a new meal of its index, with the entries the day shows in it. */
export interface KeptMeal extends Omit<DiaryMeal, 'updatedAt' | 'deleted'> {
  entryIds: readonly string[];
}

/** A meal as a link or a form names it: `dm` is its id, or `new` for the next meal of the day. */
export interface MealRef {
  date: ISODate;
  meal: number;
  dm?: string;
  /** The name of a new meal, instead of the next automatic one. */
  name?: string;
}

/**
 * The meal a page logs into, as its URL and its picker hold it; `name` only with `dm: 'new'`, the name
 * picked for the new meal (missing: the automatic one).
 */
export type MealPick = Pick<MealRef, 'meal' | 'dm' | 'name'>;

/** What a meal picker shows: the meals of the day, the one picked and the one that would come next. */
export interface MealChoice {
  meals: DayMeal[];
  current: {
    /** The id of the meal, `new` for the next meal of the day. */
    id: string;
    name: string;
    slot: number;
    /** Null while the meal has no entry yet. */
    eatenAt: number | null;
  };
  next: { name: string; slot: number };
}

/** What an entry was attached to before a move, for "Rückgängig". */
export type EntryMealPlace = Pick<FoodEntry, 'id' | 'meal' | 'diaryMealId'>;

async function mealNames(db: UserDb) {
  const settings = await db.settings.get(SETTINGS_ID);
  const standard = settings?.mealNames ?? [...DEFAULT_MEAL_NAMES];
  return {
    standard,
    unrecorded: settings?.legacyMealNames ?? standard,
    dayStartHour: settings?.dayStartHour ?? null,
  };
}

/**
 * An analysis that shows as a row of its meal: not analysed yet, or analysed and its logging failed.
 * It lives on this device only and counts in no sum.
 */
export function isWaitingAnalysis(item: AiQueueItem): boolean {
  return !item.result || (!!item.deferred && item.status === 'failed');
}

/** An analysis at the meal it was queued for. */
function queuedAt(item: AiQueueItem, meal: number, picked: string | null): PendingMealItem<AiQueueItem> {
  const begins = picked !== null && picked === item.diaryMealId ? item.newMeal : undefined;
  return {
    value: item,
    meal,
    diaryMealId: picked,
    name: begins?.name ?? null,
    eatenAt: begins?.eatenAt ?? null,
    at: item.createdAt,
  };
}

/**
 * The meal a waiting analysis stands in: a choice in its review goes first; a new meal picked
 * there has no id yet, the item then stands in the meal of its index.
 */
export function waitingMealOf(item: AiQueueItem): { meal: number; diaryMealId: string | null } {
  const picked = item.draft?.diaryMealId ?? item.diaryMealId ?? null;
  return { meal: item.draft?.meal ?? item.meal, diaryMealId: picked === 'new' ? null : picked };
}

/** A waiting analysis in the meal it will be logged into. */
function waitingIn(item: AiQueueItem): PendingMealItem<AiQueueItem> {
  const { meal, diaryMealId } = waitingMealOf(item);
  return queuedAt(item, meal, diaryMealId);
}

const queueOfDay = (db: UserDb, date: ISODate, keep: (item: AiQueueItem) => boolean) =>
  db.aiQueue.filter((i) => i.date === date && keep(i)).sortBy('createdAt');

/**
 * The meal records of the days `from` to `to` and the records of other days their entries name
 * (an older app moved an entry and kept its meal id): `buildDayMeals` tells those apart from a
 * meal that has not arrived yet only when it has them.
 */
export async function mealRecordsFor(
  db: UserDb,
  from: ISODate,
  to: ISODate,
  entries: readonly Pick<FoodEntry, 'diaryMealId'>[],
): Promise<DiaryMeal[]> {
  const records = await db.diaryMeals.where('date').between(from, to, true, true).toArray();
  const known = new Set(records.map((r) => r.id));
  const named = [...new Set(entries.map((e) => e.diaryMealId ?? null))].filter(
    (id): id is string => !!id && !known.has(id),
  );
  if (named.length === 0) return records;
  const other = await db.diaryMeals.bulkGet(named);
  return [...records, ...other.filter((r): r is DiaryMeal => !!r)];
}

async function buildDay(
  db: UserDb,
  date: ISODate,
  pending: readonly PendingMealItem<AiQueueItem>[],
): Promise<DiaryDayMeal[]> {
  const [entries, names] = await Promise.all([
    db.foodEntries.where('date').equals(date).toArray(),
    mealNames(db),
  ]);
  const records = await mealRecordsFor(db, date, date, [
    ...entries,
    ...pending.map((p) => ({ diaryMealId: p.diaryMealId })),
  ]);
  return buildDayMeals({
    date,
    entries,
    records,
    pending,
    names: names.unrecorded,
    dayStartHour: names.dayStartHour,
  });
}

/** The meals of a day as the diary shows them. */
export async function readDay(db: UserDb, date: ISODate): Promise<DiaryDayMeal[]> {
  return buildDay(db, date, (await queueOfDay(db, date, isWaitingAnalysis)).map(waitingIn));
}

/**
 * The meals a new entry can go to or must not collide with: the diary's, and the meal an analysis
 * in its review began. That one has no row in the diary, but its name and index are taken.
 */
async function readPlannedDay(db: UserDb, date: ISODate): Promise<DiaryDayMeal[]> {
  const items = await queueOfDay(db, date, (i) => isWaitingAnalysis(i) || !!i.newMeal);
  const pending = items.map((i) =>
    isWaitingAnalysis(i) ? waitingIn(i) : queuedAt(i, i.meal, i.diaryMealId ?? null),
  );
  return buildDay(db, date, pending);
}

/** Name and time of a meal that so far exists only through an analysis waiting for it. */
function queuedNewMeal(meal: DiaryDayMeal): { name: string; eatenAt: number } | null {
  if (!meal.virtual) return null;
  const begins = meal.pending.find((i) => i.diaryMealId === meal.id && i.newMeal)?.newMeal;
  return begins ? { name: begins.name, eatenAt: begins.eatenAt } : null;
}

/** The meal an entry without a meal of its own joins at `at` (see `buildDayMeals`). */
function mealOfSlot(day: readonly DayMeal[], slot: number, at: number): DayMeal | undefined {
  const ofSlot = day
    // A meal known only by its id takes nothing that names just an index.
    .filter((m) => m.slot === slot && (!m.virtual || unrecordedSlot(m.id) !== null))
    .sort((a, b) => a.eatenAt - b.eatenAt);
  const recorded = ofSlot.filter((m) => !m.virtual);
  const from = recorded.length > 0 ? recorded : ofSlot;
  return from.filter((m) => m.eatenAt <= at).at(-1) ?? from[0];
}

/** The next automatic meal of a day: its name and the index its entries write. */
export async function readNextMeal(db: UserDb, date: ISODate): Promise<MealChoice['next']> {
  const [day, { standard }] = await Promise.all([readPlannedDay(db, date), mealNames(db)]);
  const name = nextMealName(standard, day);
  return { name, slot: slotForNewMeal(name, standard, day) };
}

/** Resolves a picked meal the way `prepareMealTarget` will, for showing it. */
export async function readMealChoice(
  db: UserDb,
  { date, meal, dm, name }: MealRef,
  at = Date.now(),
): Promise<MealChoice> {
  const [meals, next, { standard, unrecorded }] = await Promise.all([
    readPlannedDay(db, date),
    readNextMeal(db, date),
    mealNames(db),
  ]);
  const shownMeal = (m: DayMeal): MealChoice['current'] => ({
    id: m.id,
    name: m.name,
    slot: m.slot,
    eatenAt: m.eatenAt,
  });
  if (dm === 'new') {
    // A picked name as `prepareMealTarget` will write it, else the automatic one.
    const picked = name?.trim();
    const current = picked ? { name: picked, slot: slotForNewMeal(picked, standard, meals) } : next;
    return { meals, next, current: { id: 'new', ...current, eatenAt: null } };
  }
  const shown = dm ? meals.find((m) => m.id === dm) : undefined;
  if (shown) return { meals, next, current: shownMeal(shown) };
  const record = dm ? await recordOfDay(db, dm, date) : undefined;
  if (record) {
    const { id, name, slot, eatenAt } = record;
    return { meals, next, current: { id, name, slot, eatenAt } };
  }
  const slot = (dm ? slotOfDay(dm, date) : null) ?? meal;
  const joined = mealOfSlot(meals, slot, at);
  if (joined) return { meals, next, current: shownMeal(joined) };
  const current = {
    id: dayId.diaryMeal(date, slot),
    name: unrecorded[slot] ?? EXTRA_MEAL_NAME,
    slot,
    eatenAt: null,
  };
  return { meals, next, current };
}

/** Settles the target before the write transaction starts: it may only wait for IndexedDB. */
export async function prepareMealTarget(db: UserDb, ref: MealRef, at = Date.now()): Promise<LogTarget> {
  const { date, meal, dm } = ref;
  if (!dm) return { date, meal, diaryMealId: null };
  const day = await readPlannedDay(db, date);
  if (dm === 'new') {
    const { standard, dayStartHour } = await mealNames(db);
    const name = ref.name?.trim() || nextMealName(standard, day);
    const slot = slotForNewMeal(name, standard, day);
    return {
      date,
      meal: slot,
      diaryMealId: uuidv7(),
      create: { name, eatenAt: newMealEatenAt(date, name, standard, at, dayStartHour) },
      ...keepSharing(day, date, slot),
    };
  }
  const shown = day.find((m) => m.id === dm);
  // A meal without a record stays without one; its entries name it, so a newer meal of the same
  // index never takes them.
  if (shown?.virtual && unrecordedSlot(dm) !== null) return { date, meal: shown.slot, diaryMealId: dm };
  if (shown) {
    // Whoever logs first into a meal an analysis began writes its record.
    const create = queuedNewMeal(shown);
    return {
      date,
      meal: shown.slot,
      diaryMealId: dm,
      ...(create && { create, ...keepSharing(day, date, shown.slot) }),
    };
  }
  const record = await recordOfDay(db, dm, date);
  if (record) return { date, meal: record.slot, diaryMealId: record.id };
  const slot = slotOfDay(dm, date);
  if (slot === null) return { date, meal, diaryMealId: null };
  // The meal without a record of that index is empty: the meal `readMealChoice` shows.
  const joined = mealOfSlot(day, slot, at);
  return { date, meal: slot, diaryMealId: joined?.id ?? dm };
}

/** Whether a meal of the day is known here: its record, or an analysis that waits to begin it. */
export async function knowsMeal(db: UserDb, date: ISODate, id: string): Promise<boolean> {
  if (await recordOfDay(db, id, date)) return true;
  return (await db.aiQueue.filter((i) => i.date === date && i.diaryMealId === id).count()) > 0;
}

/** A record only when it belongs to the day: an id of another day counts as unknown. */
async function recordOfDay(db: UserDb, id: string, date: ISODate): Promise<DiaryMeal | undefined> {
  const record = await db.diaryMeals.get(id);
  return record?.date === date ? record : undefined;
}

/** The index in a `dm:<date>:<index>` id of this day; null for any other id. */
function slotOfDay(id: string, date: ISODate): number | null {
  const parsed = parseUnrecordedMealId(id);
  return parsed?.date === date ? parsed.slot : null;
}

/**
 * A new meal of an index that the meal `dm:<date>:<index>` has (with or without a record): that one is
 * written down with it and keeps its entries.
 */
function keepSharing(day: readonly DiaryDayMeal[], date: ISODate, slot: number): Pick<LogTarget, 'keep'> {
  const sharing = day.find((m) => m.id === dayId.diaryMeal(date, slot));
  return sharing ? { keep: { ...recordOf(sharing), entryIds: sharing.entries.map((e) => e.id) } } : {};
}

/** The id of the meal a target writes into. */
export function mealIdOf(target: Pick<LogTarget, 'date' | 'meal' | 'diaryMealId'>): string {
  return target.diaryMealId ?? dayId.diaryMeal(target.date, target.meal);
}

/** The index in a `dm:<date>:<index>` id; null for any other id. */
function unrecordedSlot(id: string): number | null {
  return parseUnrecordedMealId(id)?.slot ?? null;
}

/**
 * Whether a meal is written down. A record that is a tombstone (the undo of the change that wrote it, `undoChange`)
 * is none: the meal gets it again, and its entries its id.
 */
async function hasRecord(db: UserDb, id: string): Promise<boolean> {
  const record = await db.diaryMeals.get(id);
  return !!record && !record.deleted;
}

/** Inside the write transaction: creates the meal of the target if needed, gives the entry's fields. */
export async function applyLogTarget(
  db: UserDb,
  target: LogTarget,
): Promise<{ meal: number; diaryMealId: string | null }> {
  const diaryMealId = target.diaryMealId ?? null;
  if (diaryMealId && target.create && !(await hasRecord(db, diaryMealId))) {
    if (target.keep) await keepSharedSlot(db, target.keep);
    await saveRecord(db, 'diaryMeals', {
      id: diaryMealId,
      date: target.date,
      name: target.create.name,
      eatenAt: target.create.eatenAt,
      slot: target.meal,
      timeEdited: false,
      bolus: null,
    });
  }
  return { meal: target.meal, diaryMealId };
}

/**
 * A new meal takes the index of the meal `dm:<date>:<index>`: that one gets its record if it has none,
 * and its entries name it, so they stay where they are whatever time they were logged at.
 */
async function keepSharedSlot(db: UserDb, keep: KeptMeal): Promise<void> {
  const { entryIds, ...meal } = keep;
  if (!(await hasRecord(db, meal.id))) await saveRecord(db, 'diaryMeals', meal);
  await attachEntries(db, meal, entryIds);
}

/**
 * The entries a day shows in a meal name it from now on (when its record is written): an entry found
 * only through its index would otherwise join a newer meal of that index.
 */
async function attachEntries(
  db: UserDb,
  meal: Pick<DiaryMeal, 'id' | 'date' | 'slot'>,
  ids: readonly string[],
): Promise<void> {
  for (const id of ids) {
    const e = await db.foodEntries.get(id);
    if (!e || e.deleted || e.date !== meal.date || e.meal !== meal.slot || e.diaryMealId === meal.id)
      continue;
    await patchRecord(db, 'foodEntries', id, { diaryMealId: meal.id });
  }
}

function recordOf(meal: DayMeal): Omit<DiaryMeal, 'updatedAt' | 'deleted'> {
  const { id, date, name, eatenAt, slot, timeEdited, bolus } = meal;
  return { id, date, name, eatenAt, slot, timeEdited, bolus };
}

/**
 * Writes down a meal that exists only through its entries or a waiting analysis, so its name and
 * time stay as they are, and attaches the entries it shows. A meal an analysis began shares its index
 * with the meal without a record like a new meal does (`keepSharing`); `day` is read without the queue.
 */
async function keepMeal(db: UserDb, meal: DiaryDayMeal, day: readonly DiaryDayMeal[]): Promise<void> {
  const begun = queuedNewMeal(meal) !== null;
  if (unrecordedSlot(meal.id) === null && !begun) return;
  if (await hasRecord(db, meal.id)) return;
  if (begun) {
    const { keep } = keepSharing(day, meal.date, meal.slot);
    if (keep && keep.id !== meal.id) await keepSharedSlot(db, keep);
  }
  await saveRecord(db, 'diaryMeals', recordOf(meal));
  await attachEntries(
    db,
    meal,
    meal.entries.map((e) => e.id),
  );
}

/**
 * New order of the rows of one diary meal (drag inside its card or on its page): its single entries and
 * groups (`groupDiaryEntries`, keys `rowKey`) take the meal's existing `loggedAt` values in the new order
 * (`renumberRows`, the training card's rule), a group as one unit. Only entries whose `loggedAt` changes
 * are written; such an entry also names the meal (`diaryMealId`), so its new time can never hand it to
 * another meal of the same index. Returns the previous key order (undo calls this again with it).
 */
export async function reorderMealEntries(
  db: UserDb,
  date: ISODate,
  mealId: string,
  orderedKeys: readonly string[],
): Promise<string[]> {
  return db.transaction('rw', [db.foodEntries, db.diaryMeals, db.settings, db.outbox], async () => {
    // The queue is outside this transaction, and only the entries matter here.
    const meal = (await buildDay(db, date, [])).find((m) => m.id === mealId);
    if (!meal) return [];
    const { previous, changes } = renumberRows(groupDiaryEntries(meal.entries), orderedKeys);
    for (const { entry, loggedAt } of changes)
      await patchRecord(db, 'foodEntries', entry.id, {
        loggedAt,
        ...(entry.diaryMealId !== meal.id && { diaryMealId: meal.id }),
      });
    return previous;
  });
}

/** Moves entries into a meal of their day. Returns where the moved ones were. */
export async function moveEntriesToDiaryMeal(
  db: UserDb,
  ids: readonly string[],
  target: DiaryDayMeal,
): Promise<EntryMealPlace[]> {
  return db.transaction('rw', [db.foodEntries, db.diaryMeals, db.settings, db.outbox], async () => {
    // The queue is outside this transaction, and only the entries matter here.
    const day = await buildDay(db, target.date, []);
    return moveInto(db, day, ids, target, target);
  });
}

/** What `placeEntriesInMeal` did, for `restorePlacedEntries`. */
export interface PlacedEntries {
  date: ISODate;
  mealId: string;
  /** Where the entries of other meals were. */
  moved: EntryMealPlace[];
  /** The rows of the meal before they took their new order, the moved ones included; empty when it stayed. */
  previous: string[];
}

/**
 * Puts entries of a day at a place among the rows of one meal: before the row `before` (`rowKey`), or at the end with
 * null. Those of other meals move there (`moveEntriesToDiaryMeal`), then the rows take the order the drag inside a meal
 * writes (`reorderMealEntries`: the same times, handed out anew). Null when nothing changed.
 */
export async function placeEntriesInMeal(
  db: UserDb,
  ids: readonly string[],
  target: DiaryDayMeal,
  before: string | null,
): Promise<PlacedEntries | null> {
  return db.transaction('rw', [db.foodEntries, db.diaryMeals, db.settings, db.outbox], async () => {
    const { date, id: mealId } = target;
    const moved = await moveInto(db, await buildDay(db, date, []), ids, target, target);
    const rows = groupDiaryEntries(
      (await buildDay(db, date, [])).find((m) => m.id === mealId)?.entries ?? [],
    );
    const keyOf = (id: string) =>
      rows.find((r) => (r.kind === 'entry' ? r.entry.id === id : r.entries.some((e) => e.id === id)));
    const moving = ids.flatMap((id) => {
      const row = keyOf(id);
      return row ? [rowKey(row)] : [];
    });
    const keys = rows.map(rowKey);
    const next = placedKeys(keys, moving, before);
    const previous = next.some((k, i) => k !== keys[i])
      ? await reorderMealEntries(db, date, mealId, next)
      : [];
    return moved.length > 0 || previous.length > 0 ? { date, mealId, moved, previous } : null;
  });
}

/** "Rückgängig" of `placeEntriesInMeal`: the old times first, then the old meals. */
export async function restorePlacedEntries(
  db: UserDb,
  { date, mealId, moved, previous }: PlacedEntries,
): Promise<void> {
  await db.transaction('rw', [db.foodEntries, db.diaryMeals, db.settings, db.outbox], async () => {
    if (previous.length > 0) await reorderMealEntries(db, date, mealId, previous);
    await restoreEntryMeals(db, moved);
  });
}

/**
 * Moves entries of a day into a new meal (dropped below the last one, or picked in the head of the diary
 * group page): `name`, else the next name of the day (the meals they leave still count), the time of the
 * youngest of them. Null when none of them is a live entry of that day; then nothing is written. Undo
 * with `restoreEntryMeals`.
 */
export async function moveEntriesToNewDiaryMeal(
  db: UserDb,
  date: ISODate,
  ids: readonly string[],
  chosen?: string,
): Promise<{ name: string; moved: EntryMealPlace[] } | null> {
  const target = await prepareMealTarget(db, { date, meal: 0, dm: 'new', name: chosen });
  const { name } = target.create!;
  return db.transaction('rw', [db.foodEntries, db.diaryMeals, db.settings, db.outbox], async () => {
    const day = await buildDay(db, date, []);
    const entries = (await db.foodEntries.bulkGet([...ids])).filter(
      (e): e is FoodEntry => !!e && !e.deleted && e.date === date,
    );
    if (entries.length === 0) return null;
    const { standard, dayStartHour } = await mealNames(db);
    const youngest = Math.max(...entries.map((e) => e.loggedAt));
    const { meal, diaryMealId } = await applyLogTarget(db, {
      ...target,
      create: { name, eatenAt: newMealEatenAt(date, name, standard, youngest, dayStartHour) },
    });
    const into = { id: diaryMealId!, slot: meal };
    return {
      name,
      moved: await moveInto(
        db,
        day,
        entries.map((e) => e.id),
        into,
        null,
      ),
    };
  });
}

/**
 * Inside a move's transaction: writes down the meals the entries leave (and the target, when the day
 * shows it) so they keep name and time, then attaches the entries. Gives where they were.
 */
async function moveInto(
  db: UserDb,
  day: readonly DiaryDayMeal[],
  ids: readonly string[],
  into: Pick<DayMeal, 'id' | 'slot'>,
  shown: DiaryDayMeal | null,
): Promise<EntryMealPlace[]> {
  const moved: EntryMealPlace[] = [];
  for (const id of ids) {
    const prev = await db.foodEntries.get(id);
    if (!prev || prev.deleted) continue;
    if (prev.meal === into.slot && prev.diaryMealId === into.id) continue;
    const source = day.find((m) => m.entries.some((e) => e.id === id));
    if (source?.id === into.id) continue;
    if (source) await keepMeal(db, source, day);
    if (shown) await keepMeal(db, shown, day);
    // Undo puts it back into the meal it showed in, by id: by its index alone it could join the target.
    moved.push({ id, meal: prev.meal, diaryMealId: source?.id ?? prev.diaryMealId ?? null });
    await patchRecord(db, 'foodEntries', id, { meal: into.slot, diaryMealId: into.id });
  }
  return moved;
}

/**
 * Inside the write transaction of an edited entry whose meal was changed in its form: both meals keep
 * their name and time like after a drag. Gives the entry's new fields.
 */
export async function placeMovedEntry(
  db: UserDb,
  id: string,
  target: LogTarget,
): Promise<{ meal: number; diaryMealId: string | null }> {
  // The caller's transaction does not hold the queue; a meal only an analysis knows has `target.create`.
  const day = await buildDay(db, target.date, []);
  const source = day.find((m) => m.entries.some((e) => e.id === id));
  const into = day.find((m) => m.id === mealIdOf(target));
  if (source) await keepMeal(db, source, day);
  if (!into) return applyLogTarget(db, target);
  await keepMeal(db, into, day);
  return { meal: into.slot, diaryMealId: into.id };
}

/** "Rückgängig" of a move. */
export async function restoreEntryMeals(db: UserDb, places: readonly EntryMealPlace[]): Promise<void> {
  await db.transaction('rw', [db.foodEntries, db.outbox], async () => {
    for (const { id, meal, diaryMealId } of places) {
      const prev = await db.foodEntries.get(id);
      if (prev && !prev.deleted) await patchRecord(db, 'foodEntries', id, { meal, diaryMealId });
    }
  });
}

export async function renameDiaryMeal(db: UserDb, meal: DayMeal, name: string): Promise<void> {
  await writeMeal(db, meal, { name: name.trim() });
}

/**
 * Changes a meal of a day; a meal without a record gets it now and its entries name it. A record of
 * another day under the same id is not this meal's.
 */
export async function writeMeal(
  db: UserDb,
  meal: DayMeal,
  patch: Partial<Pick<DiaryMeal, 'name' | 'eatenAt' | 'timeEdited' | 'bolus'>>,
): Promise<void> {
  await db.transaction('rw', [db.diaryMeals, db.foodEntries, db.outbox], async () => {
    const own = (prev: DiaryMeal | undefined) =>
      prev?.date === meal.date && !prev.deleted ? prev : undefined;
    const first = !own(await db.diaryMeals.get(meal.id));
    await upsertRecord(db, 'diaryMeals', meal.id, (prev) => ({ ...(own(prev) ?? recordOf(meal)), ...patch }));
    if (first)
      await attachEntries(
        db,
        meal,
        meal.entries.map((e) => e.id),
      );
  });
}

/** The names a meal can be given besides the four standard ones, without repeating any of those. */
export function ownMealNames(settings: Pick<Settings, 'mealNames' | 'customMealNames'>): string[] {
  const own: string[] = [];
  for (const name of settings.customMealNames ?? []) {
    const taken = [...settings.mealNames, EXTRA_MEAL_NAME, ...own];
    if (!taken.some((n) => sameMealName(n, name))) own.push(name);
  }
  return own;
}

/**
 * Names a meal and keeps a new name for the picker, in one transaction. `listed` is false when the
 * list of own names is full: the meal has its name all the same.
 */
export async function chooseMealName(
  db: UserDb,
  meal: DayMeal,
  chosen: string,
): Promise<{ listed: boolean }> {
  const name = chosen.trim();
  return db.transaction('rw', [db.diaryMeals, db.foodEntries, db.settings, db.outbox], async () => {
    const stored = await db.diaryMeals.get(meal.id);
    const current = (stored?.date === meal.date && !stored.deleted ? stored.name : undefined) ?? meal.name;
    if (current !== name) await renameDiaryMeal(db, meal, name);
    return listMealName(db, name);
  });
}

/**
 * Keeps a name typed under "Eigener Name" for the picker (the meal's name picker and the target picker of
 * a page that logs), unless it is listed already. `listed` is false when the list of own names is full.
 */
export async function listMealName(db: UserDb, chosen: string): Promise<{ listed: boolean }> {
  const name = chosen.trim();
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    const own = ownMealNames(settings);
    const known = [...settings.mealNames, EXTRA_MEAL_NAME, ...own].some((n) => sameMealName(n, name));
    if (known) return { listed: true };
    if (own.length >= MAX_CUSTOM_MEAL_NAMES) return { listed: false };
    await saveSettings(db, { customMealNames: [...own, name] });
    return { listed: true };
  });
}

/**
 * Adds an own name for the picker (Mehr → Mahlzeiten-Namen). `known` when it is a standard name or
 * already listed, `full` at `MAX_CUSTOM_MEAL_NAMES`; nothing is written then.
 */
export async function addOwnMealName(db: UserDb, chosen: string): Promise<'added' | 'known' | 'full'> {
  const name = chosen.trim();
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    const own = ownMealNames(settings);
    const known = [...settings.mealNames, EXTRA_MEAL_NAME, ...own].some((n) => sameMealName(n, name));
    if (!name || known) return 'known';
    if (own.length >= MAX_CUSTOM_MEAL_NAMES) return 'full';
    await saveSettings(db, { customMealNames: [...own, name] });
    return 'added';
  });
}

/** Takes a name out of the picker. Meals that carry it keep it. */
export async function removeOwnMealName(db: UserDb, name: string): Promise<number> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    const own = ownMealNames(settings);
    const index = own.findIndex((n) => sameMealName(n, name));
    if (index < 0) return -1;
    await saveSettings(db, { customMealNames: own.filter((n) => !sameMealName(n, name)) });
    return index;
  });
}

/**
 * Undo of `removeOwnMealName`: the name back at its place. `known` when it is there again (nothing to
 * do), `full` when the list reached `MAX_CUSTOM_MEAL_NAMES` meanwhile; nothing is written then.
 */
export async function restoreOwnMealName(
  db: UserDb,
  name: string,
  index: number,
): Promise<'restored' | 'known' | 'full'> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    const own = ownMealNames(settings);
    const known = [...settings.mealNames, EXTRA_MEAL_NAME, ...own].some((n) => sameMealName(n, name));
    if (known) return 'known';
    if (own.length >= MAX_CUSTOM_MEAL_NAMES) return 'full';
    const at = Math.min(Math.max(index, 0), own.length);
    await saveSettings(db, { customMealNames: [...own.slice(0, at), name, ...own.slice(at)] });
    return 'restored';
  });
}

/**
 * Renames an own name of the picker in place (Mehr → Mahlzeiten-Namen); meals that carry the old name
 * keep it. `known` when the new name is a standard name or another own name (compared like
 * `addOwnMealName`; the same name in another spelling is a correction of itself), `missing` when the
 * old one is no longer listed; nothing is written then. Its own undo is the same call reversed.
 */
export async function renameOwnMealName(
  db: UserDb,
  from: string,
  to: string,
): Promise<'renamed' | 'known' | 'missing'> {
  const name = to.trim();
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    const own = ownMealNames(settings);
    const index = own.findIndex((n) => sameMealName(n, from));
    if (index < 0) return 'missing';
    const others = [...settings.mealNames, EXTRA_MEAL_NAME, ...own.filter((_, i) => i !== index)];
    if (!name || others.some((n) => sameMealName(n, name))) return 'known';
    if (own[index] === name) return 'renamed';
    await saveSettings(db, { customMealNames: own.map((n, i) => (i === index ? name : n)) });
    return 'renamed';
  });
}

/**
 * Renames the four standard meals for meals to come. Meals without a record read their name from the
 * settings, so the names from before the first rename stay with them.
 */
export async function saveStandardMealNames(db: UserDb, names: readonly string[]): Promise<void> {
  await db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    const mealNames = names.map((n) => n.trim());
    if (mealNames.every((n, i) => n === settings.mealNames[i])) return;
    await saveSettings(db, {
      mealNames,
      legacyMealNames: settings.legacyMealNames ?? settings.mealNames,
    });
  });
}

/** What a rename of an own meal name changed, for its undo (`undoRenameOwnMealName`). */
export interface OwnMealNameRename {
  from: string;
  to: string;
}

/**
 * Undo of `renameOwnMealName`: the old name back at the place of the new one, in one transaction.
 * `changed` when the new name is no longer listed in that spelling (renamed again or removed since),
 * `known` when the old name is a standard name or another own name meanwhile; nothing is written then.
 */
export async function undoRenameOwnMealName(
  db: UserDb,
  rename: OwnMealNameRename,
): Promise<'restored' | 'changed' | 'known'> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    const own = ownMealNames(settings);
    const index = own.indexOf(rename.to);
    if (index < 0) return 'changed';
    const others = [...settings.mealNames, EXTRA_MEAL_NAME, ...own.filter((_, i) => i !== index)];
    if (others.some((n) => sameMealName(n, rename.from))) return 'known';
    await saveSettings(db, { customMealNames: own.map((n, i) => (i === index ? rename.from : n)) });
    return 'restored';
  });
}

/** What a rename of a standard meal name changed, for its undo (`undoRenameStandardMealName`). */
export interface StandardMealNameRename {
  index: number;
  from: string;
  to: string;
  /** `legacyMealNames` before the rename (null until the first rename of a standard name). */
  legacy: string[] | null;
}

/**
 * Renames standard meal `index` alone and answers what it changed (for the undo), or null when
 * nothing was written (index out of range, empty or unchanged name). Read and written in one
 * transaction, so a rename of another standard name on another device is kept.
 */
export async function renameStandardMealNameWithUndo(
  db: UserDb,
  index: number,
  name: string,
): Promise<StandardMealNameRename | null> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    const to = name.trim();
    const from = settings.mealNames[index];
    if (!to || from === undefined || from === to) return null;
    const legacy = settings.legacyMealNames ? [...settings.legacyMealNames] : null;
    await saveStandardMealNames(
      db,
      settings.mealNames.map((n, i) => (i === index ? to : n)),
    );
    return { index, from, to, legacy };
  });
}

/**
 * Undo of `renameStandardMealNameWithUndo`, in one transaction: the old name back at its index, but
 * only while that index still carries the new name (false otherwise, nothing written). The first
 * rename stored `legacyMealNames`; it goes back to null when the names are again exactly those it
 * stored, so a rename of another standard name made since keeps the names its old days read.
 */
export async function undoRenameStandardMealName(
  db: UserDb,
  rename: StandardMealNameRename,
): Promise<boolean> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    if (settings.mealNames[rename.index] !== rename.to) return false;
    const mealNames = settings.mealNames.map((n, i) => (i === rename.index ? rename.from : n));
    const current = settings.legacyMealNames ?? null;
    const backToNone =
      rename.legacy === null &&
      current !== null &&
      current.length === mealNames.length &&
      current.every((n, i) => n === mealNames[i]);
    await saveSettings(db, { mealNames, legacyMealNames: backToNone ? null : current });
    return true;
  });
}

/**
 * "Standard-Namen wiederherstellen": the default names again. Returns the names they replace, read in
 * the transaction (for the undo), or null when the defaults were set already.
 */
export async function resetStandardMealNames(db: UserDb): Promise<string[] | null> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    if (isDefaultMealNames(settings.mealNames)) return null;
    const before = [...settings.mealNames];
    await saveStandardMealNames(db, DEFAULT_MEAL_NAMES);
    return before;
  });
}

/**
 * Undo of `resetStandardMealNames`: the names from before, but only while the defaults still hold.
 * A rename made since (here or on another device) is kept. False when nothing was written.
 */
export async function undoResetStandardMealNames(db: UserDb, before: readonly string[]): Promise<boolean> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const settings = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
    if (!isDefaultMealNames(settings.mealNames)) return false;
    await saveStandardMealNames(db, before);
    return true;
  });
}

/** The standard names are the defaults. */
export function isDefaultMealNames(names: readonly string[]): boolean {
  return names.length === DEFAULT_MEAL_NAMES.length && names.every((n, i) => n === DEFAULT_MEAL_NAMES[i]);
}

/** Sets the time of a meal. `timeEdited` is false only when undoing the first change. */
export async function setDiaryMealTime(
  db: UserDb,
  meal: DayMeal,
  eatenAt: number,
  timeEdited = true,
): Promise<void> {
  await writeMeal(db, meal, { eatenAt, timeEdited });
}
