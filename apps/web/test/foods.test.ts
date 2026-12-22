import {
  N,
  uuidv7,
  type AiLabelResult,
  type CustomFood,
  type Food,
  type FoodEntry,
  type Meal,
} from '@ft/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import {
  applyLabel,
  initFromFood,
  kcalSource,
  nutrientError,
  resetKcal,
  setField,
  toNutrients,
  type NutrientFormState,
} from '@/features/foods/customFoodForm';
import { saveRecord } from '@/db/write';
import {
  filterOwn,
  filterRecent,
  findFood,
  getFood,
  lookupBarcode,
  mergeOnline,
  recentAndFrequent,
  rowAmount,
  searchLocal,
  usageBoost,
  type LocalSearchResult,
  type RecentFood,
} from '@/foods/foodService';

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
const offFood: Food = {
  id: 'off:4000417025005',
  source: 'off',
  sourceId: '4000417025005',
  name: 'Nugat',
  nameEn: null,
  brand: 'Ritter Sport',
  group: null,
  unit: 'g',
  nutrients: { ENERCC: 496 },
  portions: [],
};

let db: UserDb;
beforeEach(() => {
  db = new UserDb(`f-${uuidv7()}`);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/data/bls-compact.json')
        return new Response(JSON.stringify(compact), { headers: { 'content-type': 'application/json' } });
      if (url.startsWith('/api/foods/barcode/4000417025005'))
        return new Response(JSON.stringify({ food: offFood }), {
          headers: { 'content-type': 'application/json' },
        });
      if (url.startsWith('/api/foods/barcode/'))
        return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
      if (url.startsWith('/api/foods/bls:')) throw new TypeError('offline');
      throw new TypeError('offline');
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

/** Names of the rows of a local search (foods and meals). */
function names(r: LocalSearchResult): string[] {
  return r.rows.map((row) => (row.kind === 'food' ? row.food.name : row.meal.name));
}

describe('food service', () => {
  it('searches offline BLS and own foods together; own foods win equal matches', async () => {
    await saveRecord(db, 'customFoods', {
      id: uuidv7(),
      name: 'Hafer Flocken Bio',
      brand: null,
      barcode: null,
      unit: 'g',
      nutrients: { ENERCC: 370 },
      portions: [],
    });
    await saveRecord(db, 'customFoods', {
      id: uuidv7(),
      name: 'Haferkekse von Oma',
      brand: null,
      barcode: null,
      unit: 'g',
      nutrients: { ENERCC: 450 },
      portions: [],
    });
    const hits = names(await searchLocal(db, 'hafer flocken'));
    expect(hits[0]).toBe('Hafer Flocken Bio');
    expect(hits).toContain('Hafer Flocken');
    expect(names(await searchLocal(db, 'haferkekse'))).toEqual(['Haferkekse von Oma']);
  });

  it('falls back to the compact BLS entry when the server is unreachable', async () => {
    const f = await getFood(db, 'bls:C133000');
    expect(f).toMatchObject({ name: 'Hafer Flocken', group: 'Getreide & Getreideprodukte' });
    expect(f!.nutrients.NACL).toBe(0);
  });

  it('looks up barcodes: own foods, then cache, then server', async () => {
    await saveRecord(db, 'customFoods', {
      id: 'mine',
      name: 'Hausmarke',
      brand: null,
      barcode: '96385074',
      unit: 'g',
      nutrients: { ENERCC: 1 },
      portions: [],
    });
    expect(await lookupBarcode(db, '96385074')).toMatchObject({ status: 'found', food: { id: 'mine' } });
    expect(await lookupBarcode(db, '4000417025005')).toMatchObject({
      status: 'found',
      food: { name: 'Nugat' },
    });
    // Cached now, works without the server.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('offline'))),
    );
    expect(await lookupBarcode(db, '4000417025005')).toMatchObject({ status: 'found' });
    expect(await lookupBarcode(db, '1111111111116')).toEqual({ status: 'offline' });
  });

  it('says why a food is missing: unknown, deleted, not on this device or offline', async () => {
    expect(await findFood(db, 'off:1111111111116')).toEqual({ food: null, miss: 'offline' });
    expect(await findFood(db, 'own-unknown')).toEqual({ food: null, miss: 'not_on_device' });
    await saveRecord(db, 'customFoods', {
      id: 'gone',
      name: 'Weg',
      brand: null,
      barcode: null,
      unit: 'g',
      nutrients: { ENERCC: 1 },
      portions: [],
    });
    await db.customFoods.update('gone', { deleted: true });
    expect(await findFood(db, 'gone')).toEqual({ food: null, miss: 'not_found' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'not_found' }), { status: 404 })),
    );
    expect(await findFood(db, 'off:1111111111116')).toEqual({ food: null, miss: 'not_found' });
  });

  it('reports unknown barcodes', async () => {
    expect(await lookupBarcode(db, '1111111111116')).toEqual({ status: 'not_found' });
  });

  it('reports a barcode lookup the server did not answer in time', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const fetch = vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) =>
            init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
          ),
      );
      vi.stubGlobal('fetch', fetch);
      const result = lookupBarcode(db, '1111111111116');
      // The local lookups (IndexedDB) run first; the request's timer starts with the fetch.
      while (fetch.mock.calls.length === 0) await vi.advanceTimersByTimeAsync(1);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(await result).toEqual({ status: 'timeout' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('derives recent and frequent foods from the diary', async () => {
    const base = {
      meal: 0,
      source: 'bls' as const,
      brand: null,
      grams: 50,
      portionLabel: '100 g',
      portionGrams: 100,
      quantity: 0.5,
      per100: null,
      nutrients: { ENERCC: 1 },
      mealId: null,
      aiAnalysisId: null,
      groupId: null,
      groupName: null,
      photoId: null,
      cookedGrams: null,
      photoIds: null,
      note: null,
      diaryMealId: null,
    };
    await saveRecord(db, 'foodEntries', {
      ...base,
      id: uuidv7(),
      date: '2026-10-05',
      loggedAt: 1,
      foodId: 'bls:A',
      name: 'A',
    });
    await saveRecord(db, 'foodEntries', {
      ...base,
      id: uuidv7(),
      date: '2026-10-06',
      loggedAt: 2,
      foodId: 'bls:A',
      name: 'A',
    });
    await saveRecord(db, 'foodEntries', {
      ...base,
      id: uuidv7(),
      date: '2026-10-07',
      loggedAt: 3,
      foodId: 'bls:B',
      name: 'B',
    });
    await saveRecord(db, 'foodEntries', {
      ...base,
      id: uuidv7(),
      date: '2026-01-01',
      loggedAt: 0,
      foodId: 'bls:OLD',
      name: 'Old',
    });
    const r = await recentAndFrequent(db, '2026-10-07');
    expect(r.recent.map((x) => x.name)).toEqual(['B', 'A']);
    expect(r.frequent.map((x) => [x.name, x.count])).toEqual([['A', 2]]);
    // Usage covers every food of the last 90 days, also those logged once.
    expect(Object.fromEntries(r.usage)).toEqual({
      'bls:A': { count: 2, lastLoggedAt: 2, last: expect.objectContaining({ loggedAt: 2 }) },
      'bls:B': { count: 1, lastLoggedAt: 3, last: expect.objectContaining({ loggedAt: 3 }) },
    });
  });

  it('ranks previously logged foods first', async () => {
    const plain = names(await searchLocal(db, 'brötchen'));
    expect(plain).toEqual(['Brötchen', 'Brötchen Weizen hell']);

    await saveRecord(db, 'foodEntries', {
      id: uuidv7(),
      date: '2026-10-06',
      meal: 0,
      loggedAt: 1,
      foodId: 'bls:B102000',
      source: 'bls',
      name: 'Brötchen Weizen hell',
      brand: null,
      grams: 60,
      portionLabel: '1 g',
      portionGrams: 1,
      quantity: 60,
      per100: null,
      nutrients: { ENERCC: 156 },
      mealId: null,
      aiAnalysisId: null,
      groupId: null,
      groupName: null,
      photoId: null,
      photoIds: null,
      note: null,
      diaryMealId: null,
    });
    const { usage } = await recentAndFrequent(db, '2026-10-07');
    const ranked = await searchLocal(db, 'brötchen', 40, usage);
    expect(names(ranked)).toEqual(['Brötchen Weizen hell', 'Brötchen']);
    // Usage only reorders matches, it never adds unrelated foods.
    expect(names(await searchLocal(db, 'apfel', 40, usage))).toEqual(['Apfel roh']);
  });

  it('finds saved meals by name and ingredient when asked to', async () => {
    await saveRecord(db, 'meals', {
      id: 'm1',
      name: 'Sonntagsfrühstück',
      photoId: null,
      cookedGrams: null,
      items: [
        {
          foodId: 'bls:C133000',
          source: 'bls',
          name: 'Hafer Flocken',
          brand: null,
          grams: 50,
          portionLabel: '1 g',
          portionGrams: 1,
          quantity: 50,
          per100: null,
          nutrients: { ENERCC: 174 },
        },
      ],
    });
    expect(names(await searchLocal(db, 'sonntag'))).toEqual([]);
    expect(names(await searchLocal(db, 'sonntag', 40, undefined, { meals: true }))).toEqual([
      'Sonntagsfrühstück',
    ]);
    const byIngredient = await searchLocal(db, 'hafer flocken', 40, undefined, { meals: true });
    expect(byIngredient.rows.map((r) => r.kind)).toContain('meal');
  });

  it('suggests a correction for a typo', async () => {
    const r = await searchLocal(db, 'brötshen');
    expect(r.suggestion).toBe('Brötchen');
    expect(r.rows[0]).toMatchObject({ kind: 'food', fuzzy: true });
    expect((await searchLocal(db, 'brötchen')).suggestion).toBeNull();
  });

  it('sorts online products into the local results by relevance', async () => {
    const product = (id: string, name: string, brand: string): Food => ({
      id,
      source: 'off',
      sourceId: id.slice(4),
      name,
      nameEn: null,
      brand,
      group: null,
      unit: 'g',
      nutrients: { ENERCC: 250 },
      portions: [],
    });
    const local = await searchLocal(db, 'brötchen');
    const merged = mergeOnline(
      local.rows,
      [
        product('off:1', 'Brötchen', 'Goldähren'),
        product('off:2', 'Laugengebäck', 'Bäckerei'),
        // Already in the list: stays where it is.
        local.rows[0]!.kind === 'food' ? local.rows[0]!.food : product('off:3', 'x', 'y'),
      ],
      'brötchen',
    );
    const ids = merged.map((r) => r.id);
    // The branded product matches like the database food and ranks among them, not after them.
    expect(ids.indexOf('off:1')).toBeLessThan(ids.length - 1);
    // A product OFF found by other fields comes last.
    expect(ids.at(-1)).toBe('off:2');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the rows already on the screen in place when the online products arrive', async () => {
    const product = (id: string, name: string): Food => ({
      id,
      source: 'off',
      sourceId: id.slice(4),
      name,
      nameEn: null,
      brand: 'Goldähren',
      group: null,
      unit: 'g',
      nutrients: { ENERCC: 250 },
      portions: [],
    });
    const local = await searchLocal(db, 'brötchen');
    const before = local.rows.map((r) => r.id);
    expect(before).toHaveLength(2);
    const online = [product('off:1', 'Brötchen'), product('off:2', 'Laugengebäck')];
    // By rank alone the product with the exact name stands above "Brötchen Weizen hell".
    const free = mergeOnline(local.rows, online, 'brötchen').map((r) => r.id);
    expect(free.indexOf('off:1')).toBeLessThan(free.indexOf(before[1]!));
    // Both local rows were on the screen: they stay, the product follows.
    const pinned = mergeOnline(local.rows, online, 'brötchen', undefined, new Set(), 2).map((r) => r.id);
    expect(pinned).toEqual([...before, 'off:1', 'off:2']);
    // Only the first was on the screen: below it the order is by rank again.
    const one = mergeOnline(local.rows, online, 'brötchen', undefined, new Set(), 1).map((r) => r.id);
    expect(one).toEqual([before[0], 'off:1', before[1], 'off:2']);
    // More pinned rows than there are.
    const all = mergeOnline(local.rows, online, 'brötchen', undefined, new Set(), 99).map((r) => r.id);
    expect(all).toEqual(pinned);
  });

  it('filters the recent foods of a tab by name and brand, folded', () => {
    const entry = { loggedAt: 1 } as RecentFood['last'];
    const items: RecentFood[] = [
      { foodId: 'a', name: 'Käsebrötchen', brand: null, last: entry, count: 2 },
      { foodId: 'b', name: 'Skyr', brand: 'Käserei Müller', last: entry, count: 1 },
      { foodId: 'c', name: 'Apfel', brand: null, last: entry, count: 5 },
    ];
    expect(filterRecent('kase', items).map((r) => r.foodId)).toEqual(['a', 'b']);
    expect(filterRecent('BRÖT', items).map((r) => r.foodId)).toEqual(['a']);
    expect(filterRecent('', items)).toHaveLength(3);
    expect(filterRecent('pizza', items)).toEqual([]);
  });

  it('shows the last logged amount, else a portion, else nothing (per 100 g)', () => {
    const food: Food = {
      id: 'off:9',
      source: 'off',
      sourceId: '9',
      name: 'Müsliriegel',
      nameEn: null,
      brand: 'X',
      group: null,
      unit: 'g',
      nutrients: { ENERCC: 400 },
      portions: [{ label: 'Portion (25 g)', grams: 25 }],
    };
    expect(rowAmount(food)).toEqual({ label: 'Portion (25 g)', kcal: 100 });
    expect(rowAmount(food, undefined, [{ label: 'Riegel', grams: 30 }])).toEqual({
      label: 'Riegel (30\u00a0g)',
      kcal: 120,
    });
    const last = {
      source: 'off',
      grams: 50,
      portionLabel: 'Portion (25 g)',
      portionGrams: 25,
      quantity: 2,
    } as FoodEntry;
    expect(rowAmount(food, new Map([['off:9', { count: 3, lastLoggedAt: 1, last }]]))).toEqual({
      label: '2 × Portion (25 g)',
      kcal: 200,
    });
    expect(rowAmount({ ...food, portions: [] })).toBeNull();
    expect(rowAmount({ ...food, portions: [{ label: 'Packung (1kg)', grams: 1000 }] })).toBeNull();
  });

  it('boosts by usage count, capped', () => {
    const usage = new Map([
      ['a', { count: 1, lastLoggedAt: 0 }],
      ['b', { count: 50, lastLoggedAt: 0 }],
    ]);
    expect(usageBoost(usage, 'a')).toBe(66);
    expect(usageBoost(usage, 'b')).toBe(90);
    expect(usageBoost(usage, 'c')).toBe(0);
    expect(usageBoost(undefined, 'a')).toBe(0);
  });
});

describe('filterOwn', () => {
  const base = { updatedAt: 1, deleted: false };
  const custom = [
    {
      ...base,
      id: 'c1',
      name: 'Käsekuchen Oma',
      brand: null,
      barcode: null,
      unit: 'g',
      nutrients: {},
      portions: [],
    },
    {
      ...base,
      id: 'c2',
      name: 'Protein Riegel',
      brand: 'Müller',
      barcode: null,
      unit: 'g',
      nutrients: {},
      portions: [],
    },
  ] satisfies CustomFood[];
  const item = (name: string) => ({
    foodId: null,
    source: 'bls' as const,
    name,
    brand: null,
    grams: 100,
    portionLabel: null,
    portionGrams: null,
    quantity: 100,
    per100: null,
    nutrients: {},
  });
  const meals = [
    {
      ...base,
      id: 'm1',
      name: 'Frühstück Klassiker',
      items: [item('Haferflocken'), item('Apfel roh')],
      photoId: null,
      cookedGrams: null,
      purgedAt: null,
    },
    {
      ...base,
      id: 'm2',
      name: 'Bowl',
      items: [item('Reis'), item('Hähnchen')],
      photoId: null,
      cookedGrams: null,
      purgedAt: null,
    },
  ] satisfies Meal[];

  it('keeps everything for an empty query', () => {
    const r = filterOwn('  ', custom, meals);
    expect(r.custom).toHaveLength(2);
    expect(r.meals).toHaveLength(2);
  });

  it('folds umlauts and matches names, brands and meal ingredients', () => {
    for (const q of ['kase', 'kaese', 'Käse'])
      expect(filterOwn(q, custom, meals).custom.map((c) => c.id)).toEqual(['c1']);
    expect(filterOwn('MULLER', custom, meals).custom.map((c) => c.id)).toEqual(['c2']);
    expect(filterOwn('hahnchen', custom, meals).meals.map((m) => m.id)).toEqual(['m2']);
    expect(filterOwn('klassiker', custom, meals).meals.map((m) => m.id)).toEqual(['m1']);
    const none = filterOwn('pizza', custom, meals);
    expect(none.custom).toEqual([]);
    expect(none.meals).toEqual([]);
  });
});

describe('custom food form', () => {
  const type = (
    s: NutrientFormState,
    fields: Partial<Record<Parameters<typeof setField>[1], number | null>>,
  ) =>
    Object.entries(fields).reduce((acc, [k, v]) => setField(acc, k as Parameters<typeof setField>[1], v), s);

  it('starts empty with automatic kcal and asks for kcal or macros', () => {
    const s = initFromFood(null);
    expect(s.kcalAuto).toBe(true);
    expect(s.values.kcal).toBeNull();
    expect(nutrientError(s)).toBe('Kalorien oder Makros angeben');
    expect(toNutrients(s, 1)).toEqual({});
  });

  it('computes kcal from the macros (EU formula) and kJ from the kcal', () => {
    const s = type(initFromFood(null), { protein: 4, carbs: 38, fat: 13, fiber: 1.8 });
    expect(s.values.kcal).toBeCloseTo(288.6, 6);
    expect(Math.round(s.values.kcal!)).toBe(289);
    expect(s.values.kj).toBeCloseTo(288.6 * 4.184, 6);
    expect(kcalSource(s)).toBe('macros');
    expect(nutrientError(s)).toBeNull();
    // Sugar and saturated fat do not change the energy.
    expect(type(s, { sugar: 22, satFat: 6 }).values.kcal).toBeCloseTo(288.6, 6);
    // Removing every macro empties the kcal again.
    const none = type(s, { protein: null, carbs: null, fat: null, fiber: null });
    expect(none.values.kcal).toBeNull();
    expect(none.values.kj).toBeNull();
  });

  it('typed kcal win until reset or emptied', () => {
    let s = type(initFromFood(null), { protein: 15, carbs: 16, fat: 6.2, fiber: 4.5 });
    expect(s.values.kcal).toBeCloseTo(188.8, 6);
    s = setField(s, 'kcal', 175);
    expect(kcalSource(s)).toBe('kcal');
    expect(s.values.kj).toBeCloseTo(175 * 4.184, 6);
    s = setField(s, 'protein', 20);
    expect(s.values.kcal).toBe(175);
    expect(kcalSource(resetKcal(s))).toBe('macros');
    expect(resetKcal(s).values.kcal).toBeCloseTo(208.8, 6);
    s = setField(s, 'kcal', null);
    expect(kcalSource(s)).toBe('macros');
    expect(s.values.kcal).toBeCloseTo(208.8, 6);
  });

  it('typed kJ set the kcal; emptying them hands the energy back to the macros', () => {
    let s = type(initFromFood(null), { protein: 10 });
    s = setField(s, 'kj', 1000);
    expect(kcalSource(s)).toBe('kj');
    expect(s.values.kcal).toBeCloseTo(1000 / 4.184, 6);
    expect(s.values.kj).toBe(1000);
    // Typing kcal afterwards makes them the source again; kJ follow.
    const k = setField(s, 'kcal', 200);
    expect(kcalSource(k)).toBe('kcal');
    expect(k.values.kj).toBeCloseTo(836.8, 6);
    s = setField(s, 'kj', null);
    expect(kcalSource(s)).toBe('macros');
    expect(s.values.kcal).toBe(40);
  });

  it('couples salt and sodium both ways', () => {
    let s = setField(initFromFood(null), 'salt', 0.2);
    expect(s.values.sodium).toBeCloseTo(80, 6);
    expect(s.sodiumAuto).toBe(true);
    s = setField(s, 'sodium', 400);
    expect(s.values.salt).toBeCloseTo(1, 6);
    expect(s.sodiumAuto).toBe(false);
    s = setField(s, 'salt', 0.5);
    expect(s.values.sodium).toBeCloseTo(200, 6);
    expect(s.sodiumAuto).toBe(true);
    s = setField(s, 'sodium', null);
    expect(s.values.salt).toBeNull();
  });

  it('recognizes the modes of a stored food', () => {
    const auto = initFromFood({
      [N.kcal]: 288.6,
      [N.kj]: 1207.5,
      [N.protein]: 4,
      [N.carbs]: 38,
      [N.fat]: 13,
      [N.fiber]: 1.8,
      [N.salt]: 0.2,
      [N.sodium]: 80,
    });
    expect(auto).toMatchObject({ kcalAuto: true, kjAuto: true, sodiumAuto: true });
    // The old 4/4/9 kcal (285) are an own input now; a label kJ value is kept.
    const own = initFromFood({ [N.kcal]: 285, [N.protein]: 4, [N.carbs]: 38, [N.fat]: 13, [N.fiber]: 1.8 });
    expect(own.kcalAuto).toBe(false);
    expect(own.values.kcal).toBe(285);
    expect(own.values.kj).toBeCloseTo(285 * 4.184, 6);
    const label = initFromFood({ [N.kcal]: 389, [N.kj]: 1650, [N.salt]: 0.4, [N.sodium]: 300 });
    expect(label).toMatchObject({ kcalAuto: false, kjAuto: false, sodiumAuto: false });
    expect(label.values).toMatchObject({ kcal: 389, kj: 1650, salt: 0.4, sodium: 300 });
    expect(kcalSource(label)).toBe('kcal');
    // Only kJ or only sodium: they are the sources.
    const kj = initFromFood({ [N.kj]: 836.8 });
    expect(kj.values.kcal).toBeCloseTo(200, 6);
    expect(kcalSource(kj)).toBe('kj');
    const na = initFromFood({ [N.kcal]: 100, [N.sodium]: 400 });
    expect(na.values.salt).toBeCloseTo(1, 6);
    expect(na.sodiumAuto).toBe(false);
  });

  it('scales every set value to 100 g and keeps the automatic kcal recognizable', () => {
    const portion = type(initFromFood(null), { protein: 15, carbs: 16, fat: 6.2, fiber: 4.5, salt: 0.18 });
    const per100 = toNutrients(portion, 100 / 45);
    expect(Object.keys(per100).sort()).toEqual(
      [N.kcal, N.kj, N.protein, N.carbs, N.fat, N.fiber, N.salt, N.sodium].sort(),
    );
    expect(per100[N.protein]).toBe(33.333);
    expect(initFromFood(per100).kcalAuto).toBe(true);
  });
});

describe('label reading fills the custom food form', () => {
  const label = (over: Partial<AiLabelResult> = {}): AiLabelResult => ({
    analysisId: 'a',
    name: 'Proteinriegel Schoko',
    brand: 'Bergkorn',
    barcode: '4006040123453',
    unit: 'g',
    basis: 'per100',
    servingGrams: 45,
    servingLabel: '1 Riegel',
    nutrients: {
      kcal: 389,
      kj: 1628,
      protein: 33,
      carbs: 36,
      sugar: 4.7,
      fat: 13.8,
      satFat: 7.6,
      fiber: null,
      salt: 0.4,
      sodium: null,
    },
    notes: 'Ballaststoffe nicht angegeben.',
    model: 'claude-opus-5-5',
    usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
    ...over,
  });
  const filled = {
    name: 'Alt',
    brand: 'Alte Marke',
    barcode: '96385074',
    unit: 'ml' as const,
    mode: 'per100' as const,
    servingGrams: null,
    portions: [],
    nutrients: setField(initFromFood(null), 'fiber', 9),
  };

  it('overwrites the form with the values per 100 g and marks what changed', () => {
    const { next, changed } = applyLabel(filled, label(), null);
    expect(next).toMatchObject({
      name: 'Proteinriegel Schoko',
      brand: 'Bergkorn',
      barcode: '4006040123453',
      unit: 'g',
    });
    // All ten values are replaced: fiber was not on the label, so it is empty now.
    expect(next.nutrients.values).toMatchObject({ kcal: 389, kj: 1628, protein: 33, fiber: null, salt: 0.4 });
    expect(next.nutrients.values.sodium).toBeCloseTo(160, 6);
    // Label kcal differ from the formula (400): an own input, kJ stay as printed.
    expect(kcalSource(next.nutrients)).toBe('kcal');
    expect(next.nutrients.kjAuto).toBe(true);
    // The printed serving becomes a portion.
    expect(next.portions).toEqual([{ label: '1 Riegel', grams: 45 }]);
    expect(changed).toEqual(
      expect.arrayContaining(['name', 'brand', 'barcode', 'unit', 'portions', 'kcal', 'kj', 'salt']),
    );
    expect(changed).not.toContain('fiber');
    expect(changed).not.toContain('mode');
  });

  it('switches to values per portion with the serving size', () => {
    const { next, changed } = applyLabel(
      filled,
      label({ basis: 'perPortion', nutrients: { ...label().nutrients, kcal: 175, kj: 732 } }),
      null,
    );
    expect(next.mode).toBe('perPortion');
    expect(next.servingGrams).toBe(45);
    expect(next.portions).toEqual([]);
    expect(changed).toEqual(expect.arrayContaining(['mode', 'servingGrams']));
  });

  it('prefers the code read on the device and keeps fields the label does not show', () => {
    const local = applyLabel(filled, label(), '4006040123460');
    expect(local.next.barcode).toBe('4006040123460');
    const none = applyLabel(filled, label({ name: null, brand: null, barcode: null }), null);
    expect(none.next).toMatchObject({ name: 'Alt', brand: 'Alte Marke', barcode: '96385074' });
    expect(none.changed).not.toContain('name');
    expect(none.changed).not.toContain('barcode');
  });

  it('keeps the kcal automatic when the label matches the EU formula', () => {
    const { next } = applyLabel(
      filled,
      label({
        nutrients: {
          ...label().nutrients,
          kcal: 288.6,
          kj: null,
          protein: 4,
          carbs: 38,
          fat: 13,
          fiber: 1.8,
        },
      }),
      null,
    );
    expect(kcalSource(next.nutrients)).toBe('macros');
    expect(next.nutrients.values.kj).toBeCloseTo(288.6 * 4.184, 6);
  });
});
