import { computeItem, N, portionsFor, uuidv7, type Food, type FoodEntry, type Portion } from '@ft/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userRow } from '@/db/aiDraft';
import { UserDb } from '@/db/dexie';
import { deleteUserPortion, saveCustomFood, saveUserPortion } from '@/db/portions';
import { saveRecord } from '@/db/write';
import {
  editNutrients,
  initFromFood,
  per100Of,
  putPortion,
  renamedForWeight,
  setField,
  setServing,
  switchBasis,
  waitsForServing,
  type BasisState,
} from '@/features/foods/customFoodForm';
import { itemWithAmount } from '@/features/meals/IngredientCard';
import { entryAmountLabel } from '@/features/diary/MealCard';
import { rowAmount, rowFoodAmount, userPortions } from '@/foods/foodService';
import { editorPortions } from '@/lib/amounts';

/* Report 2026-12-22: a portion "Bonbon" of 2,35 g added to an own food that already had a "Bonbon" was never offered. */

const old: Portion = { label: 'Bonbon', grams: 100 };
const bonbon: Portion = { label: 'Bonbon', grams: 2.35 };
const food: Food = {
  id: 'f1',
  source: 'custom',
  sourceId: null,
  name: 'Kamelle',
  nameEn: null,
  brand: null,
  group: null,
  unit: 'g',
  nutrients: { [N.kcal]: 400 },
  portions: [old],
};

describe('one portion per name, the latest counts', () => {
  it('offers the second "Bonbon" a food was given, not the first', () => {
    const offered = portionsFor({ ...food, portions: [old, bonbon] });
    expect(offered.filter((p) => p.label === 'Bonbon')).toEqual([bonbon]);
  });

  it("the person's own comes before the food's of the same name", () => {
    expect(portionsFor(food, [bonbon])[0]).toEqual(bonbon);
    expect(portionsFor(food, [bonbon]).filter((p) => p.label === 'Bonbon')).toHaveLength(1);
  });

  it('the editor list puts a known name at its place and drops a second one', () => {
    const slice = { label: 'Scheibe', grams: 25 };
    expect(putPortion([old, slice], { label: 'bonbon', grams: 2.35 })).toEqual([
      { label: 'bonbon', grams: 2.35 },
      slice,
    ]);
    expect(putPortion([old, slice], { label: 'Bonbon', grams: 3 }, 1)).toEqual([
      { label: 'Bonbon', grams: 3 },
    ]);
    expect(putPortion([slice], bonbon)).toEqual([slice, bonbon]);
  });

  it('a name that states its weight follows a changed weight', () => {
    const p = { label: 'Portion (100 g)', grams: 100 };
    expect(renamedForWeight(p, { ...p, grams: 2.35 }).label).toBe('Portion (2,35 g)');
    expect(renamedForWeight(p, { label: 'Bonbon', grams: 2.35 }).label).toBe('Bonbon');
    expect(renamedForWeight(p, { label: 'Bonbon (3 g)', grams: 3 }).label).toBe('Bonbon (3 g)');
  });
});

describe('a portion whose weight was changed after it was logged', () => {
  it('stands on the wheel beside the one of the entry, which stays as it was', () => {
    const units = editorPortions('g', portionsFor({ ...food, portions: [bonbon] }), old);
    expect(units.slice(0, 3)).toEqual([{ label: '1 g', grams: 1 }, bonbon, old]);
  });

  it('an ingredient takes the new weight', () => {
    const { grams, nutrients } = computeItem({
      per100: food.nutrients,
      portionLabel: 'Bonbon',
      portionGrams: 100,
      quantity: 1,
    });
    const item = {
      foodId: 'f1',
      source: 'custom' as const,
      name: 'Kamelle',
      brand: null,
      grams,
      portionLabel: 'Bonbon',
      portionGrams: 100,
      quantity: 1,
      per100: food.nutrients,
      nutrients,
    };
    const next = itemWithAmount(item, { portion: bonbon, quantity: 3 });
    expect(next).toMatchObject({ portionGrams: 2.35, quantity: 3, grams: 7.05 });
    expect(entryAmountLabel(next)).toBe('3 × Bonbon · 7,05\u00a0g');
  });

  it('the search row shows, copies and logs the last amount with the new weight', () => {
    const last = {
      source: 'custom',
      grams: 200,
      portionLabel: 'Bonbon',
      portionGrams: 100,
      quantity: 2,
    } as FoodEntry;
    const usage = new Map([['f1', { count: 1, lastLoggedAt: 1, last }]]);
    const now = { ...food, portions: [bonbon] };
    expect(rowFoodAmount(now, usage)).toEqual({ portionLabel: 'Bonbon', portionGrams: 2.35, quantity: 2 });
    expect(rowAmount(now, usage)!.kcal).toBeCloseTo(18.8);
    expect(rowAmount(now)!.label).toBe('Bonbon (2,35\u00a0g)');
  });
});

it('the AI review keeps the decimals of an added food', () => {
  expect(userRow('Kamelle', food, 2.35, bonbon).grams).toBe(2.35);
});

describe('stored portions', () => {
  let db: UserDb;
  beforeEach(() => {
    db = new UserDb(uuidv7());
  });
  afterEach(() => db.delete());

  it('a second one of a name changes the first; older doubles show the latest', async () => {
    await saveUserPortion(db, 'f1', old);
    await saveUserPortion(db, 'f1', { label: 'Scheibe', grams: 25 });
    await saveUserPortion(db, 'f1', bonbon);
    expect(await db.foodPortions.count()).toBe(2);
    expect((await userPortions(db, 'f1')).find((p) => p.label === 'Bonbon')!.grams).toBe(2.35);
    // What older versions stored: two live records of one name.
    for (const grams of [100, 2.35])
      await saveRecord(db, 'foodPortions', { id: uuidv7(), foodId: 'f2', label: 'Bonbon', grams });
    expect((await userPortions(db, 'f2')).map((p) => p.grams)).toEqual([2.35]);
  });

  it('refuses an impossible weight instead of dropping it silently', async () => {
    await expect(saveUserPortion(db, 'f1', { label: 'Bonbon', grams: 0 })).rejects.toThrow();
    expect(await db.foodPortions.count()).toBe(0);
  });

  it('the editor takes the portions of the food page over into the food, in one step', async () => {
    await saveUserPortion(db, 'f1', bonbon);
    const [own] = await userPortions(db, 'f1');
    await saveCustomFood(
      db,
      'f1',
      { name: 'Kamelle', brand: null, barcode: null, unit: 'g', nutrients: {}, portions: [bonbon] },
      [own!.id],
    );
    expect(await userPortions(db, 'f1')).toEqual([]);
    expect((await db.customFoods.get('f1'))!.portions).toEqual([bonbon]);
    expect(await db.outbox.get(`foodPortions:${own!.id}`)).toBeTruthy();
  });

  it('older doubles of a name (8,7 g, then 2,35 g) never come back after a delete or a save', async () => {
    const store = async (foodId: string) => {
      for (const grams of [8.7, 2.35])
        await saveRecord(db, 'foodPortions', { id: uuidv7(), foodId, label: 'Bonbon', grams });
      const [own] = await userPortions(db, foodId);
      expect(own!.grams).toBe(2.35);
      return own!.id;
    };
    expect(await deleteUserPortion(db, await store('f1'))).toHaveLength(2);
    expect(await userPortions(db, 'f1')).toEqual([]);
    const id = await store('f2');
    const fields = { name: 'K', brand: null, barcode: null, unit: 'g' as const, nutrients: {}, portions: [] };
    await saveCustomFood(db, 'f2', fields, [id]);
    expect(await userPortions(db, 'f2')).toEqual([]);
  });

  it('changes one by its id, also its name', async () => {
    await saveUserPortion(db, 'f1', bonbon);
    const [own] = await userPortions(db, 'f1');
    await saveUserPortion(db, 'f1', { label: 'Drops', grams: 3 }, own!.id);
    expect(await userPortions(db, 'f1')).toEqual([{ id: own!.id, label: 'Drops', grams: 3 }]);
  });
});

/* The second report of that day: 10 g showed 1 549 kcal, the food held 15 493,617 kcal per 100 g. */
describe('own food form: "pro Portion" converts the values, it never relabels them', () => {
  const per100 = { [N.kcal]: 364.1, [N.kj]: 1523.394, [N.carbs]: 89, [N.fat]: 0.9 };
  const opened = (): BasisState => ({
    mode: 'per100',
    servingGrams: null,
    nutrients: initFromFood(per100),
    base: null,
  });

  it('a stored food saved per portion of 2,35 g keeps its values, however often', () => {
    let s = opened();
    for (let i = 0; i < 3; i++) {
      s = switchBasis(s, 'perPortion');
      if (i === 0) expect(waitsForServing(s)).toBe(true);
      // As typed: "2", "2,3", "2,35".
      for (const g of [2, 2.3, 2.35]) s = setServing(s, g);
      expect(waitsForServing(s)).toBe(false);
      expect(s.nutrients.values.carbs).toBeCloseTo(2.0915);
      expect(per100Of(s)).toEqual(per100);
      s = switchBasis(s, 'per100');
      expect(per100Of(s)).toEqual(per100);
    }
  });

  it('a value typed per portion counts for the portion, the others stay', () => {
    let s = setServing(switchBasis(opened(), 'perPortion'), 2.35);
    s = editNutrients(s, (n) => setField(n, 'carbs', 2));
    expect(per100Of(s)![N.carbs]).toBeCloseTo(85.106);
    expect(per100Of(s)![N.fat]).toBe(0.9);
    // A corrected size changes nothing about the food.
    const before = per100Of(s);
    expect(per100Of(setServing(s, 5))).toEqual(before);
  });

  it('values typed per portion from the start count for the size given', () => {
    let s = switchBasis({ ...opened(), nutrients: initFromFood(null) }, 'perPortion');
    expect(waitsForServing(s)).toBe(false);
    s = editNutrients(s, (n) => setField(n, 'kcal', 175));
    expect(per100Of(s)).toBeNull();
    s = setServing(s, 45);
    expect(per100Of(s)![N.kcal]).toBeCloseTo(388.889);
    s = setServing(s, 50);
    expect(per100Of(s)![N.kcal]).toBe(350);
    expect(per100Of(switchBasis(s, 'per100'))![N.kcal]).toBe(350);
  });
});
