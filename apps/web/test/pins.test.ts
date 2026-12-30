import {
  ESTIMATED_BRAND,
  pinId,
  uuidv7,
  type ExerciseEntry,
  type Food,
  type FoodEntry,
  type MealItem,
} from '@ft/shared';
import { describe, expect, it } from 'vitest';
import type { AiDraftRow } from '@/db/dexie';
import { UserDb } from '@/db/dexie';
import { logItems, logQuickEntry, logTrainings, saveTraining } from '@/db/entries';
import {
  ensurePinnedFoods,
  entryPin,
  foodPin,
  groupPin,
  ingredientPin,
  isPinSource,
  mealPin,
  pinCreating,
  pinFetches,
  quickFoodName,
  readPinIndex,
  reviewRowPin,
  setPinned,
  sportPin,
  trainingEntryPin,
  trainingGroupPin,
  trainingPartPin,
  trainingPin,
  type PinSource,
} from '@/db/pins';
import { trashCount } from '@/db/trash';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';

const db = () => new UserDb(`pins-${uuidv7()}`);
const DAY = '2026-12-20';

const kcal = (n: number) => ({ ENERCC: n });
const blsItem: MealItem = {
  foodId: 'bls:B1',
  source: 'bls',
  name: 'Haferflocken',
  brand: null,
  grams: 50,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 50,
  per100: kcal(370),
  nutrients: kcal(185),
};
const estimate: MealItem = {
  foodId: null,
  source: 'ai',
  name: 'Soße',
  brand: ESTIMATED_BRAND,
  grams: 80,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 80,
  per100: kcal(120),
  nutrients: kcal(96),
};
const offFood: Food = {
  id: 'off:4001',
  source: 'off',
  sourceId: '4001',
  name: 'Skyr',
  nameEn: null,
  brand: 'Arla',
  group: null,
  unit: 'g',
  nutrients: kcal(60),
  portions: [],
};

async function entriesOf(d: UserDb): Promise<FoodEntry[]> {
  return (await d.foodEntries.toArray()).sort((a, b) => a.loggedAt - b.loggedAt);
}

/** Every synced record without `updatedAt`, to compare the state before a pin and after its undo. */
async function snapshot(d: UserDb) {
  const strip = <T extends { id: string; updatedAt: number }>(rows: T[]) =>
    rows.map(({ updatedAt: _u, ...r }) => r).sort((a, b) => a.id.localeCompare(b.id));
  return {
    entries: strip(await d.foodEntries.toArray()),
    meals: strip(await d.meals.toArray()).filter((m) => !(m.deleted && m.purgedAt)),
    foods: strip(await d.customFoods.toArray()).filter((f) => !f.deleted),
    templates: strip(await d.exerciseTemplates.toArray()).filter((t) => !(t.deleted && t.purgedAt)),
    trainings: strip(await d.exerciseEntries.toArray()),
    pins: strip(await d.pins.toArray()).filter((p) => !p.deleted),
  };
}

describe('setPinned and the index', () => {
  it('pins a training through its field, the rest through pin records', async () => {
    const d = db();
    const t = await saveTraining(d, {
      name: 'Push',
      items: [{ typeKey: 'running', typeName: 'Laufen', minutes: 30, intensity: 'moderate', note: null }],
    });
    await setPinned(d, { kind: 'training', ref: t, name: 'Push' }, true);
    expect((await d.exerciseTemplates.get(t))!.pinned).toBe(true);
    expect(await d.pins.count()).toBe(0);
    await setPinned(d, foodPin({ id: 'bls:B1', name: 'Haferflocken' }), true);
    await setPinned(d, sportPin('running', 'Laufen')!, true);
    const index = await readPinIndex(d);
    expect(index.isPinned({ kind: 'training', ref: t })).toBe(true);
    expect(index.isPinned({ kind: 'food', ref: 'bls:B1' })).toBe(true);
    expect(index.isPinned({ kind: 'sport', ref: 'running' })).toBe(true);
    expect(index.isPinned({ kind: 'meal', ref: 'bls:B1' })).toBe(false);
    expect(await d.outbox.get(`pins:${pinId('food', 'bls:B1')}`)).toBeTruthy();

    await setPinned(d, { kind: 'training', ref: t, name: 'Push' }, false);
    expect((await d.exerciseTemplates.get(t))!.pinned).toBeNull();
  });

  it('unpins with a tombstone and pins the same id again', async () => {
    const d = db();
    const target = foodPin({ id: 'bls:B1', name: 'Haferflocken' });
    await setPinned(d, target, true);
    await setPinned(d, target, false);
    const gone = (await d.pins.get(pinId('food', 'bls:B1')))!;
    expect(gone.deleted).toBe(true);
    expect((await readPinIndex(d)).isPinned(target)).toBe(false);
    await setPinned(d, target, true);
    expect(await d.pins.count()).toBe(1);
    expect((await d.pins.get(pinId('food', 'bls:B1')))!.deleted).toBe(false);
  });

  it('puts a pinned catalog product into the cache, keeping its last use', async () => {
    const d = db();
    await setPinned(d, foodPin(offFood), true, offFood);
    expect(await d.foodCache.get('off:4001')).toMatchObject({ name: 'Skyr', lastUsedAt: 0 });
    await d.foodCache.update('off:4001', { lastUsedAt: 5 });
    await setPinned(d, foodPin(offFood), true, offFood);
    expect((await d.foodCache.get('off:4001'))!.lastUsedAt).toBe(5);
  });
});

describe('resolvers', () => {
  const entry = (over: Partial<FoodEntry>): FoodEntry => ({
    ...blsItem,
    id: 'e1',
    updatedAt: 1,
    deleted: false,
    date: DAY,
    meal: 0,
    loggedAt: 1,
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
    ...over,
  });
  const training = (over: Partial<ExerciseEntry>): ExerciseEntry => ({
    id: 'x1',
    updatedAt: 1,
    deleted: false,
    date: DAY,
    typeKey: 'running',
    name: 'Laufen',
    minutes: 30,
    intensity: 'moderate',
    met: 8,
    weightKg: 80,
    kcal: 280,
    loggedAt: 1,
    note: null,
    templateId: null,
    groupId: null,
    groupName: null,
    photoIds: null,
    steps: null,
    distanceM: null,
    purgedAt: null,
    ...over,
  });

  it('search, list and ingredient rows', () => {
    expect(foodPin({ id: 'off:1', name: 'Skyr' })).toEqual({ kind: 'food', ref: 'off:1', name: 'Skyr' });
    expect(mealPin({ id: 'm1', name: 'Bowl' })).toEqual({ kind: 'meal', ref: 'm1', name: 'Bowl' });
    expect(trainingPin({ id: 't1', name: 'Push' })).toEqual({ kind: 'training', ref: 't1', name: 'Push' });
    expect(sportPin('running', 'Laufen')).toEqual({ kind: 'sport', ref: 'running', name: 'Laufen' });
    expect(sportPin('steps', 'Schritte')).toBeNull();
    expect(ingredientPin(blsItem)).toEqual({ kind: 'food', ref: 'bls:B1', name: 'Haferflocken' });
    expect(ingredientPin(estimate)).toMatchObject({ create: 'food', from: 'estimate', entryId: null });
    expect(ingredientPin(estimate, 'e9')).toMatchObject({ entryId: 'e9' });
  });

  it('diary food rows', () => {
    expect(entryPin(entry({}))).toEqual({ kind: 'food', ref: 'bls:B1', name: 'Haferflocken' });
    const quick = entryPin(entry({ source: 'quick', foodId: null, per100: null, note: 'Kaffee to go' }));
    expect(quick).toEqual({ create: 'food', from: 'quick', name: 'Kaffee to go', entryId: 'e1' });
    expect(isPinSource(quick!)).toBe(true);
    expect(entryPin(entry({ ...estimate }))).toMatchObject({
      create: 'food',
      from: 'estimate',
      entryId: 'e1',
    });

    const group = [entry({ groupId: 'g1', mealId: 'm1' })];
    expect(groupPin(group, { id: 'm1', name: 'Bowl', deleted: false }, 'Bowl')).toEqual(
      mealPin({ id: 'm1', name: 'Bowl' }),
    );
    expect(groupPin(group, { id: 'm1', name: 'Bowl', deleted: true }, 'Bowl')).toMatchObject({
      create: 'meal',
      groupId: 'g1',
      date: DAY,
    });
    expect(groupPin([entry({ groupId: 'g1', groupName: 'Rührei' })], undefined, 'Rührei')).toMatchObject({
      create: 'meal',
      name: 'Rührei',
    });
    expect(groupPin([entry({})], undefined, 'x')).toBeNull();
  });

  it('diary training rows', () => {
    expect(trainingEntryPin(training({}), undefined, 'Laufen')).toEqual(sportPin('running', 'Laufen'));
    expect(trainingEntryPin(training({ typeKey: 'steps' }), undefined, 'Schritte')).toBeNull();
    const fromTemplate = training({ templateId: 't1' });
    expect(trainingEntryPin(fromTemplate, { id: 't1', name: 'Push', deleted: false }, 'Push')).toEqual(
      trainingPin({ id: 't1', name: 'Push' }),
    );
    expect(trainingEntryPin(fromTemplate, { id: 't1', name: 'Push', deleted: true }, 'Push')).toEqual({
      create: 'training',
      from: 'entries',
      name: 'Push',
      entryIds: ['x1'],
      templateId: 't1',
    });
    const pack = [
      training({ templateId: 't1', groupId: 'p' }),
      training({ id: 'x2', templateId: 't1', groupId: 'p' }),
    ];
    expect(trainingGroupPin(pack, { id: 't1', name: 'Push', deleted: false }, 'Push')).toEqual(
      trainingPin({ id: 't1', name: 'Push' }),
    );
    expect(trainingGroupPin(pack, undefined, 'Push')).toMatchObject({
      entryIds: ['x1', 'x2'],
      templateId: 't1',
    });
    expect(trainingPartPin(pack[1]!)).toEqual(sportPin('running', 'Laufen'));
  });

  it('AI review rows', () => {
    const est: Food = { ...offFood, id: 'est:a1:0', source: 'custom', name: 'Soße', estimated: true };
    const row: AiDraftRow = {
      key: 'ai-0',
      name: 'Soße',
      grams: 80,
      confidence: 'low',
      candidates: [offFood, est],
      foodId: est.id,
    };
    expect(reviewRowPin(7, row)).toMatchObject({
      create: 'food',
      from: 'review',
      localId: 7,
      rowKey: 'ai-0',
    });
    expect(reviewRowPin(7, { ...row, foodId: offFood.id })).toEqual(foodPin(offFood));
    expect(reviewRowPin(7, { ...row, foodId: null })).toBeNull();
  });
});

describe('pinCreating', () => {
  async function pinAndUndo(d: UserDb, source: PinSource) {
    const before = await snapshot(d);
    const created = await pinCreating(d, source);
    await created.undo();
    expect(await snapshot(d)).toEqual(before);
    return created;
  }

  it('saves a photo group as a meal with its photo and attaches every entry', async () => {
    const d = db();
    await logItems(
      d,
      [blsItem, estimate],
      { date: DAY, meal: 1 },
      { groupName: 'Rührei mit Speck', photoIds: ['ph1', 'ph2'] },
    );
    const [first] = await entriesOf(d);
    const source = groupPin(await entriesOf(d), undefined, 'Rührei mit Speck') as PinSource;
    await pinAndUndo(d, source);
    expect((await d.meals.toArray()).filter((m) => !m.deleted)).toHaveLength(0);
    // The undone meal is purged: never shown in the trash.
    expect((await d.meals.toArray())[0]).toMatchObject({ deleted: true, purgedAt: expect.any(Number) });

    const res = await pinCreating(d, source);
    expect(res.outcome).toBe('created');
    const meal = (await d.meals.get(res.target.ref))!;
    expect(meal).toMatchObject({ name: 'Rührei mit Speck', photoId: 'ph1', deleted: false });
    expect(meal.items).toHaveLength(2);
    for (const e of await entriesOf(d))
      expect(e).toMatchObject({ mealId: meal.id, groupName: null, groupId: first!.groupId });
    expect((await readPinIndex(d)).isPinned(res.target)).toBe(true);
    expect(res.target).toEqual({ kind: 'meal', ref: meal.id, name: 'Rührei mit Speck' });

    // Unpinning keeps the meal.
    await setPinned(d, res.target, false);
    expect((await d.meals.get(meal.id))!.deleted).toBe(false);
  });

  it('restores a deleted saved meal of a group; undo puts it back into the trash', async () => {
    const d = db();
    await saveRecord(d, 'meals', {
      id: 'm1',
      name: 'Bowl',
      items: [blsItem],
      photoId: null,
      cookedGrams: null,
    });
    await logItems(d, [blsItem], { date: DAY, meal: 0 }, { mealId: 'm1' });
    await deleteRecord(d, 'meals', 'm1');
    const source = groupPin(await entriesOf(d), await d.meals.get('m1'), 'Bowl') as PinSource;
    const res = await pinAndUndo(d, source);
    expect(res.outcome).toBe('restored');
    expect(await d.meals.get('m1')).toMatchObject({ deleted: true, purgedAt: null });
    const again = await pinCreating(d, source);
    expect(again.target).toEqual(mealPin({ id: 'm1', name: 'Bowl' }));
    expect((await d.meals.get('m1'))!.deleted).toBe(false);
  });

  it('makes a new meal when the deleted one was purged', async () => {
    const d = db();
    await saveRecord(d, 'meals', {
      id: 'm1',
      name: 'Bowl',
      items: [blsItem],
      photoId: null,
      cookedGrams: null,
    });
    await logItems(d, [blsItem], { date: DAY, meal: 0 }, { mealId: 'm1' });
    await deleteRecord(d, 'meals', 'm1');
    await patchRecord(d, 'meals', 'm1', { purgedAt: 1 });
    const source = groupPin(await entriesOf(d), await d.meals.get('m1'), 'Bowl') as PinSource;
    await pinAndUndo(d, source);
    const res = await pinCreating(d, source);
    expect(res.outcome).toBe('created');
    expect(res.target.ref).not.toBe('m1');
    expect(res.target.name).toBe('Bowl');
    expect((await entriesOf(d))[0]!.mealId).toBe(res.target.ref);
  });

  it('a renamed package pinned without a live training: the new training takes the name, the rows follow it', async () => {
    const d = db();
    const ids = await logTrainings(
      d,
      DAY,
      ['running', 'cycling'].map((typeKey) => ({
        typeKey,
        name: typeKey,
        minutes: 20,
        intensity: 'moderate' as const,
        met: 6,
        weightKg: 80,
        kcal: 160,
        note: null,
        group: 'p',
        groupName: 'Morgenrunde',
      })),
    );
    const entries = (await d.exerciseEntries.bulkGet(ids)).map((e) => e!);
    expect(entries.every((e) => e.groupName === 'Morgenrunde')).toBe(true);
    const source = trainingGroupPin(entries, undefined, 'Morgenrunde') as PinSource;
    const res = await pinCreating(d, source);
    expect(res.outcome).toBe('created');
    expect(res.target.name).toBe('Morgenrunde');
    const after = (await d.exerciseEntries.bulkGet(ids)).map((e) => e!);
    // The name is the training's now: no own name, so a later rename of the training shows on the row.
    expect(after.map((e) => [e.templateId, e.groupName])).toEqual([
      [res.target.ref, null],
      [res.target.ref, null],
    ]);
  });

  it('an undone pin takes the content only of a food nothing else has touched since', async () => {
    const d = db();
    const quick = async () => {
      const text = 'Kaffee to go';
      const id = await logQuickEntry(d, DAY, {
        meal: 0,
        text,
        kcal: 120,
        proteinG: 4,
        carbsG: null,
        fatG: null,
      });
      return entryPin((await d.foodEntries.get(id))!) as PinSource;
    };
    // Changed since: it goes into the trash with what it holds.
    const changed = await pinCreating(d, await quick());
    await patchRecord(d, 'customFoods', changed.target.ref, { brand: 'Büdchen' });
    await changed.undo();
    expect(await d.customFoods.get(changed.target.ref)).toMatchObject({ deleted: true, brand: 'Büdchen' });
    expect(await trashCount(d)).toBe(1);
    // An equal entry pinned meanwhile reuses it: that entry's food keeps its content, too.
    const first = await pinCreating(d, await quick());
    const second = await pinCreating(d, await quick());
    expect(second).toMatchObject({ outcome: 'reused', target: { ref: first.target.ref } });
    await first.undo();
    expect(await d.customFoods.get(first.target.ref)).toMatchObject({ deleted: true, name: 'Kaffee to go' });
    expect(await trashCount(d)).toBe(2);
    // The undo of a pin that only reused a food never deletes it.
    const own = await pinCreating(d, await quick());
    const reused = await pinCreating(d, await quick());
    await reused.undo();
    expect((await d.customFoods.get(own.target.ref))!.deleted).toBe(false);
  });

  it('makes an own food of a quick entry and turns the entry into a food entry', async () => {
    const d = db();
    const id = await logQuickEntry(d, DAY, {
      meal: 0,
      text: 'Kaffee to go',
      kcal: 120,
      proteinG: 4,
      carbsG: null,
      fatG: null,
    });
    const source = entryPin((await d.foodEntries.get(id))!) as PinSource;
    await pinAndUndo(d, source);
    // The undone food never was the person's: not in the trash.
    expect(await trashCount(d)).toBe(0);
    const res = await pinCreating(d, source);
    expect(res.outcome).toBe('created');
    const food = (await d.customFoods.get(res.target.ref))!;
    expect(food).toMatchObject({
      name: 'Kaffee to go',
      unit: 'g',
      nutrients: { ENERCC: 120, PROT625: 4 },
      portions: [{ label: 'Portion', grams: 100 }],
    });
    expect(await d.foodEntries.get(id)).toMatchObject({
      foodId: food.id,
      source: 'custom',
      grams: 100,
      portionLabel: 'Portion',
      portionGrams: 100,
      quantity: 1,
      per100: { ENERCC: 120, PROT625: 4 },
      nutrients: { ENERCC: 120, PROT625: 4 },
      note: 'Kaffee to go',
    });
    await setPinned(d, res.target, false);
    expect((await d.customFoods.get(food.id))!.deleted).toBe(false);
  });

  it('names a quick entry without text by its kcal and reuses an equal own food', async () => {
    const d = db();
    const a = await logQuickEntry(d, DAY, {
      meal: 0,
      text: '',
      kcal: 1450,
      proteinG: null,
      carbsG: null,
      fatG: null,
    });
    const b = await logQuickEntry(d, DAY, {
      meal: 0,
      text: '',
      kcal: 1450,
      proteinG: null,
      carbsG: null,
      fatG: null,
    });
    expect(quickFoodName((await d.foodEntries.get(a))!)).toBe('Schnelleingabe 1.450 kcal');
    const first = await pinCreating(d, entryPin((await d.foodEntries.get(a))!) as PinSource);
    const before = await snapshot(d);
    const second = await pinCreating(d, entryPin((await d.foodEntries.get(b))!) as PinSource);
    expect(second.outcome).toBe('reused');
    expect(second.target.ref).toBe(first.target.ref);
    expect(await d.customFoods.count()).toBe(1);
    await second.undo();
    // Undo of a reuse removes only the attachment (the pin was already there, it stays).
    expect(await snapshot(d)).toEqual(before);
  });

  it('makes an own food of an AI estimate entry and of an ingredient', async () => {
    const d = db();
    const [id] = await logItems(d, [estimate], { date: DAY, meal: 0 });
    const source = entryPin((await d.foodEntries.get(id!))!) as PinSource;
    await pinAndUndo(d, source);
    const res = await pinCreating(d, source);
    expect(await d.customFoods.get(res.target.ref)).toMatchObject({
      name: 'Soße',
      brand: ESTIMATED_BRAND,
      unit: 'g',
      nutrients: { ENERCC: 120 },
    });
    expect(await d.foodEntries.get(id!)).toMatchObject({
      foodId: res.target.ref,
      source: 'custom',
      grams: 80,
    });

    // An ingredient that is no entry reuses the same food.
    const ing = await pinCreating(d, ingredientPin(estimate) as PinSource);
    expect(ing).toMatchObject({ outcome: 'reused', target: { ref: res.target.ref } });
  });

  it('replaces the estimated candidate of an AI review row by the own food', async () => {
    const d = db();
    const est: Food = {
      ...offFood,
      id: 'est:a1:0',
      source: 'custom',
      brand: null,
      name: 'Soße',
      nutrients: kcal(120),
      estimated: true,
    };
    const localId = (await d.aiQueue.add({
      text: '',
      createdAt: 1,
      date: DAY,
      meal: 0,
      status: 'done',
      result: {
        analysisId: 'a1',
        items: [],
        dishName: 'Teller',
        notes: null,
        model: 'm',
        usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
      },
      draft: {
        meal: 0,
        mealName: 'Teller',
        rows: [
          { key: 'ai-0', name: 'Soße', grams: 80, confidence: 'low', candidates: [est], foodId: est.id },
        ],
      },
    }))!;
    const row = (await d.aiQueue.get(localId))!.draft!.rows[0]!;
    const source = reviewRowPin(localId, row) as PinSource;
    const draftBefore = (await d.aiQueue.get(localId))!.draft;
    await pinAndUndo(d, source);
    expect((await d.aiQueue.get(localId))!.draft).toEqual(draftBefore);
    const res = await pinCreating(d, source);
    const after = (await d.aiQueue.get(localId))!.draft!.rows[0]!;
    expect(after.foodId).toBe(res.target.ref);
    expect(after.candidates[0]).toMatchObject({
      id: res.target.ref,
      source: 'custom',
      brand: ESTIMATED_BRAND,
      name: 'Soße',
    });
  });

  it('restores a deleted saved training of a package and pins it', async () => {
    const d = db();
    const item = {
      typeKey: 'running',
      typeName: 'Laufen',
      minutes: 30,
      intensity: 'moderate',
      note: null,
    } as const;
    const t = await saveTraining(d, {
      name: 'Push Day',
      items: [item, { ...item, typeKey: 'stretching', typeName: 'Dehnen' }],
    });
    await logTrainings(d, DAY, [
      {
        typeKey: 'running',
        name: 'Laufen',
        minutes: 30,
        intensity: 'moderate',
        met: 8,
        weightKg: 80,
        kcal: 280,
        note: null,
        templateId: t,
        group: 'a',
      },
      {
        typeKey: 'stretching',
        name: 'Dehnen',
        minutes: 10,
        intensity: 'light',
        met: 2.3,
        weightKg: 80,
        kcal: 17,
        note: null,
        templateId: t,
        group: 'a',
      },
    ]);
    await deleteRecord(d, 'exerciseTemplates', t);
    const entries = await d.exerciseEntries.toArray();
    const source = trainingGroupPin(entries, await d.exerciseTemplates.get(t), 'Push Day') as PinSource;
    const res = await pinAndUndo(d, source);
    expect(res.outcome).toBe('restored');
    const again = await pinCreating(d, source);
    expect(again.target).toEqual({ kind: 'training', ref: t, name: 'Push Day' });
    expect(await d.exerciseTemplates.get(t)).toMatchObject({ deleted: false, pinned: true });
  });

  it('saves a new training from the parts when the deleted one was purged', async () => {
    const d = db();
    const [a, b] = await logTrainings(d, DAY, [
      {
        typeKey: 'running',
        name: 'Laufen',
        minutes: 30,
        intensity: 'vigorous',
        met: 8,
        weightKg: 80,
        kcal: 280,
        note: 'x',
        templateId: 'gone',
        group: 'a',
      },
      {
        typeKey: 'stretching',
        name: 'Dehnen',
        minutes: 10,
        intensity: 'light',
        met: 2.3,
        weightKg: 80,
        kcal: 17,
        note: null,
        templateId: 'gone',
        group: 'a',
      },
    ]);
    const source = trainingGroupPin(await d.exerciseEntries.toArray(), undefined, 'Push Day') as PinSource;
    await pinAndUndo(d, source);
    const res = await pinCreating(d, source);
    expect(res.outcome).toBe('created');
    const t = (await d.exerciseTemplates.get(res.target.ref))!;
    expect(t).toMatchObject({
      name: 'Push Day',
      typeKey: 'running',
      minutes: 30,
      intensity: 'vigorous',
      pinned: true,
      photoId: null,
    });
    expect(t.extraItems).toEqual([
      { typeKey: 'stretching', typeName: 'Dehnen', minutes: 10, intensity: 'light', note: null },
    ]);
    expect((await d.exerciseEntries.get(a!))!.templateId).toBe(t.id);
    expect((await d.exerciseEntries.get(b!))!.templateId).toBe(t.id);
    expect((await d.exerciseEntries.get(a!))!.groupId).toBe((await d.exerciseEntries.get(b!))!.groupId);
    await setPinned(d, res.target, false);
    expect(await d.exerciseTemplates.get(t.id)).toMatchObject({ deleted: false, pinned: null });
  });
});

describe('ensurePinnedFoods', () => {
  it('fetches each missing pinned catalog product once and reports the running fetch', async () => {
    const d = db();
    await setPinned(d, foodPin(offFood), true);
    await setPinned(d, foodPin({ id: 'off:9', name: 'Fehlt' }), true);
    await setPinned(d, foodPin({ id: 'bls:B1', name: 'Hafer' }), true);
    const seen: string[] = [];
    const during: boolean[] = [];
    const fetchFood = async (id: string) => {
      seen.push(id);
      during.push(pinFetches.snapshot().has(id));
      if (id === 'off:9') throw new Error('offline');
      return offFood;
    };
    await ensurePinnedFoods(d, fetchFood);
    expect(seen.sort()).toEqual(['off:4001', 'off:9']);
    expect(during).toEqual([true, true]);
    expect(pinFetches.snapshot().size).toBe(0);
    expect(await d.foodCache.get('off:4001')).toMatchObject({ name: 'Skyr', lastUsedAt: 0 });
    await ensurePinnedFoods(d, fetchFood);
    expect(seen).toHaveLength(2);
  });
});
