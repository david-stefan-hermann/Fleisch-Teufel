/** The rows of the foods list: every food the device knows, what was eaten of it, and its values for an amount. */
import {
  defaultPortion,
  N,
  portionsFor,
  type CustomFood,
  type Food,
  type FoodEntry,
  type ISODate,
  type Portion,
} from '@ft/shared';
import { customToFood, ownBarcodes, shadowedByOwn, type FoodUsage } from '@/foods/foodService';
import { fmt0 } from '@/lib/format';
import type { PhoneTarget } from '../frame/shellContext';

export interface FoodUse {
  count: number;
  /** The day it was eaten last. */
  date: ISODate;
  lastLoggedAt: number;
  last: FoodEntry;
}

/** How often each food was logged, over all of the diary, and the entry it was logged with last. */
export function foodUses(entries: readonly FoodEntry[]): Map<string, FoodUse> {
  const uses = new Map<string, FoodUse>();
  for (const e of entries) {
    if (e.deleted || !e.foodId) continue;
    const use = uses.get(e.foodId);
    if (!use) uses.set(e.foodId, { count: 1, date: e.date, lastLoggedAt: e.loggedAt, last: e });
    else {
      use.count++;
      if (e.date > use.date) use.date = e.date;
      if (e.loggedAt > use.lastLoggedAt) {
        use.lastLoggedAt = e.loggedAt;
        use.last = e;
      }
    }
  }
  return uses;
}

/** A product eaten on another device that this one has not stored: what its last entry says. */
function fromEntry(id: string, e: FoodEntry): Food | null {
  if (!e.per100) return null;
  return {
    id,
    source: id.startsWith('bls:') ? 'bls' : 'off',
    sourceId: null,
    name: e.name,
    nameEn: null,
    brand: e.brand,
    group: null,
    unit: 'g',
    nutrients: e.per100,
    portions:
      e.portionLabel && e.portionGrams && e.portionGrams > 1
        ? [{ label: e.portionLabel, grams: e.portionGrams }]
        : [],
  };
}

const german = new Intl.Collator('de');
export const byName = (a: Food, b: Food) => german.compare(a.name, b.name) || (a.id < b.id ? -1 : 1);

/**
 * The own foods, the database, the products stored here and those only the diary knows, by name. A product an own food
 * corrects (same barcode) stands once, as the own one.
 */
export function allFoods(
  bls: Iterable<Food>,
  custom: readonly CustomFood[],
  cached: readonly Food[],
  uses: ReadonlyMap<string, FoodUse>,
): Food[] {
  const corrected = ownBarcodes(custom);
  const found = new Map<string, Food>();
  for (const c of custom) if (!c.deleted) found.set(c.id, customToFood(c));
  for (const f of bls) found.set(f.id, f);
  for (const f of cached) if (f.id.startsWith('off:') && !shadowedByOwn(f, corrected)) found.set(f.id, f);
  for (const [id, use] of uses) {
    if (found.has(id) || !(id.startsWith('off:') || id.startsWith('bls:'))) continue;
    if (id.startsWith('off:') && corrected.has(id.slice(4))) continue;
    const f = fromEntry(id, use.last);
    if (f) found.set(id, f);
  }
  return [...found.values()].sort(byName);
}

export interface FoodRow {
  food: Food;
  count: number;
  last: ISODate | null;
  /** The weight of the food's portion (the person's own, else its serving), null without one. */
  portion: number | null;
}

export function foodRow(
  food: Food,
  uses: ReadonlyMap<string, FoodUse>,
  portions: ReadonlyMap<string, Portion[]>,
): FoodRow {
  const use = uses.get(food.id);
  return {
    food,
    count: use?.count ?? 0,
    last: use?.date ?? null,
    portion: defaultPortion(portionsFor(food, portions.get(food.id)))?.grams ?? null,
  };
}

export type Basis = '100' | 'portion' | 'kcal';

/** The amount in g or ml the numbers of a row are for, null when there is none. */
export function basisGrams(row: FoodRow, basis: Basis): number | null {
  if (basis === '100') return 100;
  if (basis === 'portion') return row.portion;
  const kcal = row.food.nutrients.ENERCC;
  return kcal ? 10_000 / kcal : null;
}

/** The amount the numbers of a row are for, in words. */
export function basisText(row: FoodRow, basis: Basis): string {
  const grams = basisGrams(row, basis);
  if (grams !== null) return `${fmt0(grams)} ${row.food.unit}`;
  return basis === 'kcal' ? 'keine Kalorien' : 'keine Portion';
}

export function valueOf(row: FoodRow, code: string, basis: Basis): number | null {
  const grams = basisGrams(row, basis);
  const v = row.food.nutrients[code];
  // Exactly 100 for every food: what rounding leaves is no order.
  if (basis === 'kcal' && code === N.kcal) return grams === null ? null : 100;
  return grams === null || v === undefined ? null : (v * grams) / 100;
}

/** The choice of the group: everything, the own foods, or a group of the database. */
export const ALL = 'all';
export const OWN = 'own';
export const inGroup = (food: Food, group: string) =>
  group === ALL || (group === OWN ? food.source === 'custom' : food.source === 'bls' && food.group === group);
export const groupsOf = (bls: Iterable<Food>): string[] =>
  [...new Set([...bls].flatMap((f) => f.group ?? []))].sort(german.compare);

/** What stands in the column “Gruppe”: the database's group, else where the food is from, with its brand. */
export const groupWord = (food: Food): string =>
  food.source === 'bls' && food.group
    ? food.group
    : [food.source === 'custom' ? 'Eigene' : 'Open Food Facts', food.brand].filter(Boolean).join(', ');

export const usageFor = (uses: ReadonlyMap<string, FoodUse>): FoodUsage => new Map(uses);

/** The id of the food an address of the panel is about; null for a new one and for pages below it. */
export function foodOf(href: string | null): string | null {
  const id = href === null ? undefined : /^\/(?:custom-food|food)\/([^/?]+)/.exec(href)?.[1];
  return id && id !== 'new' ? decodeURIComponent(id) : null;
}

/** An own food opens its editor, any other its page to look at. */
export const targetOf = (food: Food): PhoneTarget =>
  food.source === 'custom'
    ? { to: '/custom-food/$id', params: { id: food.id } }
    : { to: '/food/$foodId', params: { foodId: food.id }, search: { look: true } };
