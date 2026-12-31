import { uuidv7, type CustomFood, type Food, type FoodEntry, type MealItem } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import { readMealDraft, writeMealDraft } from '@/db/mealDraft';
import { createFoodPick } from '@/features/desktop/foods/pick';
import {
  allFoods,
  basisGrams,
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
});
