import { dayId, earlierWeights, uuidv7 } from '@ft/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { changing, undoChange } from '@/db/change';
import { UserDb } from '@/db/dexie';
import { prepareMealTarget, readDay, renameDiaryMeal } from '@/db/diaryMeals';
import { logFoodEntry, updateFoodEntry } from '@/db/entries';
import { weightChange, writeWeight } from '@/db/weights';
import { deleteRecord, patchRecord, saveRecord, trackChange } from '@/db/write';

/** `trackChange` and `undoChange`: what a save wrote goes back exactly; the pages are in `edit-undo-twin.test.tsx`. */

const DAY = '2026-12-18';
let db: UserDb;
beforeEach(() => {
  db = new UserDb(`change-${uuidv7()}`);
});

const fields = {
  foodId: null,
  source: 'custom' as const,
  name: 'Riegel',
  brand: null,
  grams: 60,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 60,
  per100: { ENERCC: 400 },
  nutrients: { ENERCC: 240 },
};
const log = (over: { meal?: number } = {}) =>
  logFoodEntry(db, { ...fields, meal: 0, mealId: null, aiAnalysisId: null, ...over }, DAY);
const entry = async (id: string) => (await db.foodEntries.get(id))!;
const weigh = (kg: number) =>
  changing(db, [db.weightEntries], () =>
    saveRecord(db, 'weightEntries', { id: dayId.weight(DAY), date: DAY, kg }),
  );
const weight = async () => (await db.weightEntries.get(dayId.weight(DAY)))!;
/** The meals of the day with their live entries, as the diary shows them. */
const day = async () => (await readDay(db, DAY)).map((m) => [m.name, m.entries.map((e) => e.id)] as const);

describe('undoChange', () => {
  it('a record written twice in one save goes back to what it was before', async () => {
    await weigh(82);
    const change = await changing(db, [db.weightEntries], async () => {
      await patchRecord(db, 'weightEntries', dayId.weight(DAY), { kg: 81 });
      await patchRecord(db, 'weightEntries', dayId.weight(DAY), { kg: 80 });
    });
    expect(change).toHaveLength(1);
    expect(await undoChange(db, change)).toBe(true);
    expect((await weight()).kg).toBe(82);
  });

  it('collects nothing of another transaction and needs one of its own', async () => {
    expect(() => trackChange()).toThrow();
    const [change] = await Promise.all([weigh(82), log()]);
    expect(change.map((c) => c.table)).toEqual(['weightEntries']);
  });

  it('several saves lead back one after the other; the older one alone is refused', async () => {
    await weigh(82);
    const first = await weigh(81);
    const second = await weigh(80);
    expect(await undoChange(db, first)).toBe(false);
    expect((await weight()).kg).toBe(80);
    expect(await undoChange(db, second)).toBe(true);
    expect(await undoChange(db, first)).toBe(true);
    expect((await weight()).kg).toBe(82);
  });

  it('the same value entered again is a newer change; step by step all of them lead back', async () => {
    const id = await log();
    const eat = (quantity: number) =>
      changing(db, [db.foodEntries], () => patchRecord(db, 'foodEntries', id, { quantity }));
    await writeWeight(db, DAY, 82);
    const weights = [];
    const amounts = [];
    for (const v of [81, 80, 81]) {
      weights.push(weightChange(await writeWeight(db, DAY, v)));
      amounts.push(await eat(v));
    }
    const now = [await entry(id), await weight()];
    for (const [first, second] of [weights, amounts]) {
      expect(await undoChange(db, first!)).toBe(false);
      // What it would put back is there already: nothing to do, and the newer version stays.
      expect(await undoChange(db, second!)).toBe(true);
    }
    expect([await entry(id), await weight()]).toEqual(now);
    const seen = [];
    for (let i = 2; i >= 0; i--) {
      expect([await undoChange(db, weights[i]!), await undoChange(db, amounts[i]!)]).toEqual([true, true]);
      const w = await weight();
      seen.push([(await entry(id)).quantity, w.kg, earlierWeights(w).map((e) => e.kg)]);
    }
    expect(seen).toEqual([
      [80, 80, [81, 82]],
      [81, 81, [82]],
      [60, 82, []],
    ]);
  });

  it('a record the save created becomes a tombstone that is not in the trash', async () => {
    const change = await weigh(82);
    expect(await undoChange(db, change)).toBe(true);
    expect(await weight()).toMatchObject({ deleted: true, purgedAt: expect.any(Number) });
  });

  it('all or nothing: one newer record keeps the others, too', async () => {
    const [a, b] = [await log(), await log()];
    const change = await changing(db, [db.foodEntries], async () => {
      await patchRecord(db, 'foodEntries', a, { quantity: 90 });
      await deleteRecord(db, 'foodEntries', b);
    });
    await patchRecord(db, 'foodEntries', b, { deleted: false });
    await patchRecord(db, 'foodEntries', b, { quantity: 5 });
    expect(await undoChange(db, change)).toBe(false);
    expect((await entry(a)).quantity).toBe(90);
  });

  it('a change the sync stamped with the time of the server is still the written one', async () => {
    await weigh(82);
    const change = await weigh(81);
    const now = await weight();
    await db.weightEntries.put({ ...now, updatedAt: now.updatedAt - 600_000 });
    expect(await undoChange(db, change)).toBe(true);
    expect((await weight()).kg).toBe(82);
  });
});

describe('an entry changed and moved into another meal', () => {
  /** Two entries in the breakfast without a record; the first gets another amount and begins a new meal. */
  async function move() {
    const [a, b] = [await log(), await log()];
    const before = { a: await entry(a), b: await entry(b), day: await day() };
    const change = await updateFoodEntry(
      db,
      before.a,
      { ...fields, quantity: 90 },
      { date: DAY, meal: 0, dm: 'new', name: 'Brunch' },
    );
    return { a, b, before, change };
  }

  it('goes back with the records of both meals, and can be moved again', async () => {
    const { a, b, before, change } = await move();
    expect(await day()).toHaveLength(2);
    // The breakfast got its record, too, and the entry left in it its id.
    expect((await entry(b)).diaryMealId).toBe(dayId.diaryMeal(DAY, 0));
    expect(await undoChange(db, change)).toBe(true);
    expect(await entry(a)).toEqual({ ...before.a, updatedAt: expect.any(Number) });
    expect(await entry(b)).toEqual({ ...before.b, updatedAt: expect.any(Number) });
    expect((await db.diaryMeals.toArray()).every((m) => m.deleted)).toBe(true);
    expect(await day()).toEqual(before.day);

    // The tombstones count as no record: both meals are written down again, nobody changes places.
    await updateFoodEntry(db, await entry(a), fields, { date: DAY, meal: 0, dm: 'new', name: 'Brunch' });
    expect((await db.diaryMeals.get(dayId.diaryMeal(DAY, 0)))!.deleted).toBe(false);
    expect((await entry(b)).diaryMealId).toBe(dayId.diaryMeal(DAY, 0));
    expect(new Map(await day())).toEqual(
      new Map([
        ['Frühstück', [b]],
        ['Brunch', [a]],
      ]),
    );
  });

  it('a meal renamed after the undo gets its record and its entries back', async () => {
    const { a, b, change } = await move();
    await undoChange(db, change);
    const [breakfast] = await readDay(db, DAY);
    await renameDiaryMeal(db, breakfast!, 'Früh');
    expect(await day()).toEqual([['Früh', expect.arrayContaining([a, b])]]);
    expect((await entry(b)).diaryMealId).toBe(dayId.diaryMeal(DAY, 0));
  });

  it('a meal renamed meanwhile stays, the entry goes back', async () => {
    const { a, b, before, change } = await move();
    const breakfast = (await readDay(db, DAY)).find((m) => m.name === 'Frühstück')!;
    await renameDiaryMeal(db, breakfast, 'Früh');
    expect(await undoChange(db, change)).toBe(true);
    expect(await entry(a)).toMatchObject({ quantity: 60, diaryMealId: before.a.diaryMealId });
    expect(new Map(await day()).get('Früh')).toContain(b);
  });

  it('something logged into the new meal meanwhile stays there', async () => {
    const { change } = await move();
    const brunch = (await readDay(db, DAY)).find((m) => m.name === 'Brunch')!;
    const target = await prepareMealTarget(db, { date: DAY, meal: brunch.slot, dm: brunch.id });
    const late = await logFoodEntry(
      db,
      { ...fields, meal: target.meal, mealId: null, aiAnalysisId: null },
      DAY,
      target,
    );
    expect(await undoChange(db, change)).toBe(true);
    expect(new Map(await day()).get('Brunch')).toEqual([late]);
  });
});
