import { uuidv7, type DiaryMeal, type FoodEntry, type ISODate } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import { readDay, reorderMealEntries } from '@/db/diaryMeals';
import { logTrainings, reorderTrainings } from '@/db/entries';
import { renumberRows, rowKey, type OrderRow } from '@/db/rowOrder';
import { saveRecord } from '@/db/write';

/**
 * The one order rule of the diary's sortable rows (`renumberRows`): the meal card's rows
 * (`reorderMealEntries`) and the training card's rows (`reorderTrainings`) both hand their existing
 * `loggedAt` values out again in the new order, a group or package as one unit.
 */

const db = () => new UserDb(`order-${uuidv7()}`);
const DAY = '2026-12-01' as ISODate;
const at = (h: number, m = 0) =>
  new Date(`2026-12-01T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime();

describe('renumberRows (pure)', () => {
  const e = (id: string, loggedAt: number) => ({ id, loggedAt });
  const single = (id: string, loggedAt: number): OrderRow<ReturnType<typeof e>> => ({
    kind: 'entry',
    entry: e(id, loggedAt),
  });

  it('hands the existing values out in the new order; unchanged entries are not named', () => {
    const rows = [single('a', 10), single('b', 50), single('c', 90)];
    const { previous, changes } = renumberRows(rows, ['b', 'a', 'c']);
    expect(previous).toEqual(['a', 'b', 'c']);
    expect(changes.map((c) => [c.entry.id, c.loggedAt])).toEqual([
      ['b', 10],
      ['a', 50],
    ]);
  });

  it('a group moves as one unit, its entries side by side in their inner order', () => {
    const rows: OrderRow<ReturnType<typeof e>>[] = [
      single('a', 10),
      { kind: 'group', groupId: 'g', entries: [e('g1', 20), e('g2', 21), e('g3', 22)] },
      single('b', 30),
    ];
    expect(rows.map(rowKey)).toEqual(['a', 'group:g', 'b']);
    const { changes } = renumberRows(rows, ['group:g', 'b', 'a']);
    expect(Object.fromEntries(changes.map((c) => [c.entry.id, c.loggedAt]))).toEqual({
      g1: 10,
      g2: 20,
      g3: 21,
      b: 22,
      a: 30,
    });
  });

  it('ignores unknown and repeated keys, appends rows left out, makes equal values distinct', () => {
    const rows = [single('a', 5), single('b', 5), single('c', 7)];
    const { changes } = renumberRows(rows, ['c', 'nope', 'c']);
    // c, then a and b in their old order; 5, 5, 7 become 5, 6, 7.
    expect(Object.fromEntries(changes.map((x) => [x.entry.id, x.loggedAt]))).toEqual({ c: 5, a: 6, b: 7 });
  });
});

function food(id: string, name: string, loggedAt: number, over: Partial<FoodEntry> = {}) {
  return {
    id,
    date: DAY,
    meal: 0,
    loggedAt,
    foodId: 'bls:X912033',
    source: 'bls',
    name,
    brand: null,
    grams: 100,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: { ENERCC: 100 },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
    ...over,
  } satisfies Omit<FoodEntry, 'updatedAt' | 'deleted'>;
}

const names = async (d: UserDb, mealId: string) =>
  (await readDay(d, DAY)).find((m) => m.id === mealId)!.entries.map((e) => e.name);

describe('reorderMealEntries (the rows of one diary meal)', () => {
  it('reorders single entries and groups as units; only changed entries are written, with sync fields', async () => {
    const d = db();
    await saveRecord(d, 'foodEntries', food('a', 'Apfel', at(8, 0)));
    await saveRecord(d, 'foodEntries', food('r', 'Reis', at(8, 10), { groupId: 'g', groupName: 'Bowl' }));
    await saveRecord(d, 'foodEntries', food('h', 'Huhn', at(8, 10) + 1, { groupId: 'g', groupName: 'Bowl' }));
    await saveRecord(d, 'foodEntries', food('k', 'Kaffee', at(8, 40)));
    const meal = (await readDay(d, DAY))[0]!;
    const before = new Map((await d.foodEntries.toArray()).map((e) => [e.id, e]));
    await d.outbox.clear();

    const previous = await reorderMealEntries(d, DAY, meal.id, ['a', 'k', 'group:g']);
    expect(previous).toEqual(['a', 'group:g', 'k']);
    expect(await names(d, meal.id)).toEqual(['Apfel', 'Kaffee', 'Reis', 'Huhn']);
    // The set of times stays: the earliest and the latest moment of the meal are the same.
    const after = await d.foodEntries.toArray();
    expect(after.map((e) => e.loggedAt).sort()).toEqual([...before.values()].map((e) => e.loggedAt).sort());
    // Apfel keeps its place and is not written; the others are, each once in the outbox, newer version.
    expect(await d.foodEntries.get('a')).toEqual(before.get('a'));
    const outbox = await d.outbox.toArray();
    expect(outbox.map((o) => o.id).sort()).toEqual(['h', 'k', 'r']);
    for (const o of outbox) {
      const now = (await d.foodEntries.get(o.id))!;
      expect(o.table).toBe('foodEntries');
      expect(o.updatedAt).toBe(now.updatedAt);
      expect(now.updatedAt).toBeGreaterThan(before.get(o.id)!.updatedAt);
    }

    // Undo restores every value exactly.
    await reorderMealEntries(d, DAY, meal.id, previous);
    expect(await names(d, meal.id)).toEqual(['Apfel', 'Reis', 'Huhn', 'Kaffee']);
    for (const e of await d.foodEntries.toArray()) expect(e.loggedAt).toBe(before.get(e.id)!.loggedAt);
  });

  it('a changed entry names its meal, so its new time never hands it to another meal of the index', async () => {
    const d = db();
    const record = (id: string, eatenAt: number): DiaryMeal =>
      ({ id, date: DAY, name: 'Frühstück', eatenAt, slot: 0, timeEdited: false, bolus: null }) as DiaryMeal;
    await saveRecord(d, 'diaryMeals', record('m1', at(7)));
    await saveRecord(d, 'diaryMeals', record('m2', at(9)));
    // Moved into m2 earlier (named), logged at 8:30; the other one found m2 by its time (9:30).
    await saveRecord(d, 'foodEntries', food('x', 'Brot', at(8, 30), { diaryMealId: 'm2' }));
    await saveRecord(d, 'foodEntries', food('y', 'Käse', at(9, 30)));
    await saveRecord(d, 'foodEntries', food('z', 'Ei', at(7, 10)));
    expect(await names(d, 'm2')).toEqual(['Brot', 'Käse']);

    await reorderMealEntries(d, DAY, 'm2', ['y', 'x']);
    expect(await names(d, 'm2')).toEqual(['Käse', 'Brot']);
    expect(await names(d, 'm1')).toEqual(['Ei']);
    expect((await d.foodEntries.get('y'))!.diaryMealId).toBe('m2');
    expect((await d.foodEntries.get('z'))!.diaryMealId).toBeNull();
  });

  it('a meal of the index without a record (dm:) keeps its time, an unknown meal writes nothing', async () => {
    const d = db();
    await saveRecord(d, 'foodEntries', food('a', 'Apfel', at(8)));
    await saveRecord(d, 'foodEntries', food('b', 'Birne', at(8, 30)));
    const meal = (await readDay(d, DAY))[0]!;
    expect(meal.virtual).toBe(true);
    await reorderMealEntries(d, DAY, meal.id, ['b', 'a']);
    const now = (await readDay(d, DAY))[0]!;
    expect(now.id).toBe(meal.id);
    expect(now.eatenAt).toBe(meal.eatenAt);
    expect(now.entries.map((e) => e.name)).toEqual(['Birne', 'Apfel']);
    expect(await d.diaryMeals.count()).toBe(0);

    await d.outbox.clear();
    expect(await reorderMealEntries(d, DAY, 'nope', ['a', 'b'])).toEqual([]);
    expect(await d.outbox.count()).toBe(0);
  });
});

describe('reorderTrainings follows the same rule', () => {
  it('keeps the day’s values when they lie apart, and undo restores them exactly', async () => {
    const d = db();
    const row = (typeKey: string) => ({
      typeKey,
      name: typeKey,
      minutes: 30,
      intensity: 'moderate' as const,
      met: 6,
      weightKg: 80,
      kcal: 200,
      note: null,
    });
    const [run] = await logTrainings(d, DAY, [row('running')]);
    const [bike] = await logTrainings(d, DAY, [row('cycling')]);
    await d.exerciseEntries.update(run!, { loggedAt: at(7) });
    await d.exerciseEntries.update(bike!, { loggedAt: at(18) });
    const previous = await reorderTrainings(d, DAY, [bike!, run!]);
    expect((await d.exerciseEntries.get(bike!))!.loggedAt).toBe(at(7));
    expect((await d.exerciseEntries.get(run!))!.loggedAt).toBe(at(18));
    await reorderTrainings(d, DAY, previous);
    expect((await d.exerciseEntries.get(run!))!.loggedAt).toBe(at(7));
    expect((await d.exerciseEntries.get(bike!))!.loggedAt).toBe(at(18));
  });
});
