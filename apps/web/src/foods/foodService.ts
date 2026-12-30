/**
 * Finding foods, on the device first:
 *   - BLS (offline index), the user's own foods and every product used before (food cache)
 *   - Open Food Facts via the server when online (search and barcode)
 * BLS foods are enriched with the full 138 components from the server when reachable, so diary
 * entries store complete nutrients for later micronutrient reports; offline the compact set is used.
 */
import {
  addDays,
  comparePinned,
  type CustomFood,
  currentPortion,
  defaultPortion,
  type Food,
  type FoodEntry,
  foodIds,
  type FoodPortion,
  get,
  type IndexedItem,
  indexItem,
  isBaseUnit,
  latestPortions,
  type Meal,
  N,
  type Pin,
  type PinUsage,
  type Portion,
  portionsFor,
  search,
  searchKey,
  suggestQuery,
} from '@ft/shared';
import { per100Amount, type FoodAmount } from '@/db/clipboard';
import { currentFoods, mealWithCurrentFoods, withCurrentFood } from '@/db/currentFood';
import type { CachedFood, UserDb } from '@/db/dexie';
import { pinKey } from '@/db/pins';
import { endpoints, OfflineError, ApiError, TimeoutError } from '@/lib/api';
import { fmt2, fmtWeight } from '@/lib/format';
import { loadBls } from './bls';

export function customToFood(c: CustomFood): Food {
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

/**
 * Filter for the "Eigene" tab: own foods by name or brand, saved meals by name or ingredient.
 * Umlauts and accents fold (`normalize`, then "ae" → "a"), so "kase", "kaese" and "käse" all find
 * "Käse"; an empty query keeps everything.
 */
export function filterOwn(
  query: string,
  custom: readonly CustomFood[],
  meals: readonly Meal[],
): { custom: CustomFood[]; meals: Meal[] } {
  const q = searchKey(query);
  if (!q) return { custom: [...custom], meals: [...meals] };
  const hit = (text: string | null | undefined) => !!text && searchKey(text).includes(q);
  return {
    custom: custom.filter((c) => hit(c.name) || hit(c.brand)),
    meals: meals.filter((m) => hit(m.name) || m.items.some((i) => hit(i.name))),
  };
}

export async function rememberFood(db: UserDb, food: Food): Promise<void> {
  if (food.source === 'custom') return;
  const cached: CachedFood = { ...food, lastUsedAt: Date.now() };
  await db.foodCache.put(cached);
}

/** Barcodes (EAN-13 and the UPC-A form) of the person's own foods that have one. */
export function ownBarcodes(custom: readonly Pick<CustomFood, 'barcode' | 'deleted'>[]): Set<string> {
  const out = new Set<string>();
  for (const c of custom) {
    if (c.deleted || !c.barcode) continue;
    out.add(c.barcode);
    if (c.barcode.length === 13 && c.barcode.startsWith('0')) out.add(c.barcode.slice(1));
    if (c.barcode.length === 12) out.add(`0${c.barcode}`);
  }
  return out;
}

/** An Open Food Facts product whose barcode one of the person's own foods carries (its corrected copy). */
export function shadowedByOwn(
  food: Pick<Food, 'source' | 'sourceId'>,
  corrected: ReadonlySet<string>,
): boolean {
  return food.source === 'off' && !!food.sourceId && corrected.has(food.sourceId);
}

/** How often (and when last) each food was logged, from `recentAndFrequent`. */
export type FoodUsage = Map<string, { count: number; lastLoggedAt: number; last?: FoodEntry }>;

/**
 * Ranking boost for foods the user logged before: enough to put a used "Brötchen, Weizen" above an
 * unused exact match "Brötchen" (≈ 40 points apart), growing a little with the number of entries.
 */
export function usageBoost(usage: FoodUsage | undefined, foodId: string): number {
  const used = usage?.get(foodId);
  return used ? 60 + Math.min(30, used.count * 6) : 0;
}

/**
 * Own foods and saved meals rank above database foods, also above an exact database name when
 * they only add a word ("Hafer Flocken Bio" before "Hafer Flocken"). Same value in the AI search.
 */
const OWN_BOOST = 55;
/** Products used before (food cache) a little above new ones. */
const CACHED_BOOST = 15;
/**
 * The points of a pinned match. They only decide where a pinned food stands that matches through a typo while
 * others match properly: every other pinned match leads the list whatever its points (`pinnedMatchesFirst`).
 */
export const PIN_BOOST = 45;

/** `PIN_BOOST` for a pinned food or meal (`pins`: `pinKey`s of the pins as the list was shown). */
export function pinBoost(pins: ReadonlySet<string> | undefined, kind: 'food' | 'meal', id: string): number {
  return pins?.has(pinKey({ kind, ref: id })) ? PIN_BOOST : 0;
}

/** One row of the search: a food or a saved meal. */
export type SearchRow =
  | { kind: 'food'; id: string; food: Food; score: number; fuzzy?: boolean }
  | { kind: 'meal'; id: string; meal: Meal; score: number; fuzzy?: boolean };

/**
 * The matches of a typed text in their order: the pinned ones first (as in the training search), each part by
 * score. A pinned one found only through a typo leads only while nothing (`all`) matches properly.
 */
function pinnedMatchesFirst(
  rows: readonly SearchRow[],
  pins: ReadonlySet<string> | undefined,
  all: readonly SearchRow[] = rows,
): SearchRow[] {
  const onlyTypos = all.every((r) => r.fuzzy);
  const leads = (r: SearchRow) =>
    (onlyTypos || !r.fuzzy) &&
    !!pins?.has(pinKey({ kind: r.kind, ref: r.kind === 'meal' ? r.meal.id : r.id }));
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  return [...sorted.filter(leads), ...sorted.filter((r) => !leads(r))];
}

export interface LocalSearchResult {
  rows: SearchRow[];
  /** The query with typos corrected ("jogurt" → "Joghurt"), when a word matched nothing. */
  suggestion: string | null;
}

type MealSearchable = { id: string; name: string; keywords: string; source: 'meal'; meal: Meal };

/** Indexes of the own data, rebuilt only when it changed (the search runs on every keystroke). */
let ownCache: { sig: string; foods: IndexedItem<Food>[]; meals: IndexedItem<MealSearchable>[] } | null = null;

function ownIndexes(foods: Food[], meals: Meal[]) {
  // Nutrients and portions are part of the signature: an edited own food must show its new values.
  const sig = [
    ...foods.map(
      (f) =>
        `${f.id}:${f.name}:${f.brand ?? ''}:${f.unit}:${Object.entries(f.nutrients).join('/')}:${f.portions.map((p) => `${p.label}=${p.grams}`).join('/')}`,
    ),
    '|',
    // The ingredients as their foods are now: they change without the meal.
    ...meals.map(
      (m) =>
        `${m.id}:${m.updatedAt}:${m.items.map((i) => `${i.name}=${get(i.nutrients, N.kcal)}`).join('/')}`,
    ),
  ].join(',');
  if (ownCache?.sig !== sig) {
    ownCache = {
      sig,
      foods: foods.map(indexItem),
      meals: meals.map((meal) =>
        indexItem({
          id: `meal:${meal.id}`,
          name: meal.name,
          keywords: meal.items.map((i) => i.name).join(' '),
          source: 'meal' as const,
          meal,
        }),
      ),
    };
  }
  return ownCache;
}

/**
 * Local search: BLS + own foods + cached products (+ saved meals with `meals`), ranked together.
 * Own foods, meals and cached products get a boost, and with `usage` everything logged before ranks
 * first; with `pins` (the pins as the list was shown) the pinned matches stand above all others. Only matches
 * count (`search` skips non-matching items), so usage and pins never bring in unrelated foods.
 */
export async function searchLocal(
  db: UserDb,
  query: string,
  limit = 40,
  usage?: FoodUsage,
  opts: { meals?: boolean; pins?: ReadonlySet<string> } = {},
): Promise<LocalSearchResult> {
  const [bls, custom, cached, meals] = await Promise.all([
    loadBls().catch(() => null),
    db.customFoods.filter((f) => !f.deleted).toArray(),
    db.foodCache.where('id').startsWith('off:').toArray(),
    opts.meals ? db.meals.filter((m) => !m.deleted).toArray() : Promise.resolve([] as Meal[]),
  ]);
  // An own copy of a database product ("Werte korrigieren", same barcode) replaces it in the results.
  const corrected = ownBarcodes(custom);
  const known = new Map([...custom, ...cached].map((f) => [f.id, f]));
  const own = ownIndexes(
    [...custom.map(customToFood), ...cached.filter((f) => !shadowedByOwn(f, corrected))],
    meals.map((m) => mealWithCurrentFoods(m, known)),
  );
  const { pins } = opts;
  const used = (f: Food) => usageBoost(usage, f.id) + pinBoost(pins, 'food', f.id);
  const boost = (f: Food) => (f.source === 'custom' ? OWN_BOOST : CACHED_BOOST) + used(f);
  // All matches, cut to `limit` at the end: a pinned one counts however few points it has.
  const foodHits = [
    ...search(own.foods, query, Infinity, boost),
    ...(bls ? search(bls.index, query, Infinity, used) : []),
  ];
  const seen = new Set<string>();
  const rows: SearchRow[] = foodHits
    .filter((h) => (seen.has(h.item.id) ? false : (seen.add(h.item.id), true)))
    .map((h) => ({
      kind: 'food' as const,
      id: h.item.id,
      food: h.item,
      score: h.score,
      fuzzy: h.fuzzy,
    }));
  for (const h of search(own.meals, query, Infinity, (m) => OWN_BOOST + pinBoost(pins, 'meal', m.meal.id))) {
    rows.push({ kind: 'meal', id: h.item.id, meal: h.item.meal, score: h.score, fuzzy: h.fuzzy });
  }
  const indexes = [own.foods, own.meals, ...(bls ? [bls.index] : [])];
  return { rows: pinnedMatchesFirst(rows, pins).slice(0, limit), suggestion: suggestQuery(indexes, query) };
}

/**
 * Online products (Open Food Facts) sorted into the local results by the same ranking: a product
 * that is a better match than a database food stands above it (below the `keptRows`). Products
 * already in the list stay where they are; products OFF found by other fields (ingredients) follow
 * at the end.
 */
export function mergeOnline(
  rows: SearchRow[],
  online: Food[],
  query: string,
  usage?: FoodUsage,
  /** Barcodes of the person's own foods: products with one of them stay out (the own copy is in `rows`). */
  corrected: ReadonlySet<string> = new Set(),
  /**
   * How many of the first rows keep their place: the rows the person already sees when the online
   * answer arrives must not jump away under the finger. Only what follows is mixed by rank.
   */
  keptRows = 0,
  /** The pins as the list was shown (`pinKey`s): a pinned product leads what follows the `keptRows`. */
  pins?: ReadonlySet<string>,
): SearchRow[] {
  const ids = new Set(rows.map((r) => r.id));
  const fresh = online.filter((f) => !ids.has(f.id) && !shadowedByOwn(f, corrected));
  if (fresh.length === 0) return rows;
  // The server picked these for the query: a brand it found through a typo ranks, too.
  const ranked = search(
    fresh.map(indexItem),
    query,
    fresh.length,
    (f) => usageBoost(usage, f.id) + pinBoost(pins, 'food', f.id),
    { allTypos: true },
  );
  const matched = new Set(ranked.map((h) => h.item.id));
  const keep = Math.max(0, Math.min(rows.length, keptRows));
  const found = ranked.map((h) => ({
    kind: 'food' as const,
    id: h.item.id,
    food: h.item,
    score: h.score,
    fuzzy: h.fuzzy,
  }));
  const merged = pinnedMatchesFirst([...rows.slice(keep), ...found], pins, [...rows, ...found]);
  const rest = fresh
    .filter((f) => !matched.has(f.id))
    .map((f) => ({ kind: 'food' as const, id: f.id, food: f, score: 0 }));
  return [...rows.slice(0, keep), ...merged, ...rest];
}

/** An amount to show with a search result, with its energy. */
export interface RowAmount {
  label: string;
  kcal: number;
}

/**
 * The amount a food was logged with last, its portion as it is offered now: one whose weight was changed since
 * counts with the new weight, as on the food page (`currentPortion`).
 */
function lastAmount(food: Food, usage?: FoodUsage, userPortions?: readonly Portion[]): FoodAmount | null {
  const last = usage?.get(food.id)?.last;
  if (!last || last.source === 'quick' || last.grams === null || !(last.grams > 0)) return null;
  if (!last.portionLabel || last.portionGrams === null || !(last.portionGrams > 0))
    return { portionLabel: food.unit === 'ml' ? '1 ml' : '1 g', portionGrams: 1, quantity: last.grams };
  const portion = currentPortion(portionsFor(food, userPortions), {
    label: last.portionLabel,
    grams: last.portionGrams,
  });
  return { portionLabel: portion.label, portionGrams: portion.grams, quantity: last.quantity };
}

/**
 * The amount a search row shows: the last logged amount, else the person's own portion, else the
 * food's first portion that is not the whole package (OFF serving, own food portion); null shows the
 * values per 100 g.
 */
export function rowAmount(
  food: Food,
  usage?: FoodUsage,
  userPortions?: readonly Portion[],
): RowAmount | null {
  const kcalPer100 = get(food.nutrients, N.kcal);
  const unit = food.unit === 'ml' ? 'ml' : 'g';
  const last = lastAmount(food, usage, userPortions);
  if (last) {
    const grams = last.portionGrams * last.quantity;
    const label = isBaseUnit({ label: last.portionLabel })
      ? fmtWeight(grams, unit)
      : `${fmt2(last.quantity)} × ${last.portionLabel}`;
    return { label, kcal: (kcalPer100 * grams) / 100 };
  }
  // The person's own portion, the product's serving or the piece it is counted in; never a whole
  // package (2.480 kcal for a cheese says nothing) and never a household measure.
  const portion = defaultPortion(portionsFor(food, userPortions));
  if (portion && portion.grams > 0) {
    const label = /\d\s*(k?g|m?l)\b/i.test(portion.label)
      ? portion.label
      : `${portion.label} (${fmtWeight(portion.grams, unit)})`;
    return { label, kcal: (kcalPer100 * portion.grams) / 100 };
  }
  return null;
}

/**
 * The amount a search row copies and its "+" logs (the one `rowAmount` shows): the last logged amount,
 * else the person's own portion or the food's serving, else 100 g (or 100 ml).
 */
export function rowFoodAmount(food: Food, usage?: FoodUsage, userPortions?: readonly Portion[]): FoodAmount {
  const last = lastAmount(food, usage, userPortions);
  if (last) return last;
  const portion = defaultPortion(portionsFor(food, userPortions));
  if (portion && portion.grams > 0)
    return { portionLabel: portion.label, portionGrams: portion.grams, quantity: 1 };
  return per100Amount(food);
}

export async function searchOnline(
  query: string,
  signal?: AbortSignal,
): Promise<{ foods: Food[]; limited: boolean }> {
  return endpoints.searchOff(query, signal);
}

/** Resolves a food by id from the device, enriching BLS/OFF data from the server if possible. */
export async function getFood(db: UserDb, id: string, opts: { enrich?: boolean } = {}): Promise<Food | null> {
  return (await findFood(db, id, opts)).food;
}

/**
 * Why `findFood` found nothing: `not_found` it does not exist (the server said so, or an own food was
 * deleted), `offline` the server could not be asked, `not_on_device` an own food this device does not
 * have (it may not have synced yet).
 */
export type FoodMiss = 'not_found' | 'offline' | 'not_on_device';

/** `getFood` that also says why a food is missing (for the "nicht gefunden" page). */
export async function findFood(
  db: UserDb,
  id: string,
  opts: { enrich?: boolean } = {},
): Promise<{ food: Food; miss: null } | { food: null; miss: FoodMiss }> {
  const found = (food: Food) => ({ food, miss: null }) as const;
  const missing = (miss: FoodMiss) => ({ food: null, miss }) as const;
  if (!id.startsWith('bls:') && !id.startsWith('off:')) {
    const c = await db.customFoods.get(id);
    if (!c) return missing('not_on_device');
    return c.deleted ? missing('not_found') : found(customToFood(c));
  }
  const cached = await db.foodCache.get(id);
  // BLS foods are complete in the cache once enriched (more keys than the compact set).
  if (cached && (id.startsWith('off:') || Object.keys(cached.nutrients).length > 15)) return found(cached);
  let local: Food | null = cached ?? null;
  // The catalog file can be missing offline before the first precache: then only the server knows.
  if (!local && id.startsWith('bls:')) local = (await loadBls().catch(() => null))?.foods.get(id) ?? null;
  if (opts.enrich === false) return local ? found(local) : missing('offline');
  try {
    const { food } = await endpoints.food(id, local ? 2500 : 8000);
    await db.foodCache.put({ ...food, lastUsedAt: cached?.lastUsedAt ?? 0 });
    return found(food);
  } catch (e) {
    if (local) return found(local);
    return missing(e instanceof ApiError && e.status === 404 ? 'not_found' : 'offline');
  }
}

export type BarcodeResult =
  | { status: 'found'; food: Food }
  | { status: 'not_found' }
  | { status: 'offline' }
  | { status: 'timeout' }
  | { status: 'error'; message: string };

export async function lookupBarcode(db: UserDb, raw: string): Promise<BarcodeResult> {
  const ean = raw.replace(/\D/g, '');
  // UPC-A (12 digits) and EAN-13 with a leading zero are the same code; own foods may hold either.
  const variants =
    ean.length === 12
      ? [`0${ean}`, ean]
      : ean.length === 13 && ean.startsWith('0')
        ? [ean, ean.slice(1)]
        : [ean];
  // Of several with the code the one created last: a food restored from the trash never takes the scan from the
  // one that was made in its place (ids are ordered by time).
  const [custom] = (
    await db.customFoods
      .where('barcode')
      .anyOf(variants)
      .filter((f) => !f.deleted)
      .toArray()
  ).sort((a, b) => (a.id < b.id ? 1 : -1));
  if (custom) return { status: 'found', food: customToFood(custom) };
  for (const v of variants) {
    const cached = await db.foodCache.get(foodIds.off(v));
    if (cached) return { status: 'found', food: cached };
  }
  try {
    const { food } = await endpoints.barcode(ean);
    await rememberFood(db, food);
    return { status: 'found', food };
  } catch (e) {
    if (e instanceof OfflineError) return { status: 'offline' };
    if (e instanceof TimeoutError) return { status: 'timeout' };
    if (e instanceof ApiError && e.status === 404) return { status: 'not_found' };
    return { status: 'error', message: e instanceof ApiError ? e.code : 'unknown' };
  }
}

/** User-defined portions for a food, one per name (`latestPortions`). */
export async function userPortions(db: UserDb, foodId: string): Promise<(Portion & { id: string })[]> {
  const list: FoodPortion[] = await db.foodPortions
    .where('foodId')
    .equals(foodId)
    .filter((p) => !p.deleted)
    .toArray();
  return latestPortions(list).map((p) => ({ id: p.id, label: p.label, grams: p.grams }));
}

/** A food of the history: `name`, `brand` and `last` with the food as it is now (`withCurrentFood`). */
export interface RecentFood {
  foodId: string;
  name: string;
  brand: string | null;
  /** The last logging: its amount, with the values of now. */
  last: FoodEntry;
  count: number;
}

/**
 * Filter for "Häufig" and "Kürzlich" while a text is typed: the foods of the tab whose name or brand
 * contains it (folded like `filterOwn`); an empty query keeps everything.
 */
export function filterRecent(query: string, items: readonly RecentFood[]): RecentFood[] {
  const q = searchKey(query);
  if (!q) return [...items];
  const hit = (text: string | null | undefined) => !!text && searchKey(text).includes(q);
  return items.filter((r) => hit(r.name) || hit(r.brand));
}

/** How often (groups in the last 90 days) and when last each saved meal was logged. */
export type MealUsage = Map<string, { count: number; lastLoggedAt: number }>;

/**
 * "Kürzlich" (most recent first) and "Häufig" (most logged in the last 90 days), derived from
 * the diary so they sync across devices for free. `usage` covers every food of that period (also
 * those logged once) and feeds the search ranking; `mealUsage` counts the groups logged from each saved
 * meal (the order among pinned meals). The foods come with their name, brand and values of now, not the
 * copies in the entries (`db/currentFood.ts`).
 */
export async function recentAndFrequent(
  db: UserDb,
  today: string,
): Promise<{ recent: RecentFood[]; frequent: RecentFood[]; usage: FoodUsage; mealUsage: MealUsage }> {
  const from = addDays(today, -90);
  const all90 = await db.foodEntries
    .where('date')
    .aboveOrEqual(from)
    .filter((e) => !e.deleted)
    .toArray();
  const entries = all90.filter((e) => e.foodId !== null);
  const byFood = new Map<string, RecentFood>();
  for (const e of entries) {
    const r = byFood.get(e.foodId!);
    if (!r) byFood.set(e.foodId!, { foodId: e.foodId!, name: e.name, brand: e.brand, last: e, count: 1 });
    else {
      r.count++;
      if (e.loggedAt > r.last.loggedAt) r.last = e;
    }
  }
  const foods = await currentFoods(db, byFood.keys());
  const all = [...byFood.values()].map((r): RecentFood => {
    const last = withCurrentFood(r.last, foods);
    return { ...r, name: last.name, brand: last.brand, last };
  });
  const usage: FoodUsage = new Map(
    all.map((r) => [r.foodId, { count: r.count, lastLoggedAt: r.last.loggedAt, last: r.last }]),
  );
  // A meal counts once per logging (its group), not once per ingredient.
  const mealGroups = new Map<string, { groups: Set<string>; lastLoggedAt: number }>();
  for (const e of all90) {
    if (!e.mealId) continue;
    const m = mealGroups.get(e.mealId) ?? { groups: new Set<string>(), lastLoggedAt: 0 };
    m.groups.add(e.groupId ?? e.id);
    m.lastLoggedAt = Math.max(m.lastLoggedAt, e.loggedAt);
    mealGroups.set(e.mealId, m);
  }
  const mealUsage: MealUsage = new Map(
    [...mealGroups].map(([id, m]) => [id, { count: m.groups.size, lastLoggedAt: m.lastLoggedAt }]),
  );
  return {
    usage,
    mealUsage,
    recent: [...all].sort((a, b) => b.last.loggedAt - a.last.loggedAt).slice(0, 40),
    frequent: all
      .filter((r) => r.count >= 2)
      .sort((a, b) => b.count - a.count || b.last.loggedAt - a.last.loggedAt)
      .slice(0, 40),
  };
}

// ---------------------------------------------------------------- pinned things in the tabs (plan D12)

/** How a pinned food was used, for `comparePinned` / `pinnedFirst`. */
export function foodPinUsage(usage: FoodUsage | undefined, id: string, name: string): PinUsage {
  const u = usage?.get(id);
  return { name, uses: u?.count ?? 0, lastAt: u?.lastLoggedAt ?? null };
}

/** How a pinned saved meal was used. */
export function mealPinUsage(usage: MealUsage | undefined, meal: Pick<Meal, 'id' | 'name'>): PinUsage {
  const u = usage?.get(meal.id);
  return { name: meal.name, uses: u?.count ?? 0, lastAt: u?.lastLoggedAt ?? null };
}

/**
 * The foods of pinned food ids that this device has: own foods (not deleted), products in the food cache,
 * BLS foods (cache or the offline catalog). A catalog product that is missing is fetched after the sync
 * (`ensurePinnedFoods`); until then its row shows the pin's name.
 */
export async function pinnedFoods(db: UserDb, ids: readonly string[]): Promise<Map<string, Food>> {
  const out = new Map<string, Food>();
  let bls: Awaited<ReturnType<typeof loadBls>> | null | undefined;
  for (const id of ids) {
    if (!id.startsWith('bls:') && !id.startsWith('off:')) {
      const c = await db.customFoods.get(id);
      if (c && !c.deleted) out.set(id, customToFood(c));
      continue;
    }
    const cached = await db.foodCache.get(id);
    if (cached) {
      out.set(id, cached);
      continue;
    }
    if (id.startsWith('bls:')) {
      if (bls === undefined) bls = await loadBls().catch(() => null);
      const food = bls?.foods.get(id);
      if (food) out.set(id, food);
    }
  }
  return out;
}

/**
 * A row of the tabs "Häufig" and "Kürzlich": a food from the history (its "+" logs the last amount), a
 * pinned food never logged in the period (its "+" logs `rowFoodAmount`), a pinned saved meal, or a pinned
 * catalog product this device does not have yet (`missing`: the pin's name, no values).
 */
export type FoodTabRow =
  | { kind: 'recent'; id: string; recent: RecentFood }
  | { kind: 'food'; id: string; food: Food }
  | { kind: 'meal'; id: string; meal: Meal }
  | { kind: 'missing'; id: string; foodId: string; name: string };

/**
 * "Häufig" (plan D12): every pinned food and saved meal first (also never logged ones), ordered by
 * `comparePinned`, then the frequent foods as before without them. `pins` are the pins as the list was
 * shown (D5); `foods` what `pinnedFoods` found, `meals` the saved meals the list may show.
 */
export function frequentRows({
  frequent,
  pins,
  usage,
  mealUsage,
  foods,
  meals,
}: {
  frequent: readonly RecentFood[];
  pins: readonly Pick<Pin, 'kind' | 'ref' | 'name'>[];
  usage: FoodUsage;
  mealUsage: MealUsage;
  foods: ReadonlyMap<string, Food>;
  meals: readonly Meal[];
}): FoodTabRow[] {
  const pinned: { row: FoodTabRow; use: PinUsage }[] = [];
  const pinnedFoodIds = new Set<string>();
  for (const p of pins) {
    if (p.kind === 'food') {
      const u = usage.get(p.ref);
      const food = foods.get(p.ref);
      let row: FoodTabRow | null = null;
      if (u?.last)
        row = {
          kind: 'recent',
          id: p.ref,
          recent: { foodId: p.ref, name: u.last.name, brand: u.last.brand, last: u.last, count: u.count },
        };
      else if (food) row = { kind: 'food', id: p.ref, food };
      // A deleted own food stays out; a product not fetched yet shows by its pin's name.
      else if (p.ref.startsWith('off:') || p.ref.startsWith('bls:'))
        row = { kind: 'missing', id: p.ref, foodId: p.ref, name: p.name };
      if (!row) continue;
      pinnedFoodIds.add(p.ref);
      pinned.push({ row, use: foodPinUsage(usage, p.ref, row.kind === 'recent' ? row.recent.name : p.name) });
    } else if (p.kind === 'meal') {
      const meal = meals.find((m) => m.id === p.ref);
      if (meal)
        pinned.push({
          row: { kind: 'meal', id: `meal:${meal.id}`, meal },
          use: mealPinUsage(mealUsage, meal),
        });
    }
  }
  pinned.sort((a, b) => comparePinned(a.use, b.use));
  return [
    ...pinned.map((p) => p.row),
    ...frequent
      .filter((r) => !pinnedFoodIds.has(r.foodId))
      .map((recent): FoodTabRow => ({ kind: 'recent', id: recent.foodId, recent })),
  ];
}

/** "Kürzlich": purely by the last logging, no pinned block (a pinned food keeps its place and its mark). */
export const recentRows = (recent: readonly RecentFood[]): FoodTabRow[] =>
  recent.map((r) => ({ kind: 'recent', id: r.foodId, recent: r }));

/** The tab rows whose name (or brand, or a meal's ingredient) contains the typed text (as `filterRecent`). */
export function filterTabRows(query: string, rows: readonly FoodTabRow[]): FoodTabRow[] {
  const q = searchKey(query);
  if (!q) return [...rows];
  const hit = (text: string | null | undefined) => !!text && searchKey(text).includes(q);
  return rows.filter((r) =>
    r.kind === 'recent'
      ? hit(r.recent.name) || hit(r.recent.brand)
      : r.kind === 'food'
        ? hit(r.food.name) || hit(r.food.brand)
        : r.kind === 'meal'
          ? hit(r.meal.name) || r.meal.items.some((i) => hit(i.name))
          : hit(r.name),
  );
}
