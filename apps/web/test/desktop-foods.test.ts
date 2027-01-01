import { uuidv7, type CustomFood, type Food, type FoodEntry, type MealItem } from '@ft/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import { readMealDraft, writeMealDraft } from '@/db/mealDraft';
import { createFoodPick } from '@/features/desktop/foods/pick';
import type { PickTab } from '@/features/desktop/foods/pickTab';
import {
  allFoods,
  basisGrams,
  basisText,
  foodOf,
  foodRow,
  foodUses,
  groupWord,
  inGroup,
  valueOf,
} from '@/features/desktop/foods/rows';

const food = (id: string, name: string, extra: Partial<Food> = {}): Food => ({
  id,
  source: id.startsWith('bls:') ? 'bls' : 'off',
  sourceId: id.slice(4),
  name,
  nameEn: null,
  brand: null,
  group: null,
  unit: 'g',
  nutrients: { ENERCC: 200, PROT625: 10 },
  portions: [],
  ...extra,
});
const own = (id: string, name: string, barcode: string | null = null) =>
  ({
    id,
    name,
    barcode,
    brand: 'Hof',
    unit: 'g',
    nutrients: {},
    portions: [],
    deleted: false,
  }) as unknown as CustomFood;
const entry = (foodId: string, date: string, loggedAt: number) =>
  ({
    id: uuidv7(),
    foodId,
    date,
    loggedAt,
    name: 'Riegel',
    brand: null,
    per100: { ENERCC: 400 },
    deleted: false,
  }) as unknown as FoodEntry;

describe('the rows of the foods list', () => {
  const uses = foodUses([entry('off:1', '2026-01-02', 2), entry('off:1', '2026-01-03', 1)]);

  it('counts every entry, keeps the latest day and the entry logged last', () => {
    expect(uses.get('off:1')).toMatchObject({ count: 2, date: '2026-01-03', lastLoggedAt: 2 });
  });

  it('lists own, database, stored and only eaten foods, a corrected product once', () => {
    const list = allFoods(
      [food('bls:A100', 'Apfel')],
      [own('o1', 'Zimt', '99')],
      [food('off:99', 'Zimt vom Laden', { sourceId: '99' })],
      uses,
    );
    expect(list.map((f) => f.name)).toEqual(['Apfel', 'Riegel', 'Zimt']);
  });

  it('computes the values for 100 g, the portion and 100 kcal', () => {
    const row = foodRow(
      food('bls:A100', 'Apfel', { portions: [{ label: 'Stück', grams: 50 }] }),
      new Map(),
      new Map(),
    );
    expect([basisGrams(row, '100'), basisGrams(row, 'portion'), basisGrams(row, 'kcal')]).toEqual([
      100, 50, 50,
    ]);
    expect(valueOf(row, 'PROT625', 'kcal')).toBe(5);
    expect(valueOf({ ...row, portion: null }, 'PROT625', 'portion')).toBeNull();
  });

  it('gives 100 kcal for every food, and says what is missing', () => {
    const of = (kcal: number) =>
      foodRow(food('bls:A100', 'Apfel', { nutrients: { ENERCC: kcal } }), new Map(), new Map());
    // 333 * (10000 / 333) / 100 is not 100 in floating point for every value.
    for (let kcal = 1; kcal < 900; kcal++) expect(valueOf(of(kcal), 'ENERCC', 'kcal')).toBe(100);
    expect(basisText(of(0), 'kcal')).toBe('keine Kalorien');
    expect(basisText(of(0), 'portion')).toBe('keine Portion');
    expect(basisText(of(200), 'kcal')).toBe('50 g');
  });

  it('knows the group, its word and the food of an address', () => {
    const custom = food('o1', 'Zimt', { source: 'custom', brand: 'Hof' });
    expect([inGroup(custom, 'own'), inGroup(custom, 'Obst'), groupWord(custom)]).toEqual([
      true,
      false,
      'Eigene, Hof',
    ]);
    expect(foodOf('/food/bls%3AA100?look=true')).toBe('bls:A100');
    expect(foodOf('/custom-food/new?copy=x')).toBeNull();
  });
});

const item = (foodId: string, grams = 100): MealItem => ({
  foodId,
  source: 'bls',
  name: foodId,
  brand: null,
  grams,
  portionLabel: 'g',
  portionGrams: 1,
  quantity: grams,
  per100: { ENERCC: 100 },
  nutrients: { ENERCC: grams },
});
const make = async (ids: readonly string[]) => ids.map((id) => item(id));
const setUp = () => {
  const db = new UserDb(`t-${uuidv7()}`);
  return { db, pick: createFoodPick(db) };
};
const draftOf = async (db: UserDb, mealId: string | null) =>
  (await readMealDraft(db, mealId!))!.items.map((i) => [i.foodId, i.grams]);

beforeEach(() => sessionStorage.clear());

describe('marked foods as a meal', () => {
  it('starts a draft from the second mark and keeps a set amount over unmarking', async () => {
    const { db, pick } = setUp();
    await pick.mark(new Set(['a']), make);
    expect(pick.get().mealId).toBeNull();
    await pick.mark(new Set(['a', 'b']), make);
    const { mealId } = pick.get();
    expect(await draftOf(db, mealId)).toEqual([
      ['a', 100],
      ['b', 100],
    ]);
    expect(await db.meals.count()).toBe(0);

    const draft = (await readMealDraft(db, mealId!))!;
    await writeMealDraft(db, { ...draft, name: 'Müsli', items: [item('a', 100), item('b', 30)] });
    await pick.mark(new Set(['a', 'c']), make);
    await pick.mark(new Set(['a', 'b', 'c']), make);
    expect(await draftOf(db, mealId)).toEqual([
      ['a', 100],
      ['c', 100],
      ['b', 30],
    ]);
    expect((await readMealDraft(db, mealId!))!.name).toBe('Müsli');
  });

  it('takes a mark away with its ingredient and brings everything back after clearing', async () => {
    const { db, pick } = setUp();
    await pick.mark(new Set(['a', 'b', 'c']), make);
    const { mealId } = pick.get();
    const draft = (await readMealDraft(db, mealId!))!;
    await writeMealDraft(db, { ...draft, name: 'Müsli', items: draft.items.slice(0, 2) });
    await pick.follow();
    expect([...pick.get().marked]).toEqual(['a', 'b']);

    const undo = await pick.clear();
    expect(pick.get()).toMatchObject({ mealId: null });
    expect(await readMealDraft(db, mealId!)).toBeNull();
    await undo!();
    expect([...pick.get().marked]).toEqual(['a', 'b']);
    expect((await readMealDraft(db, mealId!))!.name).toBe('Müsli');
  });

  it('asks nothing back for an untouched draft, and is restored after a reload', async () => {
    const { db, pick } = setUp();
    await pick.mark(new Set(['a', 'b']), make);
    const again = createFoodPick(db);
    await again.restore();
    expect([...again.get().marked]).toEqual(['a', 'b']);
    expect(await again.clear()).toBeNull();
  });

  it('saves the draft as a meal only on demand', async () => {
    const { db, pick } = setUp();
    await pick.mark(new Set(['a', 'b']), make);
    const id = await pick.save('Beides');
    expect((await db.meals.get(id!))?.name).toBe('Beides');
    expect(pick.get()).toMatchObject({ mealId: null });
  });

  /** Names the draft in the editor. */
  const name = async (db: UserDb, mealId: string | null, name: string) =>
    writeMealDraft(db, { ...(await readMealDraft(db, mealId!))!, name });

  it('brings a new selection back that the undo of an older one took the place of', async () => {
    const { db, pick } = setUp();
    await pick.mark(new Set(['a', 'b']), make);
    await name(db, pick.get().mealId, 'Erstes');
    const first = await pick.clear();
    await pick.mark(new Set(['c', 'd']), make);
    const second = pick.get().mealId;
    await name(db, second, 'Zweites');

    const back = await first!();
    expect((await readMealDraft(db, pick.get().mealId!))!.name).toBe('Erstes');
    expect([...pick.get().marked]).toEqual(['a', 'b']);
    await back!();
    expect(pick.get().mealId).toBe(second);
    expect((await readMealDraft(db, second!))!.name).toBe('Zweites');
    expect([...pick.get().marked]).toEqual(['c', 'd']);
  });

  it('restores marks, name and amounts together with deleted foods, all or some of them', async () => {
    const { db, pick } = setUp();
    await pick.mark(new Set(['a', 'b', 'c']), make);
    const { mealId } = pick.get();
    const draft = (await readMealDraft(db, mealId!))!;
    await writeMealDraft(db, { ...draft, name: 'Müsli', items: [item('a'), item('b', 30), item('c')] });
    const some = await pick.without(new Set(['b']));
    expect((await draftOf(db, mealId)).map(([id]) => id)).toEqual(['a', 'c']);
    await some!();
    expect(await draftOf(db, mealId)).toContainEqual(['b', 30]);

    const all = await pick.without(new Set(['a', 'b', 'c']));
    expect(pick.get()).toMatchObject({ mealId: null });
    expect(pick.get().marked.size).toBe(0);
    await all!();
    expect([...pick.get().marked].sort()).toEqual(['a', 'b', 'c']);
    expect((await readMealDraft(db, pick.get().mealId!))!.name).toBe('Müsli');
    expect(await pick.without(new Set(['x']))).toBeNull();
  });

  it('keeps a mark set right after clearing, also of a food that was marked before', async () => {
    const { pick } = setUp();
    await pick.mark(new Set(['a', 'b']), make);
    const cleared = pick.clear();
    const marked = pick.mark(new Set(['a']), make);
    await Promise.all([cleared, marked]);
    expect([...pick.get().marked]).toEqual(['a']);
    expect(pick.get().mealId).toBeNull();
  });

  it('goes on with one ingredient or none left, and knows the amount of a removed one', async () => {
    const { db, pick } = setUp();
    await pick.mark(new Set(['a', 'b']), make);
    const { mealId } = pick.get();
    const draft = (await readMealDraft(db, mealId!))!;
    await writeMealDraft(db, { ...draft, items: [item('a'), item('b', 30)] });
    await pick.follow();
    await writeMealDraft(db, { ...draft, items: [item('a')] });
    await pick.follow();
    expect(pick.get()).toMatchObject({ mealId });
    expect([...pick.get().marked]).toEqual(['a']);
    await pick.mark(new Set(['a', 'b']), make);
    expect(await draftOf(db, mealId)).toEqual([
      ['a', 100],
      ['b', 30],
    ]);
    // The last one removed too: its "Rückgängig" still finds the draft.
    await writeMealDraft(db, { ...draft, items: [] });
    await pick.follow();
    expect(pick.get().mealId).toBe(mealId);
    await writeMealDraft(db, { ...draft, items: [item('b', 30)] });
    await pick.follow();
    expect([...pick.get().marked]).toEqual(['b']);
  });

  it('makes no ingredients of more foods than a meal takes', async () => {
    const { pick } = setUp();
    let made = 0;
    const count = async (ids: readonly string[]) => ((made += ids.length), make(ids));
    const ids = Array.from({ length: 101 }, (_, i) => `f${i}`);
    await pick.mark(new Set(ids), count);
    expect([made, pick.get().mealId]).toEqual([0, null]);
    await pick.mark(new Set(ids.slice(1)), count);
    expect(made).toBe(100);
  });

  it('gives every tab a draft of its own; a new tab takes one no other has', async () => {
    const { db } = setUp();
    const held = new Map<string, object>();
    const tab = (own: { id: string | null }): PickTab => {
      const me = {};
      const release = () => held.forEach((who, id) => who === me && held.delete(id));
      return {
        read: () => own.id,
        write: (id) => void (own.id = id),
        claim: async (id) => {
          release();
          if (held.has(id)) return false;
          held.set(id, me);
          return true;
        },
        release,
      };
    };
    const [one, two] = [{ id: null as string | null }, { id: null as string | null }];
    const [first, second] = [createFoodPick(db, tab(one)), createFoodPick(db, tab(two))];
    await first.mark(new Set(['a', 'b']), make);
    await second.restore();
    expect(second.get().marked.size).toBe(0);
    await second.mark(new Set(['c', 'd']), make);
    expect(second.get().mealId).not.toBe(first.get().mealId);

    // Both load anew: each finds its own.
    held.clear();
    const again = createFoodPick(db, tab(one));
    await again.restore();
    expect([...again.get().marked]).toEqual(['a', 'b']);
    // The second tab was closed, a new one is opened.
    const fresh = createFoodPick(db, tab({ id: null }));
    await fresh.restore();
    expect([...fresh.get().marked]).toEqual(['c', 'd']);
  });
});
