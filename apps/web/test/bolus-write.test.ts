import { bolusAdvice, currentBolusRules, dayId, eatenAtOf, uuidv7, type MealItem } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { confirmBolus, removeBolus, restoreBolus } from '@/db/bolus';
import { prepareMealTarget, readDay, setDiaryMealTime } from '@/db/diaryMeals';
import { UserDb } from '@/db/dexie';
import { logItems } from '@/db/entries';
import { saveRecord } from '@/db/write';

const DATE = '2026-12-07';
const at = (hour: number, minute = 0) => eatenAtOf(DATE, hour, minute);
const db = () => new UserDb(`bolus-${uuidv7()}`);

const pizza: MealItem = {
  foodId: 'bls:X912033',
  source: 'bls',
  name: 'Pizza Margherita (mit Tomatensauce, Mozzarella)',
  brand: null,
  grams: 350,
  portionLabel: null,
  portionGrams: null,
  quantity: 350,
  per100: null,
  nutrients: { ENERCC: 780, PROT625: 27, FAT: 47, CHO: 70 },
};

const adviceOf = (items: MealItem[]) => bolusAdvice(items, currentBolusRules(DATE))!;

describe('confirming a bolus', () => {
  it('freezes the advice, sets the time and undo puts both back', async () => {
    const d = db();
    const target = await prepareMealTarget(d, { date: DATE, meal: 2, dm: 'new' }, at(19));
    await logItems(d, [pizza], target);
    const [meal] = await readDay(d, DATE);
    const undo = await confirmBolus(d, meal!, adviceOf([pizza]), 'steady', at(19, 34));
    const [done] = await readDay(d, DATE);
    expect(done!.eatenAt).toBe(at(19, 34));
    expect(done!.timeEdited).toBe(true);
    expect(done!.bolus).toMatchObject({
      rules: 1,
      kind: 'pizza',
      carbsG: 70,
      confirmedAt: at(19, 34),
      glucose: 'steady',
    });
    expect(await d.outbox.get(`diaryMeals:${meal!.id}`)).toBeTruthy();

    await restoreBolus(d, done!, undo);
    const [back] = await readDay(d, DATE);
    expect(back!.eatenAt).toBe(meal!.eatenAt);
    expect(back!.timeEdited).toBe(false);
    expect(back!.bolus).toBeNull();
  });

  it('writes a meal without a record under its dm id and attaches its entries', async () => {
    const d = db();
    const e = await saveRecord(d, 'foodEntries', {
      ...pizza,
      id: uuidv7(),
      date: DATE,
      meal: 1,
      loggedAt: at(12),
      mealId: null,
      aiAnalysisId: null,
      groupId: null,
      groupName: null,
      photoId: null,
      photoIds: null,
      note: null,
      diaryMealId: null,
    });
    const [meal] = await readDay(d, DATE);
    expect(meal!.virtual).toBe(true);
    await confirmBolus(d, meal!, adviceOf([pizza]), 'steady', at(12, 10));
    const record = await d.diaryMeals.get(dayId.diaryMeal(DATE, 1));
    expect(record?.bolus?.kind).toBe('pizza');
    expect((await d.foodEntries.get(e.id))?.diaryMealId).toBe(record!.id);
  });

  it('a time set by hand afterwards keeps the bolus; removing keeps the time', async () => {
    const d = db();
    const target = await prepareMealTarget(d, { date: DATE, meal: 1, dm: 'new' }, at(12));
    await logItems(d, [pizza], target);
    const [meal] = await readDay(d, DATE);
    await confirmBolus(d, meal!, adviceOf([pizza]), 'steady', at(12, 34));
    await setDiaryMealTime(d, (await readDay(d, DATE))[0]!, at(12, 40));
    const [moved] = await readDay(d, DATE);
    expect(moved!.bolus?.confirmedAt).toBe(at(12, 34));

    const removed = await removeBolus(d, moved!.id);
    const [gone] = await readDay(d, DATE);
    expect(gone!.bolus).toBeNull();
    expect(gone!.eatenAt).toBe(at(12, 40));

    await restoreBolus(d, gone!, { bolus: removed });
    expect((await readDay(d, DATE))[0]!.bolus).toEqual(removed);
  });

  it('a second confirmation replaces the first, undo brings the first back', async () => {
    const d = db();
    const target = await prepareMealTarget(d, { date: DATE, meal: 1, dm: 'new' }, at(12));
    await logItems(d, [pizza], target);
    await confirmBolus(d, (await readDay(d, DATE))[0]!, adviceOf([pizza]), 'steady', at(12, 30));
    const first = (await readDay(d, DATE))[0]!.bolus;
    const twice = [pizza, { ...pizza, nutrients: { CHO: 20 } }];
    const undo = await confirmBolus(d, (await readDay(d, DATE))[0]!, adviceOf(twice), 'falling', at(12, 50));
    expect((await readDay(d, DATE))[0]!.bolus?.carbsG).toBe(90);
    await restoreBolus(d, (await readDay(d, DATE))[0]!, undo);
    const [back] = await readDay(d, DATE);
    expect(back!.bolus).toEqual(first);
    expect(back!.eatenAt).toBe(at(12, 30));
  });
});
