import { uuidv7, type FoodEntry, type Meal, type MealItem } from '@ft/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import { prepareMealTarget, type LogTarget } from '@/db/diaryMeals';
import { addedPhotoId } from '@/db/draftPhotos';
import { pruneVisitDrafts, visitSlot } from '@/db/editorDraft';
import { logItems } from '@/db/entries';
import { draftFromMeal, readMealDraft, writeMealDraft } from '@/db/mealDraft';
import {
  addItemsToMealLog,
  isMealLogChanged,
  logMealDraft,
  mealLogDrafts,
  mealLogStart,
  portioned,
  savedItems,
  unportioned,
  type MealLogDraft,
} from '@/db/mealLogDraft';
import { saveRecord } from '@/db/write';
import { formatInto, parseInto } from '@/lib/into';

/** "Meal eintragen" at record level: what is changed goes into the entry, the saved meal is never written. */

const DAY = '2026-12-20';
let db: UserDb;
let meal: Meal;

const item = (name: string, grams: number, kcal: number): MealItem => ({
  foodId: `bls:${name.slice(0, 2)}`,
  source: 'bls',
  name,
  brand: null,
  grams,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: grams,
  per100: { ENERCC: kcal },
  nutrients: { ENERCC: (kcal * grams) / 100 },
});

const target = (): Promise<LogTarget> => prepareMealTarget(db, { date: DAY, meal: 0, dm: 'new' });
const draft = (patch: Partial<MealLogDraft> = {}): MealLogDraft => ({
  ...mealLogStart(uuidv7())(meal),
  ...patch,
});
const rows = async (ids: string[] | null) => (await db.foodEntries.bulkGet(ids!)) as FoodEntry[];
/** What an entry says, without what differs between any two loggings. */
const plain = (list: FoodEntry[]) =>
  list.map(
    ({ id: _i, groupId: _g, diaryMealId: _d, meal: _m, updatedAt: _u, loggedAt: _l, ...rest }) => rest,
  );

beforeEach(async () => {
  db = new UserDb(`meal-log-draft-${uuidv7()}`);
  const id = uuidv7();
  await db.photos.put({
    id: 'saved',
    bytes: new ArrayBuffer(3),
    type: 'image/jpeg',
    uploaded: 1,
    createdAt: 1,
  });
  await saveRecord(db, 'meals', {
    id,
    name: 'Bowl',
    photoId: 'saved',
    cookedGrams: 500,
    items: [item('Reis', 200, 350), item('Soße', 45, 100)],
  });
  meal = (await db.meals.get(id))!;
});

describe('logged unchanged', () => {
  it.each([1, 0.5, 0.333])('at the portion %d it is what logging the meal always gave', async (factor) => {
    const d = draft({ factor });
    expect(isMealLogChanged(d, meal)).toBe(false);
    const now = await rows(await logMealDraft(db, d, await target()));
    const before = await rows(await logItems(db, meal.items, await target(), { mealId: meal.id, factor }));
    expect(plain(now)).toEqual(plain(before));
    expect(new Set(now.map((e) => e.groupId)).size).toBe(1);
    expect(now[0]).toMatchObject({ mealId: meal.id, groupName: null, photoId: 'saved' });
  });
});

describe('logged unchanged, an amount finer than a portion rounds', () => {
  it('is logged as the meal has it', async () => {
    const third = { ...item('Brot', 100, 250), portionLabel: 'Laib', portionGrams: 300, quantity: 1 / 3 };
    await db.meals.update(meal.id, { items: [third] });
    meal = (await db.meals.get(meal.id))!;
    const [entry] = await rows(await logMealDraft(db, draft(), await target()));
    expect(entry).toMatchObject({ quantity: 1 / 3, grams: 100, nutrients: third.nutrients });
  });
});

describe('logged with a change', () => {
  const changes: [string, () => Partial<MealLogDraft>, (list: FoodEntry[]) => void][] = [
    [
      'an ingredient less',
      () => ({ items: savedItems(meal.items).slice(0, 1) }),
      (list) => expect(list.map((e) => e.name)).toEqual(['Reis']),
    ],
    [
      'an ingredient more',
      () => ({ items: [...savedItems(meal.items), item('Ei', 60, 150)] }),
      (list) => expect(list.map((e) => e.name)).toEqual(['Reis', 'Soße', 'Ei']),
    ],
    [
      'an amount',
      () => ({ items: savedItems(meal.items).map((i) => portioned(i, 2)) }),
      (list) => expect(list.map((e) => e.grams)).toEqual([400, 90]),
    ],
    ['the name', () => ({ name: 'Bowl scharf' }), (list) => expect(list[0]!.groupName).toBe('Bowl scharf')],
    [
      'the photo removed',
      () => ({ photo: 'remove' }),
      (list) => expect(list[0]).toMatchObject({ photoId: null, photoIds: [] }),
    ],
  ];
  it.each(changes)('%s: only the entry has it, the meal stays as it was', async (_name, patch, check) => {
    // A half finished change of the meal itself waits in the editor's own draft.
    await writeMealDraft(db, { ...draftFromMeal(meal), name: 'Bowl neu' });
    const editor = await readMealDraft(db, meal.id);
    expect(editor?.name).toBe('Bowl neu');
    const outbox = await db.outbox.toArray();
    const d = draft(patch());
    expect(isMealLogChanged(d, meal)).toBe(true);
    await mealLogDrafts.write(db, d);

    const list = await rows(await logMealDraft(db, d, await target()));
    check(list);
    expect(new Set(list.map((e) => e.mealId))).toEqual(new Set([meal.id]));

    expect(await db.meals.toArray()).toEqual([meal]);
    expect((await db.outbox.toArray()).filter((o) => o.table === 'meals')).toEqual(
      outbox.filter((o) => o.table === 'meals'),
    );
    expect(await readMealDraft(db, meal.id)).toEqual(editor);
    expect(await mealLogDrafts.read(db, visitSlot(meal.id, d.visit))).toBeNull();
  });

  it('a new photo is stored with the entries, waits for the upload and counts as added by hand', async () => {
    const d = draft({ photo: 'pending' });
    const slot = visitSlot(meal.id, d.visit);
    await mealLogDrafts.write(db, d);
    await mealLogDrafts.setPhoto(db, slot, { bytes: new ArrayBuffer(7), type: 'image/jpeg', at: 1 });
    const list = await rows(await logMealDraft(db, d, await target()));
    const id = list[0]!.photoId!;
    expect(id).not.toBe('saved');
    expect(list.map((e) => e.photoIds)).toEqual([[id], [id]]);
    expect(await db.photos.get(id)).toMatchObject({ uploaded: 0, type: 'image/jpeg' });
    expect(addedPhotoId([id], list[0]!.groupId!, meal)).toBe(id);
    expect((await db.meals.get(meal.id))!.photoId).toBe('saved');
    expect(await mealLogDrafts.readPhoto(db, slot)).toBeNull();
  });

  it('a failure leaves neither a photo nor an entry, and the draft stays', async () => {
    const d = draft({ photo: 'pending', items: [item('', Number.NaN, 1)] });
    const slot = visitSlot(meal.id, d.visit);
    await mealLogDrafts.write(db, d);
    await mealLogDrafts.setPhoto(db, slot, { bytes: new ArrayBuffer(7), type: 'image/jpeg', at: 1 });
    const place = await target();
    await expect(logMealDraft(db, d, place)).rejects.toThrow();
    expect(await db.photos.count()).toBe(1);
    expect(await db.foodEntries.count()).toBe(0);
    expect(await mealLogDrafts.readPhoto(db, slot)).not.toBeNull();
  });

  it('a meal deleted meanwhile logs nothing', async () => {
    const d = draft();
    await db.meals.update(meal.id, { deleted: true });
    expect(await logMealDraft(db, d, await target())).toBeNull();
    expect(await db.foodEntries.count()).toBe(0);
    expect(await addItemsToMealLog(db, meal.id, d.visit, [item('Ei', 60, 150)])).toBe(false);
  });
});

describe('the draft of a visit', () => {
  it('takes an ingredient at the amount eaten, whatever the portion', async () => {
    const d = draft({ factor: 0.3 });
    await mealLogDrafts.write(db, d);
    expect(await addItemsToMealLog(db, meal.id, d.visit, [item('Ei', 100, 150)])).toBe(true);
    const now = (await mealLogDrafts.read(db, visitSlot(meal.id, d.visit)))!;
    const list = await rows(await logMealDraft(db, now, await target()));
    expect(list.map((e) => e.grams)).toEqual([60, 13.5, 100]);
    expect(await readMealDraft(db, meal.id)).toBeNull();
  });

  it('turns a typed amount into the whole meal and back without a loss', () => {
    for (const factor of [0.3, 0.333, 0.7, 1, 1.5])
      for (const grams of [7, 33, 100, 125])
        expect(portioned(unportioned(item('Ei', grams, 150), factor), factor).quantity).toBe(grams);
  });

  it('belongs to its visit: another one starts from the meal', async () => {
    const d = draft({ name: 'Bowl scharf' });
    await mealLogDrafts.write(db, d);
    expect(await mealLogDrafts.read(db, visitSlot(meal.id, uuidv7()))).toBeNull();
    expect(draftFromMeal(meal).name).toBe('Bowl');
  });

  it('is removed a day after a visit nobody ended, a running one and the editor draft stay', async () => {
    const day = 24 * 60 * 60 * 1000;
    const old = draft({ visit: uuidv7(Date.now() - day - 1000) });
    const running = draft();
    for (const d of [old, running]) {
      await mealLogDrafts.write(db, d);
      await mealLogDrafts.setPhoto(db, visitSlot(meal.id, d.visit), {
        bytes: new ArrayBuffer(1),
        type: 'image/jpeg',
        at: 1,
      });
    }
    await writeMealDraft(db, { ...draftFromMeal(meal), name: 'Bowl neu' });
    await pruneVisitDrafts(db, mealLogDrafts);
    const slot = visitSlot(meal.id, old.visit);
    expect(await mealLogDrafts.read(db, slot)).toBeNull();
    expect(await mealLogDrafts.readPhoto(db, slot)).toBeNull();
    const kept = visitSlot(meal.id, running.visit);
    expect(await mealLogDrafts.read(db, kept)).not.toBeNull();
    expect(await mealLogDrafts.readPhoto(db, kept)).not.toBeNull();
    expect(await readMealDraft(db, meal.id)).not.toBeNull();
  });

  it('is a target of the search of its own', () => {
    const visit = uuidv7();
    const into = { kind: 'log', mealId: meal.id, visit } as const;
    expect(parseInto(formatInto(into))).toEqual(into);
    expect(parseInto(`log:${meal.id}`)).toBeNull();
  });
});
