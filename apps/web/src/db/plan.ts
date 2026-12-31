/**
 * The week plan: every read and write of `planEntries`. The pure half is in `packages/shared/src/plan.ts`, the way to a
 * shopping list in `planShopping.ts` there and `addPlannedShopping` (`shopping.ts`). Rules: `docs/features/plan.md`.
 *
 * Every write is one transaction and hands back its `Change` for one "Rückgängig" (`notifyChanged`, `undoChange`); empty
 * when nothing changed. `today` is the app's day (`lib/day.ts`): nothing is planned before it.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  addDays,
  byPosition,
  dayId,
  DEFAULT_MEAL_NAMES,
  diffDays,
  eatenAtOf,
  groupDiaryEntries,
  isPlanLogged,
  MAX_PLAN_NAME,
  mealWithCurrentFoods,
  nextPosition,
  placeInOrder,
  planLogGroup,
  planLogId,
  planLogPrefix,
  planMealName,
  planMealOf,
  planNutrients,
  planShoppingLines,
  portionsOfMeal,
  sameMealName,
  samePlanMeal,
  SETTINGS_ID,
  typicalEatenAt,
  uuidv7,
  withCurrentFood,
  type DayMeal,
  type FoodEntry,
  type ISODate,
  type Meal,
  type MealItem,
  type NutrientMap,
  type PlanEntry,
  type PlanMeal,
  type PlanShoppingLine,
  type ShoppingItem,
} from '@ft/shared';
import { changing } from './change';
import { CLIPBOARD_KEY, type Clipboard } from './clipboard';
import { currentFoods } from './currentFood';
import type { Change, UserDb } from './dexie';
import { prepareMealTarget, readDay, type LogTarget } from './diaryMeals';
import { atFactor, entriesToMealItems, logItems, partsItems, type DiaryPart } from './entries';
import { matchPlanLines } from './shopping';
import { deleteRecord, patchRecord, saveRecord } from './write';

/** A place in the plan: a meal of a day. */
export interface PlanPlace extends PlanMeal {
  date: ISODate;
}

/**
 * What can be planned: a saved meal, ingredients (`items` are one portion, `name` what they are called) or a note (`name`
 * alone). `name` of a saved meal is what it is called when nothing else is known of it.
 */
export interface PlanDish {
  name: string;
  mealId: string | null;
  items: readonly MealItem[] | null;
  portions: number;
}

/** A dish with its place, to be planned. */
export type NewPlanned = PlanDish & PlanPlace;

/** A planned entry as a page shows it. */
export interface PlannedEntry {
  entry: PlanEntry;
  /** `missing`: a saved meal this device does not have (yet): only its name is known. */
  kind: 'meal' | 'items' | 'note' | 'missing';
  name: string;
  /** What the meal is called now; its row in the plan. */
  mealName: string;
  /** One portion, with the foods as they are now. Empty for a note. */
  items: readonly MealItem[];
  /** All portions together. */
  nutrients: NutrientMap;
  /** The saved meal was deleted: it stays planned as it was, there is nothing to open. */
  mealDeleted: boolean;
  /** It is in the diary: the day shows its entries, not the plan. */
  logged: boolean;
}

/** Has something to eat: can be logged and shopped for. */
export const isPlanDish = (p: Pick<PlannedEntry, 'items'>): boolean => p.items.length > 0;
/** Still to be eaten: neither logged nor of a day before `today`. */
export const isPlanOpen = (p: Pick<PlannedEntry, 'entry' | 'logged'>, today: ISODate): boolean =>
  !p.logged && p.entry.date >= today;

// ---------------------------------------------------------------- reading

const standardNames = async (db: UserDb): Promise<readonly string[]> =>
  (await db.settings.get(SETTINGS_ID))?.mealNames ?? DEFAULT_MEAL_NAMES;

/** The tables of every read here, for a transaction around it. */
export const planTables = (db: UserDb) => [
  db.planEntries,
  db.meals,
  db.foodEntries,
  db.settings,
  db.customFoods,
  db.foodCache,
];

/** The diary entries made from these planned ones, deleted ones too. */
async function readLogged(db: UserDb, list: readonly PlanEntry[]): Promise<Map<string, FoodEntry[]>> {
  const logged = list.filter((p) => (p.loggedAt ?? null) !== null);
  const made = new Map(logged.map((p) => [planLogPrefix(p.id), [] as FoodEntry[]]));
  if (made.size === 0) return new Map();
  for (const e of await db.foodEntries
    .where('id')
    .startsWithAnyOf([...made.keys()])
    .toArray())
    made.get(e.id.slice(0, e.id.lastIndexOf(':') + 1))?.push(e);
  return new Map(logged.map((p) => [p.id, made.get(planLogPrefix(p.id))!]));
}

/** Planned entries with what they hold. A deleted meal is read from its tombstone. */
async function describe(db: UserDb, list: readonly PlanEntry[]): Promise<PlannedEntry[]> {
  const mealIds = [...new Set(list.flatMap((p) => (p.mealId && !p.items ? [p.mealId] : [])))];
  const [standard, meals, made] = await Promise.all([
    standardNames(db),
    db.meals.bulkGet(mealIds),
    readLogged(db, list),
  ]);
  const stored = new Map(meals.flatMap((m) => (m ? [[m.id, m] as const] : [])));
  const itemsOf = (p: PlanEntry) => p.items ?? (p.mealId ? stored.get(p.mealId)?.items : undefined) ?? [];
  const foods = await currentFoods(
    db,
    list.flatMap((p) => itemsOf(p).map((i) => i.foodId)),
  );
  return list.map((entry): PlannedEntry => {
    const meal = entry.items || !entry.mealId ? undefined : stored.get(entry.mealId);
    const items = itemsOf(entry).map((i) => withCurrentFood(i, foods));
    return {
      entry,
      kind: entry.items ? 'items' : !entry.mealId ? 'note' : meal ? 'meal' : 'missing',
      name: meal?.name ?? entry.name,
      mealName: planMealName(entry, standard),
      items,
      nutrients: planNutrients(items, entry.portions),
      mealDeleted: !!meal?.deleted,
      logged: isPlanLogged(entry, made.get(entry.id) ?? []),
    };
  });
}

/** By day, then the standard meals in their order, then the own ones by name, then as placed. */
const byPlace = (a: PlanEntry, b: PlanEntry) =>
  (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
  Number(a.mealName !== null) - Number(b.mealName !== null) ||
  a.slot - b.slot ||
  (a.mealName ?? '').localeCompare(b.mealName ?? '', 'de') ||
  byPosition(a, b);

const livingBetween = async (db: UserDb, from: ISODate, to: ISODate): Promise<PlanEntry[]> =>
  (await db.planEntries.where('date').between(from, to, true, true).toArray())
    .filter((p) => !p.deleted)
    .sort(byPlace);

/** What is planned from `from` to `to` (both included), logged entries too. */
export async function readPlan(db: UserDb, from: ISODate, to: ISODate): Promise<PlannedEntry[]> {
  return describe(db, await livingBetween(db, from, to));
}

/** Planned entries by id, in the order of the plan; those that are gone are left out. */
export async function readPlanned(db: UserDb, ids: readonly string[]): Promise<PlannedEntry[]> {
  const list = (await db.planEntries.bulkGet([...ids])).filter((p): p is PlanEntry => !!p && !p.deleted);
  return describe(db, list.sort(byPlace));
}

/**
 * When a meal is usually eaten on a day: an own one as last time, a standard one at its typical hour. It orders the planned
 * meals of a day among those of the diary.
 */
export async function usualEatenAt(db: UserDb, { date, slot, mealName }: PlanPlace): Promise<number> {
  if (mealName === null) return typicalEatenAt(date, slot);
  const same = await db.diaryMeals.filter((m) => !m.deleted && sameMealName(m.name, mealName)).toArray();
  const last = same.reduce<(typeof same)[number] | null>(
    (found, m) => (!found || m.eatenAt > found.eatenAt ? m : found),
    null,
  );
  if (!last) return typicalEatenAt(date, -1);
  const at = new Date(last.eatenAt);
  return eatenAtOf(date, at.getHours(), at.getMinutes());
}

// ---------------------------------------------------------------- writing

const NO_CHANGE: Change = [];

const placeOf = ({ date, slot, mealName }: PlanPlace, standard: readonly string[]): PlanPlace => ({
  date,
  // An own meal that is called like a standard one is that one.
  ...(mealName?.trim() ? planMealOf(mealName, standard) : { slot, mealName: null }),
});

const samePlace = (a: PlanPlace, b: PlanPlace, standard: readonly string[]) =>
  a.date === b.date && samePlanMeal(a, b, standard);

async function rowsAt(db: UserDb, place: PlanPlace, standard: readonly string[]): Promise<PlanEntry[]> {
  const day = await db.planEntries.where('date').equals(place.date).toArray();
  return day.filter((p) => !p.deleted && samePlace(p, place, standard)).sort(byPosition);
}

export interface Planned {
  change: Change;
  /** The new entries. */
  ids: string[];
  /** Left out: they would lie before today. */
  skipped: number;
}

/** Plans dishes, each at the end of its meal. What would lie before `today` is left out. */
export async function addPlanned(
  db: UserDb,
  list: readonly NewPlanned[],
  { today }: { today: ISODate },
): Promise<Planned> {
  const ids: string[] = [];
  const wanted = list.filter((p) => p.date >= today && (p.name.trim() || p.items?.length));
  const change =
    wanted.length === 0
      ? NO_CHANGE
      : await changing(db, [db.planEntries, db.settings], async () => {
          const standard = await standardNames(db);
          for (const p of wanted) {
            const place = placeOf(p, standard);
            const id = uuidv7();
            await saveRecord(db, 'planEntries', {
              id,
              ...place,
              mealId: p.items ? null : p.mealId,
              items: p.items ? entriesToMealItems(p.items) : null,
              name: (p.name.trim() || p.items![0]!.name).slice(0, MAX_PLAN_NAME).trim(),
              portions: p.portions,
              position: nextPosition(await rowsAt(db, place, standard)),
              loggedAt: null,
            });
            ids.push(id);
          }
        });
  return { change, ids, skipped: list.filter((p) => p.date < today).length };
}

export interface PlanMove {
  /** The one under the pointer: it goes to `to`, the others keep their distance in days. */
  grabbed: string;
  to: PlanPlace;
  /** Before this entry of the target meal; missing or null: at its end. */
  before?: string | null;
  /** Leaves what is there and plans it once more. */
  copy?: boolean;
}

/**
 * Moves planned entries to another day or meal or within their meal, several together: when all of them stand in the meal
 * of the grabbed one they all go into the new meal, else each keeps its own. Logged ones stay (a copy of them is planned
 * again). Null, and nothing is written, when one would lie before `today`. `ids`: what stands in the new place.
 */
export async function movePlanned(
  db: UserDb,
  ids: readonly string[],
  { grabbed, to, before = null, copy = false }: PlanMove,
  { today }: { today: ISODate },
): Promise<{ change: Change; ids: string[] } | null> {
  let done: string[] | null = [];
  const change = await changing(db, planTables(db), async () => {
    const standard = await standardNames(db);
    const list = (await readPlanned(db, ids)).filter((p) => copy || !p.logged).map((p) => p.entry);
    const first = list.find((p) => p.id === grabbed);
    if (!first) return;
    const days = diffDays(first.date, to.date);
    const together = list.every((p) => samePlanMeal(p, first, standard));
    const target = placeOf(to, standard);
    const moved = list.map((p) => {
      const date = addDays(p.date, days);
      const meal = together || p.id === grabbed ? target : p;
      return { p, id: copy ? uuidv7() : p.id, place: placeOf({ ...meal, date }, standard) };
    });
    if (moved.some((m) => m.place.date < today)) {
      done = null;
      return;
    }
    const cells: { place: PlanPlace; rows: typeof moved }[] = [];
    for (const m of moved) {
      const cell = cells.find((c) => samePlace(c.place, m.place, standard));
      if (cell) cell.rows.push(m);
      else cells.push({ place: m.place, rows: [m] });
    }
    // Read before anything is written: an entry that leaves one of these places no longer counts there.
    const standing = await Promise.all(cells.map((c) => rowsAt(db, c.place, standard)));
    const leaving = new Set(copy ? [] : list.map((p) => p.id));
    for (const [n, { place, rows }] of cells.entries()) {
      const stay = standing[n]!.filter((p) => !leaving.has(p.id));
      const at = stay.findIndex((p) => p.id === before);
      const order = stay.map((p) => p.id);
      order.splice(at < 0 ? order.length : at, 0, ...rows.map((m) => m.id));
      const all = [...stay, ...rows.map((m) => ({ id: m.id, position: m.p.position }))];
      const positions = new Map(
        placeInOrder(
          all,
          order,
          rows.map((m) => m.id),
        ).map((c) => [c.id, c.position]),
      );
      for (const { p, id } of rows) {
        const position = positions.get(id) ?? p.position;
        const { updatedAt: _u, deleted: _d, ...fields } = p;
        if (copy) await saveRecord(db, 'planEntries', { ...fields, ...place, id, position, loggedAt: null });
        else if (!samePlace(p, place, standard) || position !== p.position)
          await patchRecord(db, 'planEntries', id, { ...place, position, loggedAt: null });
        done!.push(id);
      }
      // No room between two neighbours: the others were numbered again, too.
      for (const p of stay) {
        const position = positions.get(p.id);
        if (position !== undefined) await patchRecord(db, 'planEntries', p.id, { position });
      }
    }
  });
  return done && { change, ids: done };
}

/** The smallest number of portions the steps of `changePlannedPortions` lead to. */
export const MIN_PLAN_PORTIONS = 0.5;

/**
 * Sets the portions of a dish (`to`; for grams `planPortionsFor`), or changes them by a step (`by`), counted from what is
 * stored, so quick steps add up. Not of a note, nor of what is logged.
 */
export async function changePlannedPortions(
  db: UserDb,
  id: string,
  step: { to: number } | { by: number },
): Promise<Change> {
  return changing(db, planTables(db), async () => {
    const [p] = await readPlanned(db, [id]);
    if (!p || p.kind === 'note' || p.logged) return;
    const now = p.entry.portions;
    const next = 'to' in step ? step.to : Math.max(Math.min(now, MIN_PLAN_PORTIONS), now + step.by);
    if (next > 0 && next !== now) await patchRecord(db, 'planEntries', id, { portions: next });
  });
}

/** Changes the text of a note; a blank one, and anything but a note, changes nothing. */
export async function renamePlanNote(db: UserDb, id: string, text: string): Promise<Change> {
  const name = text.trim().slice(0, MAX_PLAN_NAME).trim();
  if (!name) return NO_CHANGE;
  return changing(db, [db.planEntries], async () => {
    const p = await db.planEntries.get(id);
    if (p && !p.deleted && !p.mealId && !p.items && p.name !== name)
      await patchRecord(db, 'planEntries', id, { name });
  });
}

/** Deletes planned entries; those that are gone already are left as they are. */
export async function deletePlanned(db: UserDb, ids: readonly string[]): Promise<Change> {
  return changing(db, [db.planEntries], async () => {
    for (const p of await db.planEntries.bulkGet([...ids]))
      if (p && !p.deleted) await deleteRecord(db, 'planEntries', p.id);
  });
}

/** Empties days: everything still open from `from` to `to`. What was eaten or lies before `today` stays. */
export async function clearPlan(
  db: UserDb,
  from: ISODate,
  to: ISODate,
  { today }: { today: ISODate },
): Promise<Change> {
  return changing(db, planTables(db), async () => {
    for (const p of await readPlan(db, from, to))
      if (isPlanOpen(p, today)) await deleteRecord(db, 'planEntries', p.entry.id);
  });
}

// ---------------------------------------------------------------- copying

/** A copied dish: how many days after the first one, and in which meal. */
export interface CopiedDish extends PlanDish, PlanMeal {
  offset: number;
}

const dishOf = ({ entry, name, items, kind }: PlannedEntry): PlanDish => ({
  name,
  mealId: entry.items ? null : entry.mealId,
  items: kind === 'items' ? items : null,
  portions: entry.portions,
});

/** A saved meal in another amount stays that meal with its portions; anything else brings its ingredients along. */
function dishOfItems(name: string, items: readonly MealItem[], meal: Meal | undefined): PlanDish {
  const portions = meal && !meal.deleted ? portionsOfMeal(meal, items) : null;
  return portions === null
    ? { name, mealId: null, items: entriesToMealItems(items), portions: 1 }
    : { name: meal!.name, mealId: meal!.id, items: null, portions };
}

async function mealsWithCurrentFoods(db: UserDb, ids: Iterable<string | null>): Promise<Map<string, Meal>> {
  const wanted = [...new Set(ids)].filter((id) => id !== null);
  const meals = (await db.meals.bulkGet(wanted)).filter((m): m is Meal => !!m);
  const foods = await currentFoods(
    db,
    meals.flatMap((m) => m.items.map((i) => i.foodId)),
  );
  return new Map(meals.map((m) => [m.id, mealWithCurrentFoods(m, foods)]));
}

/** Rows of the diary as dishes: what was logged together stays together. */
export async function dishesOfEntries(db: UserDb, entries: readonly FoodEntry[]): Promise<PlanDish[]> {
  const rows = groupDiaryEntries([...entries]);
  const meals = await mealsWithCurrentFoods(
    db,
    rows.map((r) => (r.kind === 'group' ? r.mealId : null)),
  );
  return rows.map((row) => {
    if (row.kind === 'entry') return dishOfItems(row.entry.name, [row.entry], undefined);
    const meal = row.mealId ? meals.get(row.mealId) : undefined;
    const name = row.groupName ?? meal?.name ?? row.entries.map((e) => e.name).join(', ');
    return dishOfItems(name, row.entries, meal);
  });
}

/** What the app's clipboard holds as dishes: one for a row, one per row for a whole meal. */
export async function dishesOfClipboard(db: UserDb, clip: Clipboard): Promise<PlanDish[]> {
  const parts: readonly Pick<DiaryPart, 'items' | 'mealId' | 'groupName'>[] =
    clip.kind === 'meal' ? (clip.parts ?? []) : [clip];
  const meals = await mealsWithCurrentFoods(
    db,
    parts.map((p) => p.mealId),
  );
  return parts
    .filter((p) => p.items.length > 0)
    .map((p) => {
      const meal = p.mealId ? meals.get(p.mealId) : undefined;
      const whole = clip.kind === 'meal' ? null : clip.name;
      const name = p.groupName ?? meal?.name ?? whole ?? p.items.map((i) => i.name).join(', ');
      return dishOfItems(name, p.items, meal);
    });
}

/** The row of the plan a meal of the diary belongs to. One without a record carries the name its index had then. */
export const planMealOfDay = (
  meal: Pick<DayMeal, 'id' | 'date' | 'slot' | 'name' | 'virtual'>,
  standard: readonly string[],
): PlanMeal =>
  meal.virtual && meal.id === dayId.diaryMeal(meal.date, meal.slot)
    ? { slot: meal.slot, mealName: null }
    : planMealOf(meal.name, standard);

/**
 * What a day or several hold as dishes for other days, each in its meal: what was eaten, and what is still to be eaten. A
 * snapshot, for keeping it as copied; `offset` counts from `from`.
 */
export async function copyOfDays(
  db: UserDb,
  { from, days }: { from: ISODate; days: number },
  { today }: { today: ISODate },
): Promise<CopiedDish[]> {
  const standard = await standardNames(db);
  const planned = (await readPlan(db, from, addDays(from, days - 1))).filter((p) => isPlanOpen(p, today));
  const out: CopiedDish[] = [];
  for (let offset = 0; offset < days; offset++) {
    const date = addDays(from, offset);
    for (const meal of await readDay(db, date))
      for (const dish of await dishesOfEntries(db, meal.entries))
        out.push({ ...dish, ...planMealOfDay(meal, standard), offset });
    for (const p of planned)
      if (p.entry.date === date)
        out.push({ ...dishOf(p), slot: p.entry.slot, mealName: p.entry.mealName, offset });
  }
  return out;
}

/** The chosen planned and eaten entries as a copy; `from` is the first day among them, null without any. */
export async function copyOfChosen(
  db: UserDb,
  { planned, eaten }: { planned: readonly string[]; eaten: readonly string[] },
): Promise<{ from: ISODate; dishes: CopiedDish[] } | null> {
  const standard = await standardNames(db);
  const plan = await readPlanned(db, planned);
  const wanted = new Set(eaten);
  const entries = (await db.foodEntries.bulkGet([...eaten])).filter((e): e is FoodEntry => !!e && !e.deleted);
  const dates = [...plan.map((p) => p.entry.date), ...entries.map((e) => e.date)].sort();
  const from = dates[0];
  if (from === undefined) return null;
  const dishes: CopiedDish[] = [];
  for (const date of new Set(dates)) {
    const offset = diffDays(from, date);
    if (entries.some((e) => e.date === date))
      for (const meal of await readDay(db, date)) {
        const own = meal.entries.filter((e) => wanted.has(e.id));
        for (const dish of await dishesOfEntries(db, own))
          dishes.push({ ...dish, ...planMealOfDay(meal, standard), offset });
      }
    for (const p of plan)
      if (p.entry.date === date)
        dishes.push({ ...dishOf(p), slot: p.entry.slot, mealName: p.entry.mealName, offset });
  }
  return { from, dishes };
}

/** Copied dishes with their new places, for `addPlanned`: from `date` on, all in `meal` or each in its own. */
export const placeCopied = (
  dishes: readonly CopiedDish[],
  date: ISODate,
  meal: PlanMeal | null = null,
): NewPlanned[] =>
  dishes.map(({ offset, slot, mealName, ...dish }) => ({
    ...dish,
    ...(meal ? { slot: meal.slot, mealName: meal.mealName } : { slot, mealName }),
    date: addDays(date, offset),
  }));

/** Plans a day or a week once more from `to` on (`copyOfDays`). */
export async function copyPlanDays(
  db: UserDb,
  { from, days, to }: { from: ISODate; days: number; to: ISODate },
  opts: { today: ISODate },
): Promise<Planned> {
  return addPlanned(db, placeCopied(await copyOfDays(db, { from, days }, opts), to), opts);
}

/**
 * Puts planned dishes into the app's clipboard, so the diary pastes them like something copied there: one as a row, several
 * as a whole meal. Notes have nothing to eat. Null, and the clipboard stays, without a dish.
 */
export async function copyPlannedToClipboard(
  db: UserDb,
  ids: readonly string[],
  name?: string,
): Promise<Clipboard | null> {
  const dishes = (await readPlanned(db, ids)).filter(isPlanDish);
  const [only] = dishes;
  if (!only) return null;
  const parts = dishes.map((p): DiaryPart => {
    const group = isGroup(p);
    return {
      kind: group ? 'group' : 'entry',
      items: p.items.map((i) => atFactor(i, p.entry.portions)),
      mealId: savedMealId(p),
      groupName: group && !savedMealId(p) ? groupNameOf(p) : null,
      aiAnalysisId: null,
      photoIds: null,
    };
  });
  const base = { name: (name ?? only.name).trim().slice(0, 120), copiedAt: Date.now() };
  const clip: Clipboard =
    dishes.length === 1
      ? { ...parts[0]!, ...base }
      : {
          ...base,
          kind: 'meal',
          items: partsItems(parts),
          mealId: null,
          groupName: null,
          aiAnalysisId: null,
          photoIds: null,
          parts,
        };
  await db.kv.put({ key: CLIPBOARD_KEY, value: clip });
  return clip;
}

// ---------------------------------------------------------------- into the diary

/** The saved meal a logged dish belongs to: a deleted one too, its tombstone keeps the name and the photo. */
const savedMealId = (p: PlannedEntry) => (p.kind === 'meal' ? p.entry.mealId : null);
/** One food is an entry of its own, everything else one row of its ingredients. */
const isGroup = (p: PlannedEntry) => p.kind === 'meal' || p.items.length > 1;
const groupNameOf = (p: PlannedEntry) => p.name.slice(0, 120);

export interface LoggedPlan {
  change: Change;
  /** The planned entries that are in the diary now; empty when there was nothing to log (any more). */
  logged: PlannedEntry[];
  /** The new diary entries. */
  entryIds: string[];
}

/**
 * Logs planned dishes into the diary of their day, each into its meal: the one of that name the day shows, else a new one.
 * Everything in one transaction with one undo. What is logged already, a note and a meal this device does not have are
 * left out, so a second click finds nothing to do; two devices that log the same offline write the same diary entries
 * (`planLogId`), of which the later version stays.
 */
export async function logPlanned(db: UserDb, ids: readonly string[], now = Date.now()): Promise<LoggedPlan> {
  const logged: PlannedEntry[] = [];
  const entryIds: string[] = [];
  const tables = [...planTables(db), db.diaryMeals, db.aiQueue];
  const change = await changing(db, tables, async () => {
    const standard = await standardNames(db);
    const list = (await readPlanned(db, ids)).filter((p) => !p.logged && isPlanDish(p));
    const meals = new Map<string, LogTarget>();
    // New meals logged together cannot all have been eaten now: each takes its usual time.
    const several = new Set(list.map((p) => `${p.entry.date} ${p.mealName.toLowerCase()}`)).size > 1;
    let at = now;
    for (const p of list) {
      const place = placeOf(p.entry, standard);
      const key = `${place.date} ${p.mealName.toLowerCase()}`;
      // Settled in here, not before: the meal begun for one dish is the next one's, and nobody can log it in between.
      const target = meals.get(key) ?? (await targetFor(db, place, p.mealName, several, now));
      meals.set(key, target);
      const { id, portions } = p.entry;
      const made = await logItems(db, [...p.items], target, {
        factor: portions,
        mealId: savedMealId(p),
        groupName: isGroup(p) && !savedMealId(p) ? groupNameOf(p) : null,
        groupId: planLogGroup(id),
        entryId: (n) => planLogId(id, n),
        loggedAt: at,
      });
      at += made.length;
      await patchRecord(db, 'planEntries', id, { loggedAt: now });
      entryIds.push(...made);
      logged.push(p);
    }
  });
  return { change, logged, entryIds };
}

/** Logs everything still planned for a day (`logPlanned`). */
export async function logPlanDay(db: UserDb, date: ISODate, now = Date.now()): Promise<LoggedPlan> {
  const day = await livingBetween(db, date, date);
  return logPlanned(
    db,
    day.map((p) => p.id),
    now,
  );
}

/** Where a planned meal goes in the diary: the meal of its name the day shows, the last of several, else a new one. */
async function targetFor(
  db: UserDb,
  place: PlanPlace,
  name: string,
  usualTime: boolean,
  now: number,
): Promise<LogTarget> {
  const { date, slot, mealName } = place;
  const day = await readDay(db, date);
  const found =
    day.filter((m) => sameMealName(m.name, name)).at(-1) ??
    (mealName === null ? day.find((m) => m.virtual && m.id === dayId.diaryMeal(date, slot)) : undefined);
  if (found) return prepareMealTarget(db, { date, meal: found.slot, dm: found.id }, now);
  const target = await prepareMealTarget(db, { date, meal: slot, dm: 'new', name }, now);
  return usualTime && target.create
    ? { ...target, create: { ...target.create, eatenAt: await usualEatenAt(db, place) } }
    : target;
}

// ---------------------------------------------------------------- onto a shopping list

/** An ingredient of the plan for a list: its group there, and the open entry for the same food (null: none yet). */
export type PlanShoppingRow = PlanShoppingLine & { listed: ShoppingItem | null };

/** What has to be bought for the days, one row per food. `addPlannedShopping` puts the chosen ones on the list. */
export async function readPlanShopping(
  db: UserDb,
  listId: string,
  days: readonly ISODate[],
  { today }: { today: ISODate },
): Promise<PlanShoppingRow[]> {
  const wanted = [...new Set(days)].sort();
  if (wanted.length === 0) return [];
  const plan = (await readPlan(db, wanted[0]!, wanted.at(-1)!)).filter(
    (p) => isPlanOpen(p, today) && isPlanDish(p) && wanted.includes(p.entry.date),
  );
  const ids = [...new Set(plan.flatMap((p) => p.items.flatMap((i) => i.foodId ?? [])))];
  const [own, products] = await Promise.all([db.customFoods.bulkGet(ids), db.foodCache.bulkGet(ids)]);
  const units = new Map([...own, ...products].flatMap((f) => (f?.unit ? [[f.id, f.unit] as const] : [])));
  const dishes = plan.map((p) => ({
    name: p.name,
    date: p.entry.date,
    portions: p.entry.portions,
    items: p.items,
  }));
  return matchPlanLines(db, listId, planShoppingLines(dishes, units));
}
