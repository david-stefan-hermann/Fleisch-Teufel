/** The week plan on one device (`db/plan.ts`); two devices are in `apps/api/test/device-sync.test.ts`. */
import {
  addDays,
  eatenAtOf,
  planLogId,
  SETTINGS_ID,
  uuidv7,
  type CustomFood,
  type Meal,
  type MealItem,
} from '@ft/shared';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { createBackup, parseBackup, restoreBackup } from '@/db/backup';
import { undoChange } from '@/db/change';
import {
  copyToClipboard,
  foodClipboard,
  pasteClipboard,
  planClipboard,
  readClipboard,
  type Clipboard,
} from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { prepareMealTarget, readDay } from '@/db/diaryMeals';
import { logItems } from '@/db/entries';
import {
  addPlanned,
  changePlannedPortions,
  clearPlan,
  copyChosenTo,
  copyOfChosen,
  copyOfDays,
  copyPlanDays,
  copyPlannedToClipboard,
  copyPlanToClipboard,
  deleteChosen,
  deletePlanned,
  dishesOfClipboard,
  inTransaction,
  logPlanDay,
  logPlanned,
  movePlanned,
  placeCopied,
  placeCopy,
  planCopyOf,
  planTables,
  readPlan,
  readPlanShopping,
  renamePlanNote,
  type NewPlanned,
} from '@/db/plan';
import { DEFAULT_SETTINGS, saveSettings } from '@/db/settings';
import {
  addPlannedShopping,
  addShoppingEntries,
  createShoppingGroup,
  readShoppingList,
  setShoppingDone,
  startNewShoppingList,
} from '@/db/shopping';
import { purgeRecords } from '@/db/trash';
import { runUndo } from '@/db/undo';
import { deleteRecord, patchRecord, saveRecord, restoreRecord } from '@/db/write';

const TODAY = '2026-12-30';
const [TOMORROW, NEXT] = [addDays(TODAY, 1), addDays(TODAY, 2)];
const YESTERDAY = addDays(TODAY, -1);
const opts = { today: TODAY };
const open = () => new UserDb(`plan-${uuidv7()}`);

const item = (over: Partial<MealItem> = {}): MealItem => ({
  foodId: 'bls:E111100',
  source: 'bls',
  name: 'Hühnerei roh',
  brand: null,
  grams: 60,
  portionLabel: 'Stück (M)',
  portionGrams: 60,
  quantity: 1,
  per100: { ENERCC: 150 },
  nutrients: { ENERCC: 90 },
  ...over,
});
const oats = item({
  foodId: 'bls:C133000',
  name: 'Hafer Flocken',
  grams: 50,
  portionLabel: null,
  portionGrams: null,
  quantity: 50,
  per100: { ENERCC: 360 },
  nutrients: { ENERCC: 180 },
});

async function meal(d: UserDb, name = 'Rührei', items: MealItem[] = [item(), oats]): Promise<Meal> {
  const id = uuidv7();
  await saveRecord(d, 'meals', { id, name, items, photoId: null } as never);
  return (await d.meals.get(id))!;
}
const place = (date = TODAY, slot = 1, mealName: string | null = null) => ({ date, slot, mealName });
const dish = (m: Meal, over: Partial<NewPlanned> = {}): NewPlanned => ({
  ...place(),
  name: m.name,
  mealId: m.id,
  items: null,
  portions: 1,
  ...over,
});
const note = (name: string, over: Partial<NewPlanned> = {}): NewPlanned => ({
  ...place(),
  name,
  mealId: null,
  items: null,
  portions: 1,
  ...over,
});
/** The plan as text: `['30 Mittagessen: A, B', '31 Abendessen: C']`, logged ones with a tick. */
async function shown(d: UserDb, from = YESTERDAY, to = addDays(TODAY, 14)) {
  const rows = new Map<string, string[]>();
  for (const p of await readPlan(d, from, to)) {
    const key = `${p.entry.date.slice(8)} ${p.mealName}`;
    rows.set(key, [...(rows.get(key) ?? []), (p.logged ? '✓ ' : '') + p.name]);
  }
  return [...rows].map(([key, names]) => `${key}: ${names.join(', ')}`);
}
const living = async (d: UserDb) => (await d.foodEntries.toArray()).filter((e) => !e.deleted);
const [BREAKFAST, LUNCH, DINNER] = DEFAULT_SETTINGS.mealNames as [string, string, string];

describe('reading', () => {
  it('keeps the transaction of the caller, also where nothing is planned and after something was logged', async () => {
    const d = open();
    const read = () =>
      d.transaction('r', [...planTables(d), d.diaryMeals, d.aiQueue], async (tx) => {
        const plan = await readPlan(d, TODAY, NEXT);
        expect(Dexie.currentTransaction).toBe(tx);
        const diary = await inTransaction(() => readDay(d, TODAY));
        expect(Dexie.currentTransaction).toBe(tx);
        await inTransaction(() => readDay(d, TOMORROW));
        expect(Dexie.currentTransaction).toBe(tx);
        return [plan.length, diary.length];
      });
    expect(await read()).toEqual([0, 0]);
    const { ids } = await addPlanned(d, [dish(await meal(d))], opts);
    await logPlanned(d, ids);
    expect(await read()).toEqual([1, 1]);
  });
});

describe('planning', () => {
  it('puts dishes at the end of their meal and takes them back together', async () => {
    const d = open();
    const m = await meal(d);
    await addPlanned(d, [dish(m)], opts);
    const { change, ids } = await addPlanned(d, [note('Rest'), dish(m, place(TOMORROW, 2))], opts);
    expect(ids).toHaveLength(2);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: Rührei, Rest`, `31 ${DINNER}: Rührei`]);
    expect(await undoChange(d, change)).toBe(true);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: Rührei`]);
  });

  it('knows what a dish holds: a meal as it is now, its foods as they are now', async () => {
    const d = open();
    const own = { ...item(), foodId: 'own-1', source: 'custom' as const, name: 'Alt' };
    await saveRecord(d, 'customFoods', {
      ...{ id: 'own-1', name: 'Neu', brand: null, barcode: null, unit: 'g' },
      ...{ nutrients: { ENERCC: 200 }, portions: [] },
    } as Omit<CustomFood, 'updatedAt' | 'deleted'> as never);
    const m = await meal(d, 'Brei', [oats]);
    await addPlanned(
      d,
      [dish(m, { portions: 1.5 }), dish(m, { mealId: null, name: 'Frei', items: [own] })],
      opts,
    );
    await patchRecord(d, 'meals', m.id, { name: 'Haferbrei' });
    const [brei, frei] = await readPlan(d, TODAY, TODAY);
    expect(brei).toMatchObject({ kind: 'meal', name: 'Haferbrei', nutrients: { ENERCC: 270 } });
    expect(frei!.kind).toBe('items');
    expect(frei!.nutrients.ENERCC).toBeCloseTo(120);
  });

  it('plans nothing before today and nothing without a name', async () => {
    const d = open();
    const m = await meal(d);
    const { ids, skipped } = await addPlanned(d, [dish(m, { date: YESTERDAY }), dish(m), note('  ')], opts);
    expect([ids.length, skipped]).toEqual([1, 1]);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: Rührei`]);
  });

  it('keeps own meals by name; one called like a standard meal is that one, also after a renaming', async () => {
    const d = open();
    await saveSettings(d, {});
    await addPlanned(
      d,
      [
        note('Shake', place(TODAY, 0, 'Pre-Workout')),
        note('Brot', place(TODAY, 3, ` ${LUNCH.toLowerCase()} `)),
      ],
      opts,
    );
    expect(await shown(d)).toEqual([`30 ${LUNCH}: Brot`, '30 Pre-Workout: Shake']);
    const names = [...(await d.settings.get(SETTINGS_ID))!.mealNames];
    await saveSettings(d, { mealNames: [names[0]!, 'Pre-Workout', ...names.slice(2)] as never });
    await addPlanned(d, [note('Riegel', place(TODAY, 1))], opts);
    expect((await readPlan(d, TODAY, TODAY)).map((p) => p.mealName)).toEqual(Array(3).fill('Pre-Workout'));
  });

  it('still shows a meal that was deleted, even for good', async () => {
    const d = open();
    const m = await meal(d);
    await addPlanned(d, [dish(m, { portions: 2 })], opts);
    await deleteRecord(d, 'meals', m.id);
    const deleted = [
      expect.objectContaining({ name: 'Rührei', mealDeleted: true, nutrients: { ENERCC: 540 } }),
    ];
    expect(await readPlan(d, TODAY, TODAY)).toEqual(deleted);
    await purgeRecords(d, [{ table: 'meals', id: m.id }] as never);
    expect(await readPlan(d, TODAY, TODAY)).toEqual(deleted);
    await d.meals.delete(m.id);
    expect(await readPlan(d, TODAY, TODAY)).toMatchObject([{ kind: 'missing', name: 'Rührei', items: [] }]);
  });

  it('changes portions by steps that add up, and never below a half', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m), note('Gast')], opts);
    const portions = async () => (await d.planEntries.get(ids[0]!))!.portions;
    await Promise.all([1, 2, 3].map(() => changePlannedPortions(d, ids[0]!, { by: 0.5 })));
    expect(await portions()).toBe(2.5);
    const change = await changePlannedPortions(d, ids[0]!, { by: -9 });
    expect(await portions()).toBe(0.5);
    expect(await undoChange(d, change)).toBe(true);
    expect(await portions()).toBe(2.5);
    await changePlannedPortions(d, ids[0]!, { to: 0.2 });
    await changePlannedPortions(d, ids[0]!, { by: -0.5 });
    expect(await portions()).toBe(0.2);
    expect(await changePlannedPortions(d, ids[0]!, { to: 0 })).toEqual([]);
    expect(await changePlannedPortions(d, ids[1]!, { by: 1 })).toEqual([]);
  });

  it('renames only notes, never to nothing', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m), note('Gast')], opts);
    expect(await renamePlanNote(d, ids[0]!, 'X')).toEqual([]);
    expect(await renamePlanNote(d, ids[1]!, ' ')).toEqual([]);
    await renamePlanNote(d, ids[1]!, ' Essen bei Freunden ');
    expect(await shown(d)).toEqual([`30 ${LUNCH}: Rührei, Essen bei Freunden`]);
  });

  it('deletes with one undo, which refuses after a newer change', async () => {
    const d = open();
    const { ids } = await addPlanned(d, [note('A'), note('B')], opts);
    const gone = await deletePlanned(d, ids);
    expect(await shown(d)).toEqual([]);
    expect(await deletePlanned(d, ids)).toEqual([]);
    expect(await undoChange(d, gone)).toBe(true);
    const renamed = await renamePlanNote(d, ids[0]!, 'A2');
    await renamePlanNote(d, ids[0]!, 'A3');
    expect(await undoChange(d, renamed)).toBe(false);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: A3, B`]);
  });
});

describe('moving', () => {
  const four = async (d: UserDb) =>
    (await addPlanned(d, [note('A'), note('B'), note('C'), note('X', place(TOMORROW, 2))], opts)).ids as [
      string,
      string,
      string,
      string,
    ];

  it('orders within a meal and puts a dish before one of another day', async () => {
    const d = open();
    const [a, , c, x] = await four(d);
    await movePlanned(d, [c], { grabbed: c, to: place(), before: a }, opts);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: C, A, B`, `31 ${DINNER}: X`]);
    const moved = await movePlanned(d, [a], { grabbed: a, to: place(TOMORROW, 2), before: x }, opts);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: C, B`, `31 ${DINNER}: A, X`]);
    expect(await undoChange(d, moved!.change)).toBe(true);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: C, A, B`, `31 ${DINNER}: X`]);
  });

  it('writes nothing when a dish is dropped where it is', async () => {
    const d = open();
    const [a, b] = await four(d);
    const moved = await movePlanned(d, [a], { grabbed: a, to: place(), before: b }, opts);
    expect(moved!.change).toEqual([]);
  });

  it('keeps finding room between two neighbours', async () => {
    const d = open();
    const [a, b, c] = await four(d);
    const pair: [string, string] = [b, c];
    for (let i = 0; i < 80; i++) {
      await movePlanned(d, [pair[1]], { grabbed: pair[1], to: place(), before: pair[0] }, opts);
      pair.reverse();
    }
    await movePlanned(d, [a], { grabbed: a, to: place(), before: c }, opts);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: B, A, C`, `31 ${DINNER}: X`]);
  });

  it('moves several: from one meal into the new one, from different ones each in its own', async () => {
    const d = open();
    const [a, b, c, x] = await four(d);
    await movePlanned(d, [a, b], { grabbed: b, to: place(TOMORROW, 0) }, opts);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: C`, `31 ${BREAKFAST}: A, B`, `31 ${DINNER}: X`]);
    await movePlanned(d, [c, x], { grabbed: c, to: place(TOMORROW, 1) }, opts);
    expect(await shown(d)).toEqual([`31 ${BREAKFAST}: A, B`, `31 ${LUNCH}: C`, `01 ${DINNER}: X`]);
  });

  it('copies instead, leaving what is there', async () => {
    const d = open();
    const [a] = await four(d);
    const copied = await movePlanned(d, [a], { grabbed: a, to: place(NEXT, 1), copy: true }, opts);
    expect(copied!.ids).not.toContain(a);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: A, B, C`, `31 ${DINNER}: X`, `01 ${LUNCH}: A`]);
  });

  it('refuses the past as a whole', async () => {
    const d = open();
    const [a, , , x] = await four(d);
    expect(await movePlanned(d, [a, x], { grabbed: x, to: place(TODAY, 2) }, opts)).toBeNull();
    expect(await shown(d)).toEqual([`30 ${LUNCH}: A, B, C`, `31 ${DINNER}: X`]);
  });
});

describe('copying days', () => {
  it('plans what was eaten and what is still open, each in its meal', async () => {
    const d = open();
    const m = await meal(d);
    const target = await prepareMealTarget(d, { date: TODAY, meal: 0, dm: 'new' }, Date.now());
    await logItems(d, m.items, target, { mealId: m.id, factor: 2 });
    await logItems(d, [item({ quantity: 3, grams: 180, nutrients: { ENERCC: 270 } })], {
      ...(await prepareMealTarget(d, { date: TODAY, meal: 0, dm: 'new', name: 'Snack spät' }, Date.now())),
    });
    await addPlanned(d, [note('Gast')], opts);
    const { change } = await copyPlanDays(d, { from: TODAY, days: 1, to: NEXT }, opts);
    const plan = await readPlan(d, NEXT, NEXT);
    expect(
      plan.map((p) => [p.mealName, p.kind, p.name, p.entry.portions, p.nutrients.ENERCC ?? null]),
    ).toEqual([
      [BREAKFAST, 'meal', 'Rührei', 2, 540],
      [LUNCH, 'note', 'Gast', 1, null],
      ['Snack spät', 'items', 'Hühnerei roh', 1, 270],
    ]);
    expect(await undoChange(d, change)).toBe(true);
    expect(await readPlan(d, NEXT, NEXT)).toEqual([]);
  });

  it('copies a week day by day and leaves out what would lie before today', async () => {
    const d = open();
    await addPlanned(d, [note('A'), note('B', place(TOMORROW))], opts);
    const { ids, skipped } = await copyPlanDays(d, { from: TODAY, days: 7, to: YESTERDAY }, opts);
    expect([ids.length, skipped]).toEqual([1, 1]);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: A, B`, `31 ${LUNCH}: B`]);
  });

  it('keeps the distance of the chosen ones, or puts all into one meal', async () => {
    const d = open();
    const { ids } = await addPlanned(d, [note('A'), note('B', place(NEXT, 2))], opts);
    const copy = (await copyOfChosen(d, { planned: ids, eaten: [] }))!;
    expect(copy.from).toBe(TODAY);
    await addPlanned(d, placeCopied(copy.dishes, TOMORROW), opts);
    expect(await shown(d, TOMORROW)).toEqual([`31 ${LUNCH}: A`, `01 ${DINNER}: B`, `02 ${DINNER}: B`]);
    expect(placeCopied(copy.dishes, TODAY, { slot: 0, mealName: null }).map((p) => p.slot)).toEqual([0, 0]);
    expect(await copyOfChosen(d, { planned: ['gone'], eaten: [] })).toBeNull();
  });

  it('empties days, but not what was eaten', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m), note('Gast'), note('B', place(TOMORROW))], opts);
    await logPlanned(d, [ids[0]!]);
    await clearPlan(d, YESTERDAY, TODAY, opts);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: ✓ Rührei`, `31 ${LUNCH}: B`]);
  });
});

describe('the clipboard', () => {
  it('goes both ways: a dish into the diary, and what was copied there into the plan', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m, { portions: 2 }), note('Gast')], opts);
    expect(await copyPlannedToClipboard(d, [ids[1]!])).toBeNull();
    const clip = (await copyPlannedToClipboard(d, ids))!;
    expect(clip).toMatchObject({ kind: 'group', name: 'Rührei', mealId: m.id });
    expect(await readClipboard(d)).toEqual(clip);
    await pasteClipboard(
      d,
      clip,
      await prepareMealTarget(d, { date: TODAY, meal: 1, dm: 'new' }, Date.now()),
    );
    expect((await living(d)).map((e) => e.nutrients.ENERCC)).toEqual([180, 360]);
    expect(await dishesOfClipboard(d, clip)).toEqual([
      { name: 'Rührei', mealId: m.id, items: null, portions: 2 },
    ]);
  });

  it('takes a whole meal row by row', async () => {
    const d = open();
    const m = await meal(d);
    const free = dish(m, { mealId: null, name: 'Frei', items: [item()] });
    const { ids } = await addPlanned(d, [dish(m), free], opts);
    const clip = (await copyPlannedToClipboard(d, ids, 'Mittwoch')) as Clipboard;
    expect(clip).toMatchObject({ kind: 'meal', name: 'Mittwoch' });
    expect((await dishesOfClipboard(d, clip)).map((x) => [x.name, x.mealId, x.portions])).toEqual([
      ['Rührei', m.id, 1],
      ['Hühnerei roh', null, 1],
    ]);
  });
});

describe('into the diary', () => {
  it('logs a dish with its portions into its meal, with one undo', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m, { portions: 1.5 })], opts);
    const now = eatenAtOf(TODAY, 13, 5);
    const { change, logged, entryIds } = await logPlanned(d, ids, now);
    expect(logged).toHaveLength(1);
    expect(entryIds).toEqual([planLogId(ids[0]!, 0), planLogId(ids[0]!, 1)]);
    const [lunch] = await readDay(d, TODAY);
    expect(lunch).toMatchObject({ name: LUNCH, eatenAt: now });
    const rows = await living(d);
    expect(rows.map((e) => [e.name, e.quantity, e.nutrients.ENERCC, e.mealId])).toEqual([
      ['Hühnerei roh', 1.5, 135, m.id],
      ['Hafer Flocken', 75, 270, m.id],
    ]);
    expect(new Set(rows.map((e) => e.groupId)).size).toBe(1);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: ✓ Rührei`]);
    expect(await undoChange(d, change)).toBe(true);
    expect(await living(d)).toEqual([]);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: Rührei`]);
  });

  it('logs once, however often it is tapped', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m)], opts);
    const all = await Promise.all([logPlanned(d, ids), logPlanDay(d, TODAY), logPlanned(d, ids)]);
    expect(all.map((r) => r.logged.length).sort()).toEqual([0, 0, 1]);
    expect(await living(d)).toHaveLength(2);
    expect(await readDay(d, TODAY)).toHaveLength(1);
  });

  it('is planned again when its entries are deleted, and can be logged again', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m)], opts);
    const { entryIds } = await logPlanned(d, ids);
    await deleteRecord(d, 'foodEntries', entryIds[0]!);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: ✓ Rührei`]);
    await deleteRecord(d, 'foodEntries', entryIds[1]!);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: Rührei`]);
    expect((await logPlanned(d, ids)).logged).toHaveLength(1);
    expect(await living(d)).toHaveLength(2);
  });

  it('moved while its entries are deleted, it counts as eaten again when they come back', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m)], opts);
    const { entryIds } = await logPlanned(d, ids);
    for (const id of entryIds) await deleteRecord(d, 'foodEntries', id);
    await movePlanned(d, ids, { grabbed: ids[0]!, to: place(NEXT) }, opts);
    expect(await shown(d)).toEqual([`01 ${LUNCH}: Rührei`]);
    for (const id of entryIds) await restoreRecord(d, 'foodEntries', id);
    expect(await shown(d)).toEqual([`01 ${LUNCH}: ✓ Rührei`]);
    expect((await logPlanned(d, ids)).logged).toEqual([]);
    expect((await living(d)).map((e) => e.date)).toEqual([TODAY, TODAY]);
  });

  it('does not move or change what is in the diary', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m)], opts);
    await logPlanned(d, ids);
    const moved = await movePlanned(d, ids, { grabbed: ids[0]!, to: place(NEXT) }, opts);
    expect(moved!.change).toEqual([]);
    expect(await changePlannedPortions(d, ids[0]!, { by: 1 })).toEqual([]);
    await movePlanned(d, ids, { grabbed: ids[0]!, to: place(NEXT), copy: true }, opts);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: ✓ Rührei`, `01 ${LUNCH}: Rührei`]);
  });

  it('uses the meal the day has by that name and begins an own one', async () => {
    const d = open();
    const m = await meal(d);
    await logItems(
      d,
      [item()],
      await prepareMealTarget(d, { date: TODAY, meal: 1, dm: 'new', name: LUNCH }, Date.now()),
    );
    const own = dish(m, { ...place(TODAY, 3, 'Pre-Workout'), mealId: null, name: 'Ei', items: [item()] });
    await addPlanned(d, [dish(m), own, own, note('Gast')], opts);
    const { change, logged } = await logPlanDay(d, TODAY);
    expect(logged).toHaveLength(3);
    const day = await readDay(d, TODAY);
    expect(day.map((x) => [x.name, x.entries.length]).sort()).toEqual([
      [LUNCH, 3],
      ['Pre-Workout', 2],
    ]);
    // One food is an entry of its own, not a group.
    expect(day.find((x) => x.name === 'Pre-Workout')!.entries.map((e) => e.groupId)).toEqual([null, null]);
    expect(await shown(d)).toEqual([`30 ${LUNCH}: ✓ Rührei, Gast`, '30 Pre-Workout: ✓ Ei, ✓ Ei']);
    expect(await undoChange(d, change)).toBe(true);
    expect((await readDay(d, TODAY)).map((x) => x.entries.length)).toEqual([1]);
  });

  it('gives the meals of a whole day their usual times', async () => {
    const d = open();
    const m = await meal(d);
    await addPlanned(d, [dish(m, place(TODAY, 2)), dish(m, place(TODAY, 0))], opts);
    await logPlanDay(d, TODAY);
    const day = await readDay(d, TODAY);
    expect(day.map((x) => x.name)).toEqual([BREAKFAST, DINNER]);
    expect(day[1]!.eatenAt - day[0]!.eatenAt).toBeGreaterThan(3 * 3_600_000);
  });

  it('refuses to take back what was changed in the diary since', async () => {
    const d = open();
    const m = await meal(d);
    const { ids } = await addPlanned(d, [dish(m)], opts);
    const { change, entryIds } = await logPlanned(d, ids);
    await patchRecord(d, 'foodEntries', entryIds[0]!, { quantity: 9 });
    expect(await undoChange(d, change)).toBe(false);
    expect(await living(d)).toHaveLength(2);
  });
});

describe('onto a shopping list', () => {
  const week = async (d: UserDb) => {
    const m = await meal(d);
    await addPlanned(
      d,
      [dish(m, { portions: 2 }), dish(m, place(TOMORROW)), note('Gast'), dish(m, place(NEXT))],
      opts,
    );
    return { m, list: await startNewShoppingList(d) };
  };
  const rows = (d: UserDb, list: string, days = [TODAY, TOMORROW]) => readPlanShopping(d, list, days, opts);
  const listed = async (d: UserDb, list: string) => {
    const { view } = (await readShoppingList(d, list))!;
    return [
      ...view.ungrouped.map((e) => e.item.text),
      ...view.groups.flatMap((g) => g.entries.map((e) => `${g.group.name}: ${e.item.text}`)),
    ];
  };

  it('adds up the open dishes of the days', async () => {
    const d = open();
    const { list } = await week(d);
    expect((await rows(d, list)).map((r) => [r.group, r.text, r.origin, r.listed])).toEqual([
      ['Kühlregal', '3 Eier', 'Rührei', null],
      ['Vorrat', '150 g Haferflocken', 'Rührei', null],
    ]);
    await logPlanDay(d, TODAY);
    expect((await rows(d, list)).map((r) => r.text)).toEqual(['1 Ei', '50 g Haferflocken']);
    expect(await rows(d, list, [])).toEqual([]);
  });

  it('puts them into their groups with where they come from, and takes it back in one', async () => {
    const d = open();
    const { list } = await week(d);
    const added = await addPlannedShopping(d, list, await rows(d, list));
    expect(await listed(d, list)).toEqual(['Kühlregal: 3 Eier', 'Vorrat: 150 g Haferflocken']);
    expect((await d.shoppingItems.get(added.ids[0]!))!.origin).toBe('Rührei');
    expect((await rows(d, list)).map((r) => r.listed?.text)).toEqual(['3 Eier', '150 g Haferflocken']);
    await runUndo(d, added.undo);
    expect(await listed(d, list)).toEqual([]);
    expect((await d.shoppingGroups.toArray()).every((g) => g.deleted)).toBe(true);

    const again = await addPlannedShopping(d, list, await rows(d, list));
    expect(await undoChange(d, again.change)).toBe(true);
    expect(await listed(d, list)).toEqual([]);
  });

  it('knows what is there whatever its amount, and the group the food had last', async () => {
    const d = open();
    const { list } = await week(d);
    await addShoppingEntries(d, list, '10 Eier');
    const group = await createShoppingGroup(d, list, 'Frühstück', []);
    const { ids } = await addShoppingEntries(d, list, 'Haferflocken', group.id);
    await setShoppingDone(d, ids, true);
    const [eggs, flakes] = [...(await rows(d, list))].sort((a, b) => a.name.localeCompare(b.name));
    expect(eggs!.listed?.text).toBe('10 Eier');
    // Bought already: not on the list any more.
    expect(flakes).toMatchObject({ group: 'Frühstück', listed: null });
    await addPlannedShopping(d, list, [flakes!]);
    expect(await listed(d, list)).toContain('Frühstück: 150 g Haferflocken');
  });

  it('opens a ticked entry of the same text; typed again it is no longer from the plan', async () => {
    const d = open();
    const { list } = await week(d);
    const first = await addPlannedShopping(d, list, await rows(d, list));
    await setShoppingDone(d, first.ids, true);
    const again = await addPlannedShopping(d, list, await rows(d, list));
    expect(again.ids).toEqual(first.ids);
    await setShoppingDone(d, first.ids, true);
    const typed = await addShoppingEntries(d, list, '3 Eier');
    expect(typed.ids).toEqual([first.ids[0]]);
    const origin = async () => (await d.shoppingItems.get(first.ids[0]!))!.origin;
    expect(await origin()).toBeNull();
    await runUndo(d, typed.undo);
    expect(await origin()).toBe('Rührei');
  });
});

describe('what is chosen on the page', () => {
  /** Yesterday A was planned; today B, C and an egg eaten for lunch; tomorrow D in the evening. */
  async function chosen() {
    const d = open();
    const { ids: past } = await addPlanned(d, [note('A', place(YESTERDAY))], { today: YESTERDAY });
    const { ids } = await addPlanned(d, [note('B'), note('C'), note('D', place(TOMORROW, 2))], opts);
    const target = await prepareMealTarget(d, { date: TODAY, meal: 1 });
    const eaten = await logItems(d, [item()], target, {});
    return { d, past, ids, eaten };
  }

  it('is deleted together, a past day stays, and one undo brings all back', async () => {
    const { d, past, ids, eaten } = await chosen();
    const before = await shown(d);
    const change = await deleteChosen(d, { planned: [...past, ids[0]!], eaten }, opts);
    expect(await shown(d)).toEqual([`29 ${LUNCH}: A`, `30 ${LUNCH}: C`, `31 ${DINNER}: D`]);
    expect((await d.foodEntries.get(eaten[0]!))!.deleted).toBe(true);
    // A key held down or a second click: nothing left to do.
    expect(await deleteChosen(d, { planned: [...past, ids[0]!], eaten }, opts)).toEqual([]);
    expect(await undoChange(d, change)).toBe(true);
    expect(await shown(d)).toEqual(before);
    expect((await d.foodEntries.get(eaten[0]!))!.deleted).toBe(false);
  });

  it('is copied to where the grabbed one is dropped: from one meal all, else each keeps its own', async () => {
    const { d, ids, eaten } = await chosen();
    const both = { planned: ids.slice(0, 2), eaten: [] };
    const to = place(NEXT, 0);
    const first = await copyChosenTo(d, both, { grabbed: { planned: [ids[1]!], eaten: [] }, to }, opts);
    expect(await shown(d, NEXT, NEXT)).toEqual(['01 Frühstück: C, B']);
    await undoChange(d, first.change);
    await copyChosenTo(
      d,
      { planned: [ids[2]!], eaten },
      { grabbed: { planned: [], eaten }, to: place(TOMORROW, 0) },
      opts,
    );
    expect(await shown(d, TOMORROW)).toEqual([
      '31 Frühstück: Hühnerei roh',
      `31 ${DINNER}: D`,
      `01 ${DINNER}: D`,
    ]);
  });
});

describe('a copy made in the plan', () => {
  const standard = DEFAULT_SETTINGS.mealNames;
  const usual = () => ({ slot: 3, mealName: null });

  it('keeps portions, meals and notes for the plan and is food for the diary', async () => {
    const d = open();
    const m = await meal(d);
    await addPlanned(d, [dish(m, { portions: 2 }), note('Gäste', place(TOMORROW, 2))], opts);
    const plan = { dishes: await copyOfDays(d, { from: TODAY, days: 2 }, opts), week: false };
    await copyPlanToClipboard(d, 'Zwei Tage', plan);
    const clip = planClipboard(await readClipboard(d))!;
    expect(foodClipboard(clip)!.items.map((i) => i.grams)).toEqual([120, 100]);
    const copy = await planCopyOf(d, clip, usual);
    await addPlanned(d, placeCopy(copy, NEXT, place(NEXT, 0), standard), opts);
    expect(await shown(d, NEXT)).toEqual([`01 ${LUNCH}: Rührei`, `02 ${DINNER}: Gäste`]);
    expect((await readPlan(d, NEXT, NEXT))[0]!.entry).toMatchObject({ mealId: m.id, portions: 2 });
  });

  it('of notes alone is nothing the diary could paste', async () => {
    const d = open();
    await addPlanned(d, [note('Gäste')], opts);
    await copyPlanToClipboard(d, 'Gäste', {
      dishes: await copyOfDays(d, { from: TODAY, days: 1 }, opts),
      week: false,
    });
    const clip = await readClipboard(d);
    expect(foodClipboard(clip)).toBeNull();
    expect((await planCopyOf(d, planClipboard(clip)!, usual)).dishes).toMatchObject([{ name: 'Gäste' }]);
    expect(await copyPlanToClipboard(d, 'Leer', { dishes: [], week: false })).toBeNull();
  });

  it('of a week begins on the Monday, one of a meal goes where it is pasted', async () => {
    const at = (offset: number, slot: number) => ({
      ...{ name: 'A', mealId: null, items: null, portions: 1, mealName: null },
      ...{ offset, slot },
    });
    const to = { slot: 0, mealName: null };
    const placed = (dishes: ReturnType<typeof at>[], week: boolean) =>
      // 2027-01-07 is a Thursday.
      placeCopy({ dishes, week }, '2027-01-07', to, standard).map((p) => `${p.date.slice(8)} ${p.slot}`);
    expect(placed([at(0, 1), at(3, 1)], true)).toEqual(['04 1', '07 1']);
    expect(placed([at(0, 1), at(2, 1)], false)).toEqual(['07 0', '09 0']);
    expect(placed([at(0, 1), at(0, 2)], false)).toEqual(['07 1', '07 2']);
  });

  it('something copied elsewhere takes its usual meal', async () => {
    const d = open();
    const target = await prepareMealTarget(d, { date: TODAY, meal: 0 });
    const ids = await logItems(d, [item()], target, {});
    const entry = (await d.foodEntries.get(ids[0]!))!;
    const clip = await copyToClipboard(d, 'entry', entry.name, [entry]);
    expect((await planCopyOf(d, clip, usual)).dishes).toMatchObject([
      { name: 'Hühnerei roh', slot: 3, offset: 0, portions: 1 },
    ]);
  });
});

it('is in the backup', async () => {
  const d = open();
  await addPlanned(d, [note('A')], opts);
  const other = open();
  await restoreBackup(other, parseBackup(JSON.stringify(await createBackup(d, 'test'))));
  expect(await shown(other)).toEqual([`30 ${LUNCH}: A`]);
});
