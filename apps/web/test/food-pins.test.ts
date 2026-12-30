import { pinnedFirst, uuidv7, type Food, type FoodEntry, type Meal, type Pin } from '@ft/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { pinKey } from '@/db/pins';
import { saveRecord } from '@/db/write';
import {
  filterTabRows,
  frequentRows,
  mergeOnline,
  PIN_BOOST,
  pinnedFoods,
  recentAndFrequent,
  recentRows,
  rowFoodAmount,
  searchLocal,
  type FoodUsage,
  type LocalSearchResult,
  type MealUsage,
  type RecentFood,
} from '@/foods/foodService';
import { takeCandidates } from '@/features/ai/ReviewStep';
import type { AiDraft } from '@/db/dexie';

/**
 * Block 3 of the pin plan (food search, `docs/plans/2026-12-anpinnen-wischen-suche.md`): the tab rules
 * (D12), `PIN_BOOST`, the row amount a copy takes, the order among pinned things.
 */

const compact = {
  version: 't1',
  keys: ['ENERCC', 'ENERCJ', 'PROT625', 'FAT', 'CHO', 'FIBT', 'SUGAR', 'FASAT', 'NACL', 'NA', 'ALC'],
  rows: [
    ['C133000', 'Hafer Flocken', 'Oat flakes', 348, 1465, 13.2, 6.7, 53.3, 11, 0.7, 1.3, 0, 2, 0],
    ['F503100', 'Apfel roh', 'Apple raw', 54, 228, 0.3, 0.2, 12, 2, 10, 0, 0, 1, 0],
    ['B101000', 'Brötchen', 'Bread roll', 270, 1130, 9, 1.5, 54, 3, 2, 0.3, 1.2, 480, 0],
    ['B102000', 'Brötchen Weizen hell', 'Wheat roll', 260, 1090, 8.5, 1.2, 53, 3, 2, 0.3, 1.2, 470, 0],
  ],
};

let db: UserDb;
beforeEach(() => {
  db = new UserDb(`fp-${uuidv7()}`);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/data/bls-compact.json')
        return new Response(JSON.stringify(compact), { headers: { 'content-type': 'application/json' } });
      throw new TypeError('offline');
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const food = (id: string, name: string, extra: Partial<Food> = {}): Food => ({
  id,
  source: id.startsWith('off:') ? 'off' : id.startsWith('bls:') ? 'bls' : 'custom',
  sourceId: null,
  name,
  nameEn: null,
  brand: null,
  group: null,
  unit: 'g',
  nutrients: { ENERCC: 100 },
  portions: [],
  ...extra,
});

function entry(
  foodId: string | null,
  name: string,
  loggedAt: number,
  extra: Partial<FoodEntry> = {},
): FoodEntry {
  return {
    id: uuidv7(),
    updatedAt: 0,
    deleted: false,
    date: '2026-12-19',
    meal: 0,
    loggedAt,
    foodId,
    source: 'bls',
    name,
    brand: null,
    grams: 50,
    portionLabel: '1 g',
    portionGrams: 1,
    quantity: 50,
    per100: { ENERCC: 100 },
    nutrients: { ENERCC: 50 },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
    ...extra,
  } as FoodEntry;
}

const recent = (foodId: string, name: string, count: number, loggedAt: number): RecentFood => ({
  foodId,
  name,
  brand: null,
  count,
  last: entry(foodId, name, loggedAt),
});

const meal = (id: string, name: string): Meal =>
  ({ id, name, items: [{ name: 'Ei', nutrients: { ENERCC: 90 } }], photoId: null }) as unknown as Meal;

const pin = (kind: Pin['kind'], ref: string, name: string) => ({ kind, ref, name });

function usageOf(list: RecentFood[]): FoodUsage {
  return new Map(
    list.map((r) => [r.foodId, { count: r.count, lastLoggedAt: r.last.loggedAt, last: r.last }]),
  );
}

/** Short names of tab rows, for comparing orders. */
const rowNames = (rows: ReturnType<typeof frequentRows>) =>
  rows.map((r) =>
    r.kind === 'recent'
      ? r.recent.name
      : r.kind === 'food'
        ? r.food.name
        : r.kind === 'meal'
          ? `Meal ${r.meal.name}`
          : `? ${r.name}`,
  );

describe('"Häufig": every pinned food and meal first (D12)', () => {
  const haferflocken = recent('bls:H', 'Haferflocken', 9, 9);
  const apfel = recent('bls:A', 'Apfel', 5, 5);
  const quark = recent('bls:Q', 'Quark', 3, 7);

  it('puts pinned foods and meals before the frequent foods, also never logged ones, without twins', () => {
    const rows = frequentRows({
      frequent: [haferflocken, apfel, quark],
      pins: [
        pin('food', 'bls:Q', 'Quark'),
        pin('meal', 'm1', 'Rührei'),
        pin('food', 'bls:N', 'Nie gegessen'),
      ],
      usage: usageOf([haferflocken, apfel, quark]),
      mealUsage: new Map([['m1', { count: 4, lastLoggedAt: 3 }]]),
      foods: new Map([['bls:N', food('bls:N', 'Nie gegessen')]]),
      meals: [meal('m1', 'Rührei')],
    });
    // Pinned by `comparePinned`: the meal (4 uses) before Quark (3), the never logged food last;
    // then the frequent foods without Quark.
    expect(rowNames(rows)).toEqual(['Meal Rührei', 'Quark', 'Nie gegessen', 'Haferflocken', 'Apfel']);
    // A pinned food with a history keeps the history row (its "+" logs the last amount).
    expect(rows[1]!.kind).toBe('recent');
    expect(rows[2]!.kind).toBe('food');
  });

  it('shows a pinned catalog product the device lacks by its pin name; a deleted own food stays out', () => {
    const rows = frequentRows({
      frequent: [],
      pins: [pin('food', 'off:4000', 'Nugat'), pin('food', uuidv7(), 'Gelöscht'), pin('meal', 'gone', 'Weg')],
      usage: new Map(),
      mealUsage: new Map(),
      foods: new Map(),
      meals: [],
    });
    expect(rows).toEqual([{ kind: 'missing', id: 'off:4000', foodId: 'off:4000', name: 'Nugat' }]);
  });

  it('"Kürzlich" stays purely by recency: no pinned block', () => {
    expect(recentRows([quark, haferflocken]).map((r) => r.id)).toEqual(['bls:Q', 'bls:H']);
  });

  it('filters the tab rows by the typed text, pinned ones included', () => {
    const rows = frequentRows({
      frequent: [haferflocken, apfel],
      pins: [pin('meal', 'm1', 'Rührei')],
      usage: usageOf([haferflocken, apfel]),
      mealUsage: new Map(),
      foods: new Map(),
      meals: [meal('m1', 'Rührei')],
    });
    expect(rowNames(filterTabRows('ruhr', rows))).toEqual(['Meal Rührei']);
    // A meal is found by an ingredient too.
    expect(rowNames(filterTabRows('ei', rows))).toEqual(['Meal Rührei']);
    expect(rowNames(filterTabRows('hafer', rows))).toEqual(['Haferflocken']);
  });
});

describe('"Eigene" and the list pages: pinnedFirst', () => {
  const items = [{ name: 'Apfelmus' }, { name: 'Brot' }, { name: 'Chili' }, { name: 'Dal' }];

  it('keeps the rest in its order and orders the pinned by use, then recency, then name', () => {
    const uses: Record<string, [number, number | null]> = { Chili: [1, 5], Dal: [3, 1], Brot: [1, 9] };
    const out = pinnedFirst(items, (i) => {
      const u = uses[i.name];
      return u ? { name: i.name, uses: u[0], lastAt: u[1] } : null;
    });
    expect(out.map((i) => i.name)).toEqual(['Dal', 'Brot', 'Chili', 'Apfelmus']);
  });

  it('on a list page every pin counts alike, so the pinned stand by name', () => {
    const out = pinnedFirst(items, (i) =>
      i.name === 'Dal' || i.name === 'Brot' ? { name: i.name, uses: 0, lastAt: null } : null,
    );
    expect(out.map((i) => i.name)).toEqual(['Brot', 'Dal', 'Apfelmus', 'Chili']);
  });
});

describe('typed text: PIN_BOOST', () => {
  const names = (r: LocalSearchResult) =>
    r.rows.map((row) => (row.kind === 'food' ? row.food.name : row.meal.name));

  it('raises a pinned match in the local search by PIN_BOOST, never a food that does not match', async () => {
    expect(PIN_BOOST).toBe(45);
    const plain = await searchLocal(db, 'brötchen');
    const pins = new Set([
      pinKey({ kind: 'food', ref: 'bls:B102000' }),
      pinKey({ kind: 'food', ref: 'bls:F503100' }),
    ]);
    const pinned = await searchLocal(db, 'brötchen', 40, undefined, { pins });
    const score = (r: LocalSearchResult, id: string) => r.rows.find((x) => x.id === id)!.score;
    expect(score(pinned, 'bls:B102000') - score(plain, 'bls:B102000')).toBe(PIN_BOOST);
    expect(score(pinned, 'bls:B101000')).toBe(score(plain, 'bls:B101000'));
    // The pinned apple does not join a search for something else.
    expect(names(await searchLocal(db, 'hafer', 40, undefined, { pins }))).toEqual(['Hafer Flocken']);
  });

  it('raises a pinned saved meal and a pinned online product (mergeOnline keeps its keptRows)', async () => {
    await saveRecord(db, 'meals', {
      id: 'm1',
      name: 'Brötchen mit Ei',
      photoId: null,
      cookedGrams: null,
      items: [{ ...entry('bls:B101000', 'Brötchen', 0), mealId: undefined } as never],
    });
    const plain = await searchLocal(db, 'brötchen', 40, undefined, { meals: true });
    const pinned = await searchLocal(db, 'brötchen', 40, undefined, {
      meals: true,
      pins: new Set([pinKey({ kind: 'meal', ref: 'm1' })]),
    });
    const scoreOf = (r: LocalSearchResult) => r.rows.find((x) => x.id === 'meal:m1')!.score;
    expect(scoreOf(pinned) - scoreOf(plain)).toBe(PIN_BOOST);

    const online = [food('off:1', 'Brötchen Dinkel'), food('off:2', 'Brötchen Roggen')];
    const free = mergeOnline(plain.rows, online, 'brötchen');
    const boosted = mergeOnline(
      plain.rows,
      online,
      'brötchen',
      undefined,
      new Set(),
      0,
      new Set(['food:off:2']),
    );
    expect(boosted.findIndex((r) => r.id === 'off:2')).toBeLessThan(free.findIndex((r) => r.id === 'off:2'));
    // The rows on the screen keep their place whatever is pinned.
    const kept = mergeOnline(
      plain.rows,
      online,
      'brötchen',
      undefined,
      new Set(),
      2,
      new Set(['food:off:2']),
    );
    expect(kept.slice(0, 2).map((r) => r.id)).toEqual(plain.rows.slice(0, 2).map((r) => r.id));
  });
});

describe('typed text: the pinned matches come first', () => {
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
  const pinsOf = (...keys: string[]) => new Set(keys);
  const own = (id: string, name: string) =>
    saveRecord(db, 'customFoods', {
      id,
      name,
      brand: null,
      barcode: null,
      unit: 'g',
      nutrients: { ENERCC: 100 },
      portions: [],
    });
  const often = (...foods: string[]): FoodUsage =>
    new Map(foods.map((id) => [id, { count: 20, lastLoggedAt: 1 }]));

  it('above foods logged often, own ones and exact names; among themselves by match', async () => {
    await own('c1', 'Brötchen');
    const pins = pinsOf('food:bls:B102000', 'food:bls:F503100');
    const { rows } = await searchLocal(db, 'brötchen', 40, often('bls:B101000'), { pins });
    expect(ids(rows)).toEqual(['bls:B102000', 'bls:B101000', 'c1']);
    // Both pinned: the better match stands first, whichever was pinned or logged when.
    const both = await searchLocal(db, 'brötchen', 40, undefined, {
      pins: pinsOf('food:bls:B102000', 'food:bls:B101000'),
    });
    expect(ids(both.rows).slice(0, 2)).toEqual(['bls:B101000', 'bls:B102000']);
  });

  it('is not cut off by the limit', async () => {
    const pins = pinsOf('food:bls:B102000');
    const { rows } = await searchLocal(db, 'brötchen', 1, often('bls:B101000'), { pins });
    expect(ids(rows)).toEqual(['bls:B102000']);
  });

  it('a pinned food that is only near the text (a typo) does not stand before what matches it', async () => {
    await own('c1', 'Apfol');
    const pins = pinsOf('food:c1');
    expect(ids((await searchLocal(db, 'apfel', 40, often('bls:F503100'), { pins })).rows)).toEqual([
      'bls:F503100',
      'c1',
    ]);
    // Nothing matches properly: the pinned one leads again.
    expect(ids((await searchLocal(db, 'apfal', 40, often('bls:F503100'), { pins })).rows)).toEqual([
      'c1',
      'bls:F503100',
    ]);
  });

  it('a pinned product that arrives later stands right below the rows on the screen', async () => {
    const plain = (await searchLocal(db, 'brötchen', 40, often('bls:B101000', 'bls:B102000'))).rows;
    const online = [food('off:1', 'Brötchen'), food('off:2', 'Dinkel Roggen Brötchen')];
    const merge = (kept: number) =>
      ids(mergeOnline(plain, online, 'brötchen', undefined, new Set(), kept, pinsOf('food:off:2')));
    expect(merge(0)[0]).toBe('off:2');
    expect(merge(1).slice(0, 2)).toEqual([plain[0]!.id, 'off:2']);
    expect(merge(2).slice(0, 3)).toEqual([...ids(plain), 'off:2']);
  });
});

describe('the amount a row copies (rowFoodAmount)', () => {
  it('takes the last logged amount, else the serving, else 100 g', () => {
    const roll = food('bls:R', 'Brötchen', { portions: [{ label: 'Stück', grams: 60 }] });
    const last = entry('bls:R', 'Brötchen', 1, {
      portionLabel: 'Stück',
      portionGrams: 60,
      quantity: 2,
      grams: 120,
    });
    const usage: FoodUsage = new Map([['bls:R', { count: 1, lastLoggedAt: 1, last }]]);
    expect(rowFoodAmount(roll, usage)).toEqual({ portionLabel: 'Stück', portionGrams: 60, quantity: 2 });
    expect(rowFoodAmount(roll)).toEqual({ portionLabel: 'Stück', portionGrams: 60, quantity: 1 });
    expect(rowFoodAmount(food('bls:X', 'Mehl'))).toEqual({
      portionLabel: '100 g',
      portionGrams: 100,
      quantity: 1,
    });
    expect(rowFoodAmount(food('bls:M', 'Milch', { unit: 'ml' }))).toEqual({
      portionLabel: '100 ml',
      portionGrams: 100,
      quantity: 1,
    });
  });
});

describe('history for the order among pinned things', () => {
  it('counts a saved meal once per logging (its group), with its last time', async () => {
    const g1 = { mealId: 'm1', groupId: 'g1' };
    await saveRecord(db, 'foodEntries', { ...entry('bls:A', 'A', 1, g1), date: '2026-12-18' });
    await saveRecord(db, 'foodEntries', { ...entry('bls:B', 'B', 2, g1), date: '2026-12-18' });
    await saveRecord(db, 'foodEntries', { ...entry(null, 'Schätzung', 7, { mealId: 'm1', groupId: 'g2' }) });
    const { mealUsage } = await recentAndFrequent(db, '2026-12-20');
    expect(Object.fromEntries(mealUsage as MealUsage)).toEqual({ m1: { count: 2, lastLoggedAt: 7 } });
  });

  it('finds the foods of pins on the device: own foods, cached products, BLS; not deleted ones', async () => {
    const own = uuidv7();
    const gone = uuidv7();
    const base = { brand: null, barcode: null, unit: 'g' as const, nutrients: { ENERCC: 1 }, portions: [] };
    await saveRecord(db, 'customFoods', { id: own, name: 'Mein Müsli', ...base });
    await saveRecord(db, 'customFoods', { id: gone, name: 'Weg', ...base, deleted: true });
    await db.foodCache.put({ ...food('off:9', 'Nugat'), lastUsedAt: 0 });
    const found = await pinnedFoods(db, [own, gone, 'off:9', 'off:missing', 'bls:F503100']);
    expect([...found.keys()].sort()).toEqual([own, 'bls:F503100', 'off:9'].sort());
    expect(found.get('bls:F503100')!.name).toBe('Apfel roh');
  });
});

describe('AI review: a pin that saved an own food replaces the row candidate in the form', () => {
  const est = food('est:a:0', 'Linsencurry', { estimated: true });
  const own = food(uuidv7(), 'Linsencurry');
  const form = {
    rows: [
      { key: 'r1', name: 'Linsencurry', candidates: [est], foodId: est.id, grams: 250, portion: null },
      {
        key: 'r2',
        name: 'Reis',
        candidates: [food('bls:R', 'Reis')],
        foodId: 'bls:R',
        grams: 80,
        portion: null,
      },
    ],
  } as unknown as AiDraft;

  it('takes over the candidates of a changed row and keeps the form amounts; nothing changed gives null', () => {
    const stored = {
      ...form,
      rows: [{ ...form.rows[0]!, candidates: [own], foodId: own.id, grams: 100 }, form.rows[1]!],
    } as AiDraft;
    const next = takeCandidates(
      { ...form, rows: [{ ...form.rows[0]!, grams: 300 }, form.rows[1]!] },
      stored,
    )!;
    expect(next.rows[0]!.foodId).toBe(own.id);
    expect(next.rows[0]!.candidates).toEqual([own]);
    expect(next.rows[0]!.grams).toBe(300);
    expect(takeCandidates(form, form)).toBeNull();
  });
});
