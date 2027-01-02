/**
 * What a person does with the week plan: the functions of `db/plan.ts` with their toasts. No React. Every one that changes
 * something offers "Rückgängig" once.
 */
import {
  addDays,
  planMealOf,
  planPortionsFor,
  type FoodEntry,
  type ISODate,
  type MealItem,
  type PlanMeal,
} from '@ft/shared';
import {
  ENRICH_TIMEOUT_MS,
  foodItem,
  planClipboard,
  readClipboardSettled,
  whileCopying,
} from '@/db/clipboard';
import type { UserDb } from '@/db/dexie';
import { atFactor, saveMealFromItems } from '@/db/entries';
import {
  addPlanned,
  changePlannedPortions,
  clearPlan,
  copyChosenTo,
  copyOfChosen,
  copyOfDays,
  copyPlanToClipboard,
  deleteChosen,
  deletePlanned,
  isPlanDish,
  logPlanDay,
  logPlanned,
  movePlanned,
  placeCopy,
  planCopyOf,
  readPlanned,
  renamePlanNote,
  type Chosen,
  type LoggedPlan,
  type NewPlanned,
  type PlanDish,
  type Planned,
  type PlannedEntry,
  type PlanPlace,
} from '@/db/plan';
import { deleteRecord } from '@/db/write';
import type { FoundDish } from '@/features/foods/foodPick';
import { getFood, rememberFood } from '@/foods/foodService';
import { fmt0, fmtDayDot, fmtDayLong } from '@/lib/format';
import { notify, notifyCopied } from '@/lib/notify';
import { notifyChanged, notifyNewSaved } from '@/lib/notifyChanged';
import { amountOf, placeName } from './week';

export interface PlanBasis {
  db: UserDb;
  today: ISODate;
  /** `settings.mealNames`. */
  standard: readonly string[];
}

const count = (n: number) => `${fmt0(n)} Einträge`;
const named = (name: string, n = 1) => (n === 1 ? `„${name}“` : count(n));
const tellPast = () => void notify('Vergangene Tage lassen sich nicht planen');

/** Where new entries went: the place of the only one, the day of several, else nothing. */
function whereTo(places: readonly PlanPlace[], standard: readonly string[]): string {
  const [first] = places;
  if (!first) return '';
  if (places.length === 1) return `: ${placeName(first, standard)}`;
  return places.every((p) => p.date === first.date) ? `: ${fmtDayLong(first.date)}` : '';
}

async function tellPlanned(
  { db, standard }: PlanBasis,
  { change, ids, skipped }: Planned,
  what: string,
  word: 'geplant' | 'eingefügt' | 'kopiert',
): Promise<string[]> {
  if (ids.length === 0) {
    if (skipped > 0) tellPast();
    return [];
  }
  const places = (await readPlanned(db, ids)).map((p) => p.entry);
  notifyChanged(db, what, change, {
    message: `${what} ${word}${whereTo(places, standard)}`,
    ...(skipped > 0 ? { description: 'Vergangene Tage ausgelassen' } : {}),
  });
  return ids;
}

// ---------------------------------------------------------------- into the plan

/** The full nutrients of a food of the database, if they come in time; the row of the search has the main ones. */
async function fullDish(db: UserDb, { food, items, mealId, name }: FoundDish): Promise<PlanDish> {
  if (mealId) return { name, mealId, items: null, portions: 1 };
  if (!food) return { name, mealId: null, items, portions: 1 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const full = await Promise.race([
    getFood(db, food.food.id).catch(() => null),
    new Promise<null>((done) => (timer = setTimeout(() => done(null), ENRICH_TIMEOUT_MS))),
  ]);
  clearTimeout(timer);
  await rememberFood(db, full ?? food.food);
  return { name, mealId: null, items: [foodItem(full ?? food.food, food.amount)], portions: 1 };
}

export async function planFound(basis: PlanBasis, dish: FoundDish, place: PlanPlace) {
  if (place.date < basis.today) return tellPast();
  const list = [{ ...(await fullDish(basis.db, dish)), ...place }];
  await tellPlanned(basis, await addPlanned(basis.db, list, basis), named(dish.name), 'geplant');
}

/** Saved meals for a day, each in the meal it is mostly logged into, a new one in the last standard meal. */
export async function planMeals(
  basis: PlanBasis,
  meals: readonly { id: string; name: string; usual: string | undefined }[],
  date: ISODate,
) {
  const list = meals.map(({ id, name, usual }) => ({
    ...{ name, mealId: id, items: null, portions: 1, date },
    ...(usual ? planMealOf(usual, basis.standard) : { slot: basis.standard.length - 1, mealName: null }),
  }));
  await tellPlanned(
    basis,
    await addPlanned(basis.db, list, basis),
    named(meals[0]?.name ?? '', meals.length),
    'geplant',
  );
}

export async function planNote(basis: PlanBasis, text: string, place: PlanPlace) {
  const note: NewPlanned = { name: text, mealId: null, items: null, portions: 1, ...place };
  await tellPlanned(basis, await addPlanned(basis.db, [note], basis), named(text), 'geplant');
}

/** Pastes what was copied, here or anywhere in the app; `meal` null: each in its meal, a food in its usual one. */
export async function pastePlan(
  basis: PlanBasis,
  date: ISODate,
  meal: PlanMeal | null,
  usual: (dish: PlanDish) => PlanMeal,
) {
  const clip = planClipboard(await readClipboardSettled(basis.db));
  if (!clip) return;
  const copy = await planCopyOf(basis.db, clip, usual);
  const list = placeCopy(copy, date, meal, basis.standard);
  await tellPlanned(basis, await addPlanned(basis.db, list, basis), named(clip.name), 'eingefügt');
}

// ---------------------------------------------------------------- moving and copying

/** What is dragged or moved by a key: `grabbed` goes to `to`, the others along (`movePlanned`). */
export interface Grab {
  planned: readonly PlannedEntry[];
  grabbed: PlannedEntry;
  to: PlanPlace;
  before?: string | null;
  copy?: boolean;
}

/** Null when nothing changed, else the ids of what stands in the new place. */
export async function movePlan(
  { db, today, standard }: PlanBasis,
  { planned, grabbed, to, before, copy = false }: Grab,
): Promise<string[] | null> {
  const ids = planned.map((p) => p.entry.id);
  const move = { grabbed: grabbed.entry.id, to, before, copy };
  const done = await movePlanned(db, ids, move, { today });
  if (!done) {
    tellPast();
    return null;
  }
  if (done.change.length === 0) return null;
  const what = named(grabbed.name, done.ids.length);
  const places = (await readPlanned(db, done.ids)).map((p) => p.entry);
  notifyChanged(db, what, done.change, {
    message: `${what} ${copy ? 'kopiert' : 'verschoben'}${whereTo(places, standard)}`,
  });
  return done.ids;
}

/** Plans eaten or past things once more somewhere else. */
export async function copyTo(basis: PlanBasis, chosen: Chosen, grabbed: Chosen, name: string, to: PlanPlace) {
  const done = await copyChosenTo(basis.db, chosen, { grabbed, to }, basis);
  await tellPlanned(basis, done, named(name, Math.max(1, done.ids.length)), 'kopiert');
}

export async function copyChosen({ db }: PlanBasis, chosen: Chosen, name: string): Promise<boolean> {
  const stored = await whileCopying(
    (async () => {
      const copy = await copyOfChosen(db, chosen);
      return !!copy && !!(await copyPlanToClipboard(db, name, { dishes: copy.dishes, week: false }));
    })(),
  );
  if (stored) notifyCopied(name);
  return stored;
}

export async function copyFound({ db }: PlanBasis, found: FoundDish, meal: PlanMeal) {
  await whileCopying(
    (async () => {
      const dish = await fullDish(db, found);
      await copyPlanToClipboard(db, found.name, { dishes: [{ ...dish, ...meal, offset: 0 }], week: false });
    })(),
  );
  notifyCopied(found.name);
}

export async function copyDays({ db, today }: PlanBasis, from: ISODate, days: 1 | 7) {
  const name = days === 1 ? fmtDayLong(from) : weekName(from);
  const stored = await whileCopying(
    (async () => {
      const dishes = await copyOfDays(db, { from, days }, { today });
      return copyPlanToClipboard(db, name, { dishes, week: days === 7 });
    })(),
  );
  if (stored) notifyCopied(name);
}
const weekName = (monday: ISODate) => `Woche ab ${fmtDayDot(monday)}`;

/** The week once more in the next one; true when something was planned there. */
export async function copyWeekOn(basis: PlanBasis, monday: ISODate): Promise<boolean> {
  const dishes = await copyOfDays(basis.db, { from: monday, days: 7 }, basis);
  const list = placeCopy({ dishes, week: true }, addDays(monday, 7), null, basis.standard);
  const done = await addPlanned(basis.db, list, basis);
  const what = named(weekName(monday));
  return (await tellPlanned(basis, done, what, 'kopiert')).length > 0;
}

// ---------------------------------------------------------------- changing one

export async function stepPortions({ db }: PlanBasis, p: PlannedEntry, by: number) {
  await tellAmount(db, p, await changePlannedPortions(db, p.entry.id, { by }));
}
export async function setGrams({ db }: PlanBasis, p: PlannedEntry, grams: number) {
  const to = planPortionsFor(p.items, grams);
  if (to !== null) await tellAmount(db, p, await changePlannedPortions(db, p.entry.id, { to }));
}
async function tellAmount(db: UserDb, { entry, name }: PlannedEntry, change: Planned['change']) {
  const [now] = await readPlanned(db, [entry.id]);
  if (change.length > 0 && now)
    notifyChanged(db, `„${name}“`, change, { message: `„${name}“: ${amountOf(now)}` });
}

export async function renameNote({ db }: PlanBasis, { entry }: PlannedEntry, text: string) {
  const change = await renamePlanNote(db, entry.id, text);
  if (change.length > 0) notifyChanged(db, 'Notiz', change);
}

// ---------------------------------------------------------------- removing

export async function removeChosen({ db, today }: PlanBasis, chosen: Chosen, name: string, n: number) {
  const change = await deleteChosen(db, chosen, { today });
  if (change.length > 0) notifyChanged(db, named(name, n), change, { message: `${named(name, n)} gelöscht` });
}

export async function clearDays({ db, today }: PlanBasis, from: ISODate, to: ISODate) {
  const change = await clearPlan(db, from, to, { today });
  if (change.length === 0) return;
  const what = from === to ? fmtDayLong(from) : weekName(from);
  notifyChanged(db, what, change, { message: `${what} geleert` });
}

/** One entry of the plan, of a past day too (the diary's suggestions). */
export async function removePlanned({ db }: PlanBasis, { entry, name }: PlannedEntry) {
  const change = await deletePlanned(db, [entry.id]);
  if (change.length > 0) notifyChanged(db, named(name), change, { message: `${named(name)} gelöscht` });
}

// ---------------------------------------------------------------- into the diary, and a meal of it

function tellLogged({ db, standard }: PlanBasis, { change, logged }: LoggedPlan) {
  const [first] = logged;
  if (!first) return;
  const what = named(first.name, logged.length);
  const where = logged.length === 1 ? ` in ${placeName(first.entry, standard).split(',')[0]}` : '';
  notifyChanged(db, what, change, { message: `${what}${where} eingetragen` });
}
export const logOne = async (basis: PlanBasis, { entry }: PlannedEntry) =>
  tellLogged(basis, await logPlanned(basis.db, [entry.id]));
/** "Tag übernehmen": everything still planned for the day. */
export const logDay = async (basis: PlanBasis, date: ISODate) =>
  tellLogged(basis, await logPlanDay(basis.db, date));

/** The ingredients of chosen entries in the amounts they have. */
export const itemsOf = (planned: readonly PlannedEntry[], eaten: readonly FoodEntry[]): MealItem[] => [
  ...planned.filter(isPlanDish).flatMap((p) => p.items.map((i) => atFactor(i, p.entry.portions))),
  ...eaten,
];
export async function saveChosen({ db }: PlanBasis, name: string, items: readonly MealItem[]) {
  const id = await saveMealFromItems(db, name, items, null);
  notifyNewSaved(db, name, () => deleteRecord(db, 'meals', id));
}
