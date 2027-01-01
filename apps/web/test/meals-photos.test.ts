import { uuidv7, type AiAnalysisResult, type Food, type MealItem } from '@ft/shared';
import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addFoodsToDraft,
  addFoodToDraft,
  currentDraft,
  draftChanged,
  draftChoices,
  draftFromResult,
  patchRow,
  rowGrams,
  scaleDraft,
  updateDraft,
} from '@/db/aiDraft';
import { UserDb, type AiDraft } from '@/db/dexie';
import {
  moveEntriesToDiaryMeal,
  prepareMealTarget,
  readDay,
  readMealChoice,
  readNextMeal,
} from '@/db/diaryMeals';
import { addItemToMeal, aiMealItems, logItems } from '@/db/entries';
import {
  addItemsToMealDraft,
  addItemToMealDraft,
  clearMealDraft,
  draftFromMeal,
  isDirty,
  isMealDraftStale,
  patchMealDraft,
  readMealDraft,
  readMealDraftPhoto,
  saveMealDraft,
  setMealDraftPhoto,
  startNewMeal,
  writeMealDraft,
} from '@/db/mealDraft';
import {
  countRejectedPhotos,
  loadPhoto,
  PHOTO_REJECTED,
  photoBlob,
  storePhoto,
  uploadPendingPhotos,
} from '@/db/photos';
import {
  discardQueueItem,
  addQueuePhotos,
  enqueueDescription,
  enqueuePhotos,
  leaveAnalysis,
  loadQueueImages,
  logReview,
  loadQueuePhotos,
  migrateLegacyImages,
  processQueue,
  reanalyze,
  removeQueuePhoto,
  restoreQueueItem,
  retryQueueItem,
  takeQueueItem,
} from '@/features/ai/queue';
import { patchRecord, saveRecord } from '@/db/write';
import { scaleItems } from '@/features/meals/IngredientCard';
import { parseInto, formatInto, returnFromInto, rememberIntoStart } from '@/lib/into';
import { logTargetFor } from '@/lib/meals';

const db = () => new UserDb(`t-${uuidv7()}`);

const item = (name: string, kcal: number): MealItem => ({
  foodId: `bls:${name}`,
  source: 'bls',
  name,
  brand: null,
  grams: 100,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 100,
  per100: { ENERCC: kcal },
  nutrients: { ENERCC: kcal },
});

const food = (id: string, name: string, kcal: number): Food => ({
  id,
  source: 'bls',
  sourceId: id,
  name,
  nameEn: null,
  brand: null,
  group: null,
  unit: 'g',
  nutrients: { ENERCC: kcal },
  portions: [],
});

describe('saved meal editing (draft until "Speichern")', () => {
  const setup = async () => {
    const d = db();
    await saveRecord(d, 'meals', {
      id: 'm1',
      name: 'Müsli',
      items: [item('Hafer', 370)],
      photoId: null,
      cookedGrams: null,
    });
    await d.outbox.clear();
    return d;
  };

  it('starts a draft from the meal and compares it with the saved one', async () => {
    const d = await setup();
    const meal = (await d.meals.get('m1'))!;
    const draft = draftFromMeal(meal);
    expect(draft).toEqual({
      mealId: 'm1',
      name: 'Müsli',
      items: meal.items,
      photo: 'keep',
      cookedGrams: null,
      baseUpdatedAt: meal.updatedAt,
    });
    // Recipe mode: the cooked weight is part of the draft and saved with it.
    expect(isDirty({ ...draft, cookedGrams: 900 }, meal)).toBe(true);
    expect(isDirty(draft, meal)).toBe(false);
    // An empty or untrimmed name means the same name.
    expect(isDirty({ ...draft, name: '  ' }, meal)).toBe(false);
    expect(isDirty({ ...draft, name: ' Müsli ' }, meal)).toBe(false);
    expect(isDirty({ ...draft, name: 'Porridge' }, meal)).toBe(true);
    expect(isDirty({ ...draft, items: [{ ...meal.items[0]!, quantity: 50 }] }, meal)).toBe(true);
    expect(isDirty({ ...draft, photo: 'remove' }, meal)).toBe(true);
  });

  it('knows when the meal changed under an open draft', async () => {
    const d = db();
    const meal = await saveRecord(d, 'meals', {
      id: uuidv7(),
      name: 'Toast',
      items: [item('Toast', 100)],
      photoId: null,
      cookedGrams: null,
    });
    const draft = draftFromMeal(meal);
    expect(isMealDraftStale(draft, meal)).toBe(false);
    const renamed = (await patchRecord(d, 'meals', meal.id, { name: 'Toast mit Butter' }))!;
    expect(isMealDraftStale(draft, renamed)).toBe(true);
    // A draft from an older app version (no base) never counts as stale.
    expect(isMealDraftStale({ ...draft, baseUpdatedAt: undefined }, renamed)).toBe(false);
  });

  it('adds an ingredient from the search to the draft, never to the record', async () => {
    const d = await setup();
    expect(await addItemToMeal(d, 'm1', { ...item('Milch', 64), extra: 1 } as MealItem)).toBe(true);
    expect(await addItemToMeal(d, 'missing', item('Milch', 64))).toBe(false);
    const draft = (await readMealDraft(d, 'm1'))!;
    expect(draft.items.map((i) => i.name)).toEqual(['Hafer', 'Milch']);
    // Only item fields go into the draft.
    expect(draft.items[1]).not.toHaveProperty('extra');
    // A second one appends to the existing draft (with its other edits).
    await writeMealDraft(d, { ...draft, name: 'Porridge' });
    await addItemToMeal(d, 'm1', item('Honig', 300));
    expect(await readMealDraft(d, 'm1')).toMatchObject({ name: 'Porridge' });
    expect((await readMealDraft(d, 'm1'))!.items.map((i) => i.name)).toEqual(['Hafer', 'Milch', 'Honig']);
    expect((await d.meals.get('m1'))!.items).toHaveLength(1);
    expect(await d.outbox.count()).toBe(0);
    // A deleted meal takes nothing.
    await saveRecord(d, 'meals', { ...(await d.meals.get('m1'))!, deleted: true });
    expect(await addItemToMeal(d, 'm1', item('Zimt', 250))).toBe(false);
  });

  it('saves name, items and a new photo in one change, storing the photo only now', async () => {
    const d = await setup();
    const draft = draftFromMeal((await d.meals.get('m1'))!);
    await setMealDraftPhoto(d, 'm1', { bytes: new Uint8Array([1, 2, 3]).buffer, type: 'image/png', at: 1 });
    await writeMealDraft(d, {
      ...draft,
      name: ' Porridge ',
      items: [...draft.items, item('Milch', 64)],
      photo: 'pending',
    });
    expect(await d.photos.count()).toBe(0);
    expect(await saveMealDraft(d, (await readMealDraft(d, 'm1'))!)).toBeTruthy();
    const meal = (await d.meals.get('m1'))!;
    expect(meal).toMatchObject({ name: 'Porridge' });
    expect(meal.items.map((i) => i.name)).toEqual(['Hafer', 'Milch']);
    expect(meal.photoId).toBeTruthy();
    expect(await d.photos.get(meal.photoId!)).toMatchObject({ type: 'image/png', uploaded: 0 });
    expect(await d.outbox.get('meals:m1')).toBeTruthy();
    // Both draft keys are gone.
    expect(await readMealDraft(d, 'm1')).toBeNull();
    expect(await readMealDraftPhoto(d, 'm1')).toBeNull();
  });

  it('removes the photo on "remove", refuses an empty meal and reports a missing one', async () => {
    const d = await setup();
    await saveRecord(d, 'meals', { ...(await d.meals.get('m1'))!, photoId: 'p1' });
    const draft = draftFromMeal((await d.meals.get('m1'))!);
    expect(await saveMealDraft(d, { ...draft, photo: 'remove' })).toBeTruthy();
    expect((await d.meals.get('m1'))!.photoId).toBeNull();
    await expect(saveMealDraft(d, { ...draft, items: [] })).rejects.toThrow();
    expect(await saveMealDraft(d, { ...draft, mealId: 'missing' })).toBeNull();
  });

  it('keeps both of two draft writes that start from the same old draft (photo pick and amount)', async () => {
    const d = await setup();
    const base = draftFromMeal((await d.meals.get('m1'))!);
    await writeMealDraft(d, base);
    // The photo pick captured `base` before compressing; the amount wheel commits meanwhile. Each
    // write patches its own field of the stored draft, so neither undoes the other in any order.
    const amount = [{ ...base.items[0]!, grams: 115, quantity: 115 }];
    await Promise.all([
      patchMealDraft(d, base, { items: amount }),
      patchMealDraft(d, base, { photo: 'pending' }),
    ]);
    expect(await readMealDraft(d, 'm1')).toMatchObject({ photo: 'pending', items: amount });
    await patchMealDraft(d, base, { name: 'Porridge' });
    expect(await readMealDraft(d, 'm1')).toMatchObject({ name: 'Porridge', photo: 'pending', items: amount });
    // Without a stored draft the patch goes on top of the given one.
    await clearMealDraft(d, 'm1');
    await patchMealDraft(d, base, { cookedGrams: 300 });
    expect(await readMealDraft(d, 'm1')).toEqual({ ...base, cookedGrams: 300 });
  });

  it('discards a draft with both keys', async () => {
    const d = await setup();
    await writeMealDraft(d, draftFromMeal((await d.meals.get('m1'))!));
    await setMealDraftPhoto(d, 'm1', { bytes: new ArrayBuffer(1), type: 'image/jpeg', at: 1 });
    await clearMealDraft(d, 'm1');
    expect(await d.kv.where('key').notEqual('sync.device').count()).toBe(0);
  });
});

describe('AI review draft', () => {
  const result = {
    analysisId: 'a1',
    dishName: null,
    items: [
      {
        name: 'Nudeln',
        grams: 201.4,
        confidence: 'high' as const,
        preparation: null,
        packaged: false,
        searchTerms: [],
        candidates: [{ food: food('bls:N', 'Nudeln gekocht', 150), score: 1 }],
      },
    ],
    notes: null,
    model: 'claude-opus-5-5',
    usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
  } satisfies AiAnalysisResult;

  it('starts from the analysis and keeps edits and added ingredients', async () => {
    const d = db();
    const localId = (await d.aiQueue.add({
      createdAt: 1,
      date: '2026-10-07',
      meal: 2,
      text: '',
      image: new Blob(['x'], { type: 'image/jpeg' }),
      status: 'done',
      result,
    })) as number;
    const initial = draftFromResult({ meal: 2, result });
    expect(initial).toMatchObject({ meal: 2, mealName: 'Nudeln', rows: [{ grams: 201, foodId: 'bls:N' }] });

    await updateDraft(d, localId, (x) => patchRow(x, initial.rows[0]!.key, { grams: 150 }));
    await addFoodToDraft(d, localId, food('bls:P', 'Parmesan', 390), 12.4);
    const draft = currentDraft((await d.aiQueue.get(localId))!);
    expect(draft.rows.map((r) => [r.name, r.grams, r.confidence])).toEqual([
      ['Nudeln', 150, 'high'],
      ['Parmesan', 12, null],
    ]);
  });

  it('adds the ingredients of a saved meal as rows with keys of their own', async () => {
    const d = db();
    const localId = (await d.aiQueue.add({
      createdAt: 1,
      date: '2026-10-07',
      meal: 2,
      text: '',
      image: new Blob(['x'], { type: 'image/jpeg' }),
      status: 'done',
      result,
    })) as number;
    const ok = await addFoodsToDraft(d, localId, [
      { food: food('bls:R', 'Reis', 130), grams: 150 },
      { food: food('bls:H', 'Huhn', 110), grams: 120, portion: { label: 'Stück', grams: 120 } },
    ]);
    expect(ok).toBe(true);
    const rows = currentDraft((await d.aiQueue.get(localId))!).rows;
    expect(rows.map((r) => [r.name, r.grams, r.portion?.label ?? null])).toEqual([
      ['Nudeln', 201, null],
      ['Reis', 150, null],
      ['Huhn', 120, 'Stück'],
    ]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(3);
    expect(await addFoodsToDraft(d, 999, [{ food: food('bls:R', 'Reis', 130), grams: 1 }])).toBe(false);
  });

  it('replaces the food of the row a search was opened for and reports it as a choice', async () => {
    const estimated = { ...food('est:a2:1', 'Takoyaki', 175), brand: 'KI-Schätzung', estimated: true };
    const result2 = {
      ...result,
      analysisId: 'a2',
      items: [
        {
          ...result.items[0]!,
          candidates: [
            { food: food('bls:N', 'Nudeln gekocht', 150), score: 2 },
            { food: food('bls:V', 'Vollkornnudeln gekocht', 140), score: 1 },
          ],
        },
        { ...result.items[0]!, name: 'Takoyaki', grams: 180, candidates: [{ food: estimated, score: 0 }] },
        { ...result.items[0]!, name: 'Soße', grams: 30 },
      ],
    } satisfies AiAnalysisResult;
    const d = db();
    const queued = { createdAt: 1, date: '2026-10-07', meal: 2, text: '', status: 'done' as const };
    const localId = (await d.aiQueue.add({ ...queued, result: result2 })) as number;
    const item = { meal: 2, result: result2 };
    // Nothing changed: nothing to learn, and the estimate is logged without a food id.
    const initial = draftFromResult(item);
    expect(draftChoices(item, initial)).toEqual([]);
    expect(
      aiMealItems([
        { food: estimated, grams: 180 },
        { food: food('bls:N', 'Nudeln gekocht', 150), grams: 100 },
      ]),
    ).toMatchObject([
      { foodId: null, source: 'ai', name: 'Takoyaki', brand: 'KI-Schätzung', nutrients: { ENERCC: 315 } },
      { foodId: 'bls:N', source: 'ai' },
    ]);

    // "Selbst suchen" on the estimated row, another candidate for the first, one new ingredient.
    await updateDraft(d, localId, (x) => ({
      ...patchRow(x, 'ai-0', { foodId: 'bls:V' }),
      searchRowKey: 'ai-1',
    }));
    await addFoodToDraft(d, localId, food('off:T', 'Takoyaki TK', 190), 150);
    await addFoodToDraft(d, localId, food('bls:M', 'Mayonnaise', 700), 10);
    const draft = currentDraft((await d.aiQueue.get(localId))!);
    expect(draft.searchRowKey).toBeUndefined();
    expect(
      draft.rows.map((r) => [r.key.slice(0, 4), r.name, r.grams, r.foodId, r.candidates.length]),
    ).toEqual([
      ['ai-0', 'Nudeln', 201, 'bls:V', 2],
      ['ai-1', 'Takoyaki', 150, 'off:T', 2],
      ['ai-2', 'Soße', 30, 'bls:N', 1],
      ['user', 'Mayonnaise', 10, 'bls:M', 1],
    ]);
    // Only rows of the analysis with another food than proposed; the added one has no item name.
    expect(draftChoices(item, draft)).toEqual([
      { name: 'Nudeln', foodId: 'bls:V' },
      { name: 'Takoyaki', foodId: 'off:T' },
    ]);
    // Switching back to the estimate is no choice of a food.
    expect(draftChoices(item, patchRow(draft, 'ai-1', { foodId: 'est:a2:1' }))).toEqual([
      { name: 'Nudeln', foodId: 'bls:V' },
    ]);
  });

  it('scales all ingredients from the reference amounts without drift', () => {
    const draft: AiDraft = {
      ...draftFromResult({ meal: 0, result }),
      rows: [
        { key: 'a', name: 'Nudeln', grams: 200, confidence: 'high', candidates: [], foodId: null },
        { key: 'b', name: 'Soße', grams: 33, confidence: 'low', candidates: [], foodId: null },
        { key: 'c', name: 'Öl', grams: null, confidence: 'low', candidates: [], foodId: null },
      ],
    };
    const base = rowGrams(draft);
    expect(base).toEqual({ a: 200, b: 33, c: null });
    const up = scaleDraft(draft, base, 1.5);
    expect(up.rows.map((r) => r.grams)).toEqual([300, 50, null]);
    // Back and forth always starts from the base: no accumulated rounding.
    let moved = draft;
    for (const f of [1.05, 0.35, 2.95, 0.25, 1]) moved = scaleDraft(moved, base, f);
    expect(moved.rows.map((r) => r.grams)).toEqual([200, 33, null]);
    expect(scaleDraft(draft, base, 0.25).rows.map((r) => r.grams)).toEqual([50, 8, null]);
    // Rows that were added after the base was taken keep their amount.
    const added = { ...draft, rows: [...draft.rows, { ...draft.rows[0]!, key: 'd', grams: 70 }] };
    expect(scaleDraft(added, base, 2).rows.map((r) => r.grams)).toEqual([400, 66, null, 70]);
    expect(up.mealName).toBe(draft.mealName);
  });
});

describe('scaleItems ("Gesamtmenge" of the meal and group editors)', () => {
  const grams = (name: string, g: number): MealItem => ({ ...item(name, 100), grams: g, quantity: g });
  const base = [grams('Nudeln', 380), grams('Soße', 160), grams('Käse', 60), grams('Öl', 40)];

  it('spreads a typed total over the ingredients in the same ratio', () => {
    const out = scaleItems(base, 120 / 640);
    expect(out.map((i) => i.grams)).toEqual([71, 30, 11, 8]);
    expect(out.reduce((s, i) => s + (i.grams ?? 0), 0)).toBe(120);
  });

  it('never drops an ingredient to zero', () => {
    expect(scaleItems(base, 1 / 640).map((i) => i.grams)).toEqual([1, 1, 1, 1]);
    const piece: MealItem = {
      ...item('Brötchen', 250),
      portionLabel: 'Stück (60 g)',
      portionGrams: 60,
      quantity: 1,
      grams: 60,
    };
    expect(scaleItems([piece], 1 / 640)[0]!.quantity).toBe(0.1);
  });
});

/**
 * Blob as written by older app versions. fake-indexeddb clones values with Node's structuredClone,
 * which keeps Node Blobs but not jsdom ones, so legacy records are built from Node's Blob.
 */
const legacyBlob = (bytes: number[]) =>
  new NodeBlob([new Uint8Array(bytes)], { type: 'image/jpeg' }) as unknown as Blob;
const isArrayBuffer = (v: unknown) => Object.prototype.toString.call(v) === '[object ArrayBuffer]';
const bytesOf = async (b: Blob | null) => (b ? [...new Uint8Array(await b.arrayBuffer())] : null);

describe('AI queue photos', () => {
  const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 9])], { type: 'image/jpeg' });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the photos as bytes in aiPhotos, apart from the queue item', async () => {
    const d = db();
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: 'halbe Portion' }, [jpeg()]);
    const item = (await d.aiQueue.get(id))!;
    expect(item).toMatchObject({ status: 'pending', text: 'halbe Portion' });
    expect('image' in item).toBe(false);
    const [row] = await d.aiPhotos.where('localId').equals(id).toArray();
    expect(isArrayBuffer(row!.bytes)).toBe(true);
    expect(row!.type).toBe('image/jpeg');
    // Rewriting the queue item (status, review draft) leaves the photo row alone.
    await d.aiQueue.update(id, { status: 'done' });
    const [image] = await loadQueueImages(d, (await d.aiQueue.get(id))!);
    expect(image).toMatchObject({ size: 4, type: 'image/jpeg' });
    expect(await bytesOf(image!)).toEqual([0xff, 0xd8, 0xff, 9]);
  });

  it('keeps several photos in order; photos can be added and removed', async () => {
    const d = db();
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [
      legacyBlob([1]),
      legacyBlob([2]),
    ]);
    await addQueuePhotos(d, id, [legacyBlob([3])]);
    const item = (await d.aiQueue.get(id))!;
    const photos = await loadQueuePhotos(d, item);
    expect(await Promise.all(photos.map((p) => bytesOf(p.blob)))).toEqual([[1], [2], [3]]);
    await removeQueuePhoto(d, photos[1]!.id);
    expect(await Promise.all((await loadQueueImages(d, item)).map(bytesOf))).toEqual([[1], [3]]);
  });

  it('brings back a discarded item with all its photos (undo)', async () => {
    const d = db();
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [
      legacyBlob([1]),
      legacyBlob([2]),
    ]);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    const taken = (await takeQueueItem(d, id))!;
    expect(await d.aiQueue.count()).toBe(0);
    expect(await d.aiPhotos.count()).toBe(0);
    await restoreQueueItem(d, taken);
    const item = (await d.aiQueue.get(id))!;
    expect(await Promise.all((await loadQueueImages(d, item)).map(bytesOf))).toEqual([[1], [2]]);
  });

  it('reads the inline photo of items from older app versions', async () => {
    const d = db();
    const localId = (await d.aiQueue.add({
      createdAt: 1,
      date: '2026-10-07',
      meal: 0,
      text: '',
      image: legacyBlob([0xff, 0xd8, 0xff, 9]),
      status: 'done',
    })) as number;
    const [image] = await loadQueueImages(d, (await d.aiQueue.get(localId))!);
    expect(await bytesOf(image!)).toEqual([0xff, 0xd8, 0xff, 9]);
  });

  it('reads and moves the single photo of app version 4 (aiImages)', async () => {
    const d = db();
    const localId = (await d.aiQueue.add({
      createdAt: 1,
      date: '2026-10-07',
      meal: 0,
      text: '',
      status: 'done',
      result: { analysisId: 'a-old' } as AiAnalysisResult,
    })) as number;
    await d.aiImages.put({ localId, bytes: new Uint8Array([5, 6]).buffer, type: 'image/jpeg' });
    // Readable before the migration ran (the diary may render first).
    expect((await loadQueuePhotos(d, (await d.aiQueue.get(localId))!)).map((p) => p.id)).toEqual([0]);
    await migrateLegacyImages(d);
    expect(await d.aiImages.count()).toBe(0);
    const item = (await d.aiQueue.get(localId))!;
    const photos = await loadQueuePhotos(d, item);
    expect(await bytesOf(photos[0]!.blob)).toEqual([5, 6]);
    // A finished analysis counts its moved photo as analysed.
    expect(item.analyzedPhotoIds).toEqual([photos[0]!.id]);
  });

  it('discards the item and its photo together', async () => {
    const d = db();
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg()]);
    await discardQueueItem(d, id);
    expect(await d.aiQueue.count()).toBe(0);
    expect(await d.aiPhotos.count()).toBe(0);
  });

  it('migrates inline photos once and removes orphaned ones', async () => {
    const d = db();
    const legacy = (await d.aiQueue.add({
      createdAt: 1,
      date: '2026-10-07',
      meal: 0,
      text: '',
      image: legacyBlob([0xff, 0xd8, 0xff, 9]),
      status: 'done',
    })) as number;
    await d.aiImages.put({ localId: 999, bytes: new ArrayBuffer(1), type: 'image/jpeg' });
    await d.aiPhotos.add({ localId: 998, bytes: new ArrayBuffer(1), type: 'image/jpeg', createdAt: 1 });
    await migrateLegacyImages(d);
    const item = (await d.aiQueue.get(legacy))!;
    expect('image' in item).toBe(false);
    expect(item.status).toBe('done');
    const [image] = await loadQueueImages(d, item);
    expect(await bytesOf(image!)).toEqual([0xff, 0xd8, 0xff, 9]);
    expect(await d.aiImages.count()).toBe(0);
    // Idempotent; the orphans are gone.
    await migrateLegacyImages(d);
    expect(await d.aiPhotos.count()).toBe(1);
  });

  it('fails an unanalyzed item whose photo is gone instead of retrying forever', async () => {
    const d = db();
    const id = (await d.aiQueue.add({
      createdAt: 1,
      date: '2026-10-07',
      meal: 0,
      text: '',
      status: 'pending',
    })) as number;
    const fetchFn = vi.fn();
    vi.stubGlobal('fetch', fetchFn);
    await processQueue(d);
    expect(await d.aiQueue.get(id)).toMatchObject({ status: 'failed', error: 'Foto nicht mehr vorhanden' });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('AI review: re-analyze with the hint', () => {
  const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 9])], { type: 'image/jpeg' });
  afterEach(() => vi.unstubAllGlobals());
  const analysis = (name: string, grams: number) =>
    ({
      analysisId: `a-${name}`,
      dishName: name,
      items: [
        {
          name,
          grams,
          confidence: 'high' as const,
          preparation: null,
          packaged: false,
          searchTerms: [],
          candidates: [{ food: food(`bls:${name}`, name, 150), score: 1 }],
        },
      ],
      notes: null,
      model: 'claude-opus-5-5',
      usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
    }) satisfies AiAnalysisResult;
  /** Answers each analyze call with the next result; records the hints sent. */
  const server = (...answers: (AiAnalysisResult | Response)[]) => {
    const hints: string[] = [];
    const images: number[] = [];
    const requestIds: string[] = [];
    const fetchFn = vi.fn(async (_path: string, init?: RequestInit) => {
      hints.push(String((init?.body as FormData).get('text') ?? ''));
      requestIds.push(String((init?.body as FormData).get('requestId') ?? ''));
      images.push((init?.body as FormData).getAll('image').length);
      const next = answers.shift()!;
      return next instanceof Response ? next : new Response(JSON.stringify(next), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchFn);
    return { fetchFn, hints, images, requestIds };
  };
  async function analyzed(d: UserDb) {
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: 'mit Butter' }, [jpeg()]);
    await processQueue(d);
    return id;
  }

  it('notices changed ingredients only (amount, food, rows), not meal or name', () => {
    const it0 = { meal: 1, result: analysis('Nudeln', 200) };
    const base = draftFromResult(it0);
    expect(draftChanged({ ...it0, draft: undefined })).toBe(false);
    expect(draftChanged({ ...it0, draft: { ...base, meal: 3, mealName: 'Anders' } })).toBe(false);
    expect(draftChanged({ ...it0, draft: patchRow(base, 'ai-0', { grams: 180 }) })).toBe(true);
    expect(draftChanged({ ...it0, draft: patchRow(base, 'ai-0', { foodId: 'x' }) })).toBe(true);
    expect(draftChanged({ ...it0, draft: { ...base, rows: [] } })).toBe(true);
  });

  it('sends the photo again with the new hint and replaces the review rows', async () => {
    const d = db();
    const { fetchFn, hints } = server(analysis('Nudeln', 200), analysis('Reis', 150));
    const id = await analyzed(d);
    await d.aiQueue.update(id, {
      draft: { ...patchRow(draftFromResult((await d.aiQueue.get(id))!), 'ai-0', { grams: 90 }), meal: 2 },
    });
    expect(await reanalyze(d, id, '  ohne Butter ')).toBe('done');
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(hints).toEqual(['mit Butter', 'ohne Butter']);
    const item = (await d.aiQueue.get(id))!;
    expect(item.text).toBe('ohne Butter');
    expect(item.result!.dishName).toBe('Reis');
    // New rows from the new result; the chosen meal stays.
    expect(currentDraft(item).rows.map((r) => [r.name, r.grams])).toEqual([['Reis', 150]]);
    expect(currentDraft(item).meal).toBe(2);
    // Only one queue item: the analysis is replaced, not duplicated.
    expect(await d.aiQueue.count()).toBe(1);
  });

  it('sends a request key that a re-analysis renews and a retry keeps', async () => {
    const d = db();
    const { requestIds } = server(
      analysis('Nudeln', 200),
      new Response(JSON.stringify({ error: 'upstream_error' }), { status: 502 }),
      analysis('Reis', 150),
    );
    const id = await analyzed(d);
    expect(await reanalyze(d, id, 'mehr Reis')).toBe('failed');
    await retryQueueItem(d, id);
    await vi.waitFor(async () => expect((await d.aiQueue.get(id))!.status).toBe('done'));
    expect(requestIds[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(requestIds[1]).not.toBe(requestIds[0]);
    expect(requestIds[2]).toBe(requestIds[1]);
  });

  it('fails on a used-up AI budget with its reason and leaves the next items waiting', async () => {
    const d = db();
    const { fetchFn } = server(
      new Response(JSON.stringify({ error: 'ai_budget', scope: 'day' }), { status: 429 }),
    );
    const first = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg()]);
    const second = await enqueuePhotos(d, { date: '2026-10-07', meal: 2, text: '' }, [jpeg()]);
    await processQueue(d);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(await d.aiQueue.get(first)).toMatchObject({
      status: 'failed',
      error: 'Das Tagesbudget für die KI ist aufgebraucht. Morgen geht es weiter',
    });
    expect((await d.aiQueue.get(second))!.status).toBe('pending');
  });

  it('sends all photos, also ones added in the review, and records which went into the result', async () => {
    const d = db();
    const { images } = server(analysis('Schnitzel', 200), analysis('Schnitzel mit Tiramisu', 300));
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg(), jpeg()]);
    await processQueue(d);
    const first = (await d.aiQueue.get(id))!;
    const ids = (await loadQueuePhotos(d, first)).map((p) => p.id);
    expect(first.analyzedPhotoIds).toEqual(ids);
    await addQueuePhotos(d, id, [jpeg()]);
    // Added: not analysed until ↻.
    const now = (await loadQueuePhotos(d, first)).map((p) => p.id);
    expect(now.filter((p) => !first.analyzedPhotoIds!.includes(p))).toHaveLength(1);
    expect(await reanalyze(d, id, '')).toBe('done');
    expect(images).toEqual([2, 3]);
    expect((await d.aiQueue.get(id))!.analyzedPhotoIds).toEqual(now);
  });

  it('logs an analysis the person left by itself, once, with all photos', async () => {
    const d = db();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await held;
        return new Response(JSON.stringify(analysis('Nudeln', 250)), { status: 200 });
      }),
    );
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg(), jpeg()]);
    const running = processQueue(d);
    await vi.waitFor(async () => expect((await d.aiQueue.get(id))!.status).toBe('analyzing'));
    // Back to the diary while it runs; twice, as an unmount cleanup and the back button may both call it.
    await leaveAnalysis(d, id);
    await leaveAnalysis(d, id);
    release();
    await running;
    await processQueue(d);
    expect(await d.aiQueue.count()).toBe(0);
    const entries = await d.foodEntries.toArray();
    expect(entries).toHaveLength(1);
    expect(entries[0]!.photoIds).toHaveLength(2);
    expect(await d.photos.count()).toBe(2);
  });

  it('logs a first analysis the app was closed during by itself', async () => {
    const d = db();
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg()]);
    // As left behind by a closed app: still "analyzing", no result.
    await d.aiQueue.update(id, { status: 'analyzing' });
    server(analysis('Nudeln', 250));
    await processQueue(d);
    expect(await d.aiQueue.count()).toBe(0);
    expect(await d.foodEntries.count()).toBe(1);
  });

  it('logs an analysis left right after it finished', async () => {
    const d = db();
    server(analysis('Nudeln', 250));
    const id = await analyzed(d);
    expect((await d.aiQueue.get(id))!.status).toBe('done');
    await leaveAnalysis(d, id);
    await processQueue(d);
    expect(await d.aiQueue.count()).toBe(0);
    expect(await d.foodEntries.count()).toBe(1);
  });

  it('logReview logs once: a second call returns null and writes nothing', async () => {
    const d = db();
    server(analysis('Nudeln', 250));
    const id = await analyzed(d);
    const queued = (await d.aiQueue.get(id))!;
    const items = [{ food: food('bls:Nudeln', 'Nudeln', 150), grams: 250 }];
    // Saved as a meal in the review: the meal takes over the ingredients, the entries are attached.
    const mealId = uuidv7();
    const args = { item: queued, name: 'Nudeln', items, meal: 2, savedMealId: mealId };
    const { ids } = (await logReview(d, args))!;
    expect(ids).toHaveLength(1);
    expect(await d.aiQueue.count()).toBe(0);
    expect(await d.aiPhotos.count()).toBe(0);
    const [entry] = await d.foodEntries.toArray();
    expect(entry).toMatchObject({ id: ids[0], mealId, meal: 2, aiAnalysisId: 'a-Nudeln' });
    expect(entry!.photoIds).toHaveLength(1);
    const counts = () =>
      Promise.all([d.foodEntries.count(), d.meals.count(), d.photos.count(), d.outbox.count()]);
    const before = await counts();
    // A second tap (or a deferred run) on the same item: nothing more is written.
    expect(await logReview(d, args)).toBeNull();
    expect(await logReview(d, { ...args, savedMealId: null })).toBeNull();
    expect(await counts()).toEqual(before);
    expect(before).toEqual([1, 1, 1, 2]);
  });

  it('logReview deletes the entries the photos replace, in the same step', async () => {
    const d = db();
    server(analysis('Nudeln', 250), analysis('Nudeln', 300));
    const first = (await d.aiQueue.get(await analyzed(d)))!;
    const items = [{ food: food('bls:Nudeln', 'Nudeln', 150), grams: 250 }];
    const [old] = (await logReview(d, { item: first, name: 'Nudeln', items, meal: 1, savedMealId: null }))!
      .ids;
    // "Ich hab Fotos davon": new photos for the logged entry; until they are logged it stays.
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '', replaces: [old!] }, [jpeg()]);
    await processQueue(d);
    expect((await d.foodEntries.get(old!))!.deleted).toBe(false);
    const logged = (await logReview(d, {
      item: (await d.aiQueue.get(id))!,
      name: 'Nudeln',
      items,
      meal: 1,
      savedMealId: null,
    }))!;
    expect(logged.replaced).toEqual([old]);
    expect((await d.foodEntries.get(old!))!.deleted).toBe(true);
    expect((await d.foodEntries.get(logged.ids[0]!))!.deleted).toBe(false);
  });

  it('keeps a review saved as a meal linked to it (with its name)', async () => {
    const d = db();
    server(analysis('Nudeln', 200), analysis('Reis', 150));
    const id = await analyzed(d);
    const draft = draftFromResult((await d.aiQueue.get(id))!);
    await d.aiQueue.update(id, { draft: { ...draft, savedMealId: 'meal-1', mealName: 'Mein Teller' } });
    await reanalyze(d, id, 'mit Reis');
    const now = currentDraft((await d.aiQueue.get(id))!);
    expect(now).toMatchObject({ savedMealId: 'meal-1', mealName: 'Mein Teller' });
    expect(now.rows[0]!.name).toBe('Reis');
  });

  it('runs once for a double tap and keeps result and rows when it fails', async () => {
    const d = db();
    const { fetchFn } = server(
      analysis('Nudeln', 200),
      new Response(JSON.stringify({ error: 'no_result' }), { status: 502 }),
    );
    const id = await analyzed(d);
    const edited = patchRow(draftFromResult((await d.aiQueue.get(id))!), 'ai-0', { grams: 90 });
    await d.aiQueue.update(id, { draft: edited });
    const [first, second] = await Promise.all([reanalyze(d, id, 'x'), reanalyze(d, id, 'y')]);
    expect([first, second].sort()).toEqual(['busy', 'failed']);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const item = (await d.aiQueue.get(id))!;
    expect(item.status).toBe('failed');
    expect(item.result!.dishName).toBe('Nudeln');
    expect(item.draft).toEqual(edited);
    // The review stays editable after a failure (updateDraft needs a result, not 'done').
    await addFoodToDraft(d, id, food('bls:R', 'Reis', 130), 100);
    expect(currentDraft((await d.aiQueue.get(id))!).rows).toHaveLength(2);
  });

  it('waits offline and reports it', async () => {
    const d = db();
    server(analysis('Nudeln', 200));
    const id = await analyzed(d);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await reanalyze(d, id, 'x')).toBe('pending');
    expect(await reanalyze(d, id, 'y')).toBe('busy');
    expect((await d.aiQueue.get(id))!.result!.dishName).toBe('Nudeln');
    // A re-analysis that waits keeps its review; only a first analysis is logged by itself.
    expect((await d.aiQueue.get(id))!.deferred).toBeUndefined();
  });

  it('logs a photo taken offline by itself once it is analysed', async () => {
    const d = db();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg()]);
    await processQueue(d);
    // Waiting: still in the queue (the diary shows it as a placeholder), nothing logged.
    expect(await d.aiQueue.get(id)).toMatchObject({ status: 'pending', deferred: true });
    expect(await d.foodEntries.count()).toBe(0);

    server(analysis('Nudeln', 250));
    await processQueue(d);
    expect(await d.aiQueue.count()).toBe(0);
    expect(await d.aiPhotos.count()).toBe(0);
    const entries = await d.foodEntries.toArray();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      date: '2026-10-07',
      meal: 1,
      source: 'ai',
      name: 'Nudeln',
      grams: 250,
      groupName: 'Nudeln',
      aiAnalysisId: 'a-Nudeln',
    });
    // The analysed photo went along as the photo of the group.
    expect(entries[0]!.photoId).toBeTruthy();
    expect(await d.photos.count()).toBe(1);
  });

  it('keeps an offline photo without any usable item as a normal review', async () => {
    const d = db();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg()]);
    await processQueue(d);
    server({ ...analysis('Nudeln', 250), items: [] });
    await processQueue(d);
    expect(await d.aiQueue.get(id)).toMatchObject({ status: 'done', deferred: false });
    expect(await d.foodEntries.count()).toBe(0);
  });

  it('does not log an analysis that ran right away', async () => {
    const d = db();
    server(analysis('Nudeln', 250));
    const id = await analyzed(d);
    expect((await d.aiQueue.get(id))!.status).toBe('done');
    expect(await d.foodEntries.count()).toBe(0);
  });

  it('logs a first analysis by itself after "Wiederholen" from the diary', async () => {
    const d = db();
    // The first try fails while the person waits on the photo page (no `deferred`).
    server(new Response(JSON.stringify({ error: 'no_result' }), { status: 502 }));
    const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg()]);
    await processQueue(d);
    expect(await d.aiQueue.get(id)).toMatchObject({ status: 'failed' });
    expect((await d.aiQueue.get(id))!.deferred).toBeUndefined();
    // Later, from the diary row: nobody waits on the page any more, so the result goes to the diary.
    server(analysis('Nudeln', 250));
    await retryQueueItem(d, id);
    await processQueue(d);
    expect(await d.aiQueue.count()).toBe(0);
    expect(await d.foodEntries.count()).toBe(1);
  });

  it('keeps the review of a failed re-analysis on "Wiederholen" (no deferred logging)', async () => {
    const d = db();
    server(analysis('Nudeln', 200), new Response(JSON.stringify({ error: 'no_result' }), { status: 502 }));
    const id = await analyzed(d);
    expect(await reanalyze(d, id, 'x')).toBe('failed');
    server(analysis('Nudeln', 300));
    await retryQueueItem(d, id);
    await processQueue(d);
    expect(await d.aiQueue.get(id)).toMatchObject({ status: 'done' });
    expect((await d.aiQueue.get(id))!.deferred).toBeUndefined();
    expect(await d.foodEntries.count()).toBe(0);
  });

  it('marks an analysis whose logging fails and goes on with the next one', async () => {
    const d = db();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    const bad = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg()]);
    const good = await enqueuePhotos(d, { date: '2026-10-07', meal: 2, text: '' }, [jpeg()]);
    await processQueue(d);
    // The run stops at the first offline item; the second was left on the photo page (`leaveAnalysis`).
    await d.aiQueue.update(good, { deferred: true });
    // The first result is one the diary cannot store (an invalid record), the second is fine.
    server(
      { ...analysis('Kaputt', 1), items: [{ ...analysis('Kaputt', 1).items[0]!, grams: 1e9 }] },
      analysis('Nudeln', 250),
    );
    await processQueue(d);
    const failed = (await d.aiQueue.get(bad))!;
    expect(failed.status).toBe('failed');
    expect(failed.deferred).toBe(true);
    expect(failed.result).toBeTruthy();
    // The second photo was still analysed and logged.
    expect(await d.aiQueue.get(good)).toBeUndefined();
    expect(await d.foodEntries.count()).toBe(1);
    // "Wiederholen" of the failed logging logs again instead of paying for a new analysis.
    const { fetchFn } = server(analysis('Nie', 1));
    await d.aiQueue.update(bad, { result: analysis('Kaputt', 100) });
    await retryQueueItem(d, bad);
    await processQueue(d);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(await d.aiQueue.get(bad)).toBeUndefined();
    expect(await d.foodEntries.count()).toBe(2);
  });

  it('analyses a described meal without photos and logs it when the person left', async () => {
    const d = db();
    const { images, hints } = server(analysis('Doener', 350));
    const id = await enqueueDescription(d, { date: '2026-10-07', meal: 1, text: ' Döner mit allem ' });
    expect(await d.aiQueue.get(id)).toMatchObject({
      textOnly: true,
      text: 'Döner mit allem',
      status: 'pending',
    });
    await processQueue(d);
    // No image field, the description as text; the review waits for the person like a photo result.
    expect(images).toEqual([0]);
    expect(hints).toEqual(['Döner mit allem']);
    expect(await d.aiQueue.get(id)).toMatchObject({ status: 'done', analyzedPhotoIds: [] });
    expect(await d.foodEntries.count()).toBe(0);
    await leaveAnalysis(d, id);
    await processQueue(d);
    expect(await d.aiQueue.count()).toBe(0);
    const logged = await d.foodEntries.toArray();
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({
      name: 'Doener',
      grams: 350,
      groupName: 'Doener',
      photoId: null,
      photoIds: null,
    });
  });

  it('sends the values typed next to a description with every analysis of the item', async () => {
    const d = db();
    const { fetchFn } = server(analysis('Nudeln', 250), analysis('Nudeln', 300));
    const typedOf = (call: number) =>
      (fetchFn.mock.calls[call]![1]!.body as FormData).get('typed') as string | null;
    const id = await enqueueDescription(d, {
      date: '2026-10-07',
      meal: 1,
      text: 'Nudeln mit Pesto',
      // Only what is usable is kept: no zero, nothing implausible.
      typed: { kcal: 600, proteinG: 25, carbsG: 0, fatG: 99_999 },
    });
    expect((await d.aiQueue.get(id))!.typed).toEqual({ kcal: 600, proteinG: 25 });
    await processQueue(d);
    expect(JSON.parse(typedOf(0)!)).toEqual({ kcal: 600, proteinG: 25 });
    // ↻ in the review sends them again.
    await reanalyze(d, id, 'Nudeln mit Pesto und Parmesan');
    expect(JSON.parse(typedOf(1)!)).toEqual({ kcal: 600, proteinG: 25 });
    // Without typed values the field is not sent at all.
    server(analysis('Brot', 60));
    const plain = await enqueueDescription(d, { date: '2026-10-07', meal: 1, text: 'Brot' });
    expect((await d.aiQueue.get(plain))!.typed).toBeUndefined();
  });

  describe('the meal of the day an analysis goes to', () => {
    const DATE = '2026-10-07';
    const offline = () =>
      vi.stubGlobal('fetch', async () => {
        throw new TypeError('Failed to fetch');
      });
    const record = (d: UserDb, id: string, name: string, slot: number, eatenAt: number) =>
      saveRecord(d, 'diaryMeals', { id, date: DATE, name, slot, eatenAt, timeEdited: false, bolus: null });
    /** Queues a photo while offline, so that it waits. */
    async function waiting(d: UserDb, dm?: string, meal = 0) {
      offline();
      const id = await enqueuePhotos(d, { date: DATE, meal, dm, text: '' }, [jpeg()]);
      await processQueue(d);
      return id;
    }

    it('logs an item of the older app version into its index, without a record', async () => {
      const d = db();
      server(analysis('Nudeln', 250));
      await d.aiQueue.add({
        date: DATE,
        meal: 2,
        text: 'Nudeln',
        textOnly: true,
        status: 'pending',
        deferred: true,
        createdAt: 1,
      });
      await processQueue(d);
      expect((await d.foodEntries.toArray())[0]).toMatchObject({ meal: 2, diaryMealId: null });
      expect(await d.diaryMeals.count()).toBe(0);
      expect((await readDay(d, DATE)).map((m) => m.id)).toEqual([`dm:${DATE}:2`]);
    });

    it('shows an item of the older app version in the meal of its index', async () => {
      const d = db();
      await record(d, 'lunch', 'Mittag', 1, 1000);
      await d.aiQueue.add({ date: DATE, meal: 1, text: '', status: 'pending', createdAt: 2000 });
      const [meal] = await readDay(d, DATE);
      expect(meal).toMatchObject({ id: 'lunch', entries: [] });
      expect(meal!.pending).toHaveLength(1);
    });

    it('fixes a new meal when queued and writes it with the entries, however late', async () => {
      const d = db();
      const id = await waiting(d, 'new');
      const item = (await d.aiQueue.get(id))!;
      const mealId = item.diaryMealId!;
      expect(item).not.toHaveProperty('dm');
      expect(item.newMeal).toMatchObject({ name: 'Frühstück', slot: 0 });
      const { eatenAt } = item.newMeal!;
      // Waiting: a meal to see, but nothing written.
      expect(await readDay(d, DATE)).toMatchObject([
        { id: mealId, name: 'Frühstück', eatenAt, virtual: true, entries: [] },
      ]);
      expect(await d.diaryMeals.count()).toBe(0);
      expect(await d.outbox.count()).toBe(0);

      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 5 * 3_600_000 });
      try {
        server(analysis('Nudeln', 250));
        await processQueue(d);
      } finally {
        vi.useRealTimers();
      }
      expect(await d.diaryMeals.get(mealId)).toMatchObject({ name: 'Frühstück', eatenAt, slot: 0 });
      expect((await d.foodEntries.toArray())[0]).toMatchObject({ meal: 0, diaryMealId: mealId });
      expect(await readDay(d, DATE)).toMatchObject([{ id: mealId, virtual: false, pending: [] }]);
    });

    it('writes no meal when the entries of the analysis cannot be written', async () => {
      const d = db();
      const id = await waiting(d, 'new');
      server({ ...analysis('Kaputt', 1), items: [{ ...analysis('Kaputt', 1).items[0]!, grams: 1e9 }] });
      await processQueue(d);
      expect((await d.aiQueue.get(id))!.status).toBe('failed');
      expect(await d.diaryMeals.count()).toBe(0);
      expect(await d.foodEntries.count()).toBe(0);
      // Its row stays in the meal it was queued for.
      expect((await readDay(d, DATE))[0]!.pending).toHaveLength(1);
    });

    it('logs once when the queue runs twice at the same time', async () => {
      const d = db();
      await waiting(d, 'new');
      server(analysis('Nudeln', 250));
      await Promise.all([processQueue(d), processQueue(d)]);
      await processQueue(d);
      expect(await d.foodEntries.count()).toBe(1);
      expect(await d.diaryMeals.count()).toBe(1);
    });

    it('lands in the meal picked when two meals share an index', async () => {
      const d = db();
      await record(d, 'first', 'Kuchen', 3, 1000);
      await record(d, 'second', 'Eis', 3, 2000);
      const id = await waiting(d, 'first', 3);
      const day = await readDay(d, DATE);
      expect(day.find((m) => m.id === 'first')!.pending.map((i) => i.localId)).toEqual([id]);
      expect(day.find((m) => m.id === 'second')).toBeUndefined();

      server(analysis('Torte', 120));
      await processQueue(d);
      expect((await d.foodEntries.toArray())[0]).toMatchObject({ meal: 3, diaryMealId: 'first' });
      expect((await readDay(d, DATE)).map((m) => m.id)).toEqual(['first']);
    });

    it('keeps the meal picked in the review through a new analysis', async () => {
      const d = db();
      await record(d, 'first', 'Kuchen', 3, 1000);
      await record(d, 'second', 'Eis', 3, 2000);
      server(analysis('Torte', 120), analysis('Torte', 200));
      const id = await enqueuePhotos(d, { date: DATE, meal: 3, dm: 'first', text: '' }, [jpeg()]);
      await processQueue(d);
      const review = (await d.aiQueue.get(id))!;
      await d.aiQueue.update(id, { draft: { ...draftFromResult(review), diaryMealId: 'second' } });

      await reanalyze(d, id, 'größer');
      const item = (await d.aiQueue.get(id))!;
      expect(item.draft).toMatchObject({ diaryMealId: 'second', meal: 3 });
      expect(item.draft!.rows[0]!.grams).toBe(200);
      const items = [{ food: food('bls:Torte', 'Torte', 300), grams: 200 }];
      const { meal, diaryMealId } = item.draft!;
      await logReview(d, { item, name: 'Torte', items, meal, diaryMealId, savedMealId: null });
      expect((await d.foodEntries.toArray())[0]).toMatchObject({ meal: 3, diaryMealId: 'second' });
    });

    it('logs a deferred analysis into the meal its review picked', async () => {
      const d = db();
      await record(d, 'first', 'Kuchen', 3, 1000);
      await record(d, 'second', 'Eis', 3, 2000);
      server(analysis('Torte', 120));
      const id = await enqueuePhotos(d, { date: DATE, meal: 3, dm: 'first', text: '' }, [jpeg()]);
      await processQueue(d);
      const review = (await d.aiQueue.get(id))!;
      await d.aiQueue.update(id, {
        deferred: true,
        draft: { ...draftFromResult(review), diaryMealId: 'second' },
      });
      await processQueue(d);
      expect((await d.foodEntries.toArray())[0]).toMatchObject({ meal: 3, diaryMealId: 'second' });
    });

    it('leaves no meal behind when the analysis is discarded', async () => {
      const d = db();
      const id = await waiting(d, 'new');
      await discardQueueItem(d, id);
      expect(await d.diaryMeals.count()).toBe(0);
      expect(await d.outbox.count()).toBe(0);
      expect(await readDay(d, DATE)).toEqual([]);
    });

    it('lets the next analysis join the meal and the first to log write it', async () => {
      const d = db();
      const first = await waiting(d, 'new');
      const queued = (await d.aiQueue.get(first))!;
      const mealId = queued.diaryMealId!;
      // The "+" of the tab bar finds the meal of the waiting photo, the sums do not know it.
      const now = queued.createdAt + 60_000;
      expect(
        logTargetFor({ shownDate: DATE, today: DATE, now, entries: [], pending: [queued] }),
      ).toMatchObject({ dm: mealId, meal: 0 });
      const second = await waiting(d, mealId);
      expect((await d.aiQueue.get(second))!.newMeal).toEqual(queued.newMeal);
      const [meal] = await readDay(d, DATE);
      expect(meal!.pending.map((i) => i.localId)).toEqual([first, second]);
      expect(await readNextMeal(d, DATE)).toEqual({ name: 'Mittagessen', slot: 1 });

      await discardQueueItem(d, first);
      server(analysis('Nudeln', 250));
      await d.aiQueue.update(second, { deferred: true });
      await processQueue(d);
      expect(await d.diaryMeals.get(mealId)).toMatchObject({
        name: 'Frühstück',
        eatenAt: queued.newMeal!.eatenAt,
      });
    });

    it('writes the meal of a waiting analysis with an entry logged into it first', async () => {
      const d = db();
      const id = await waiting(d, 'new');
      const queued = (await d.aiQueue.get(id))!;
      const target = await prepareMealTarget(d, { date: DATE, meal: 0, dm: queued.diaryMealId! });
      await logItems(d, [item('Apfel', 50)], target);
      expect(await d.diaryMeals.get(queued.diaryMealId!)).toMatchObject({
        name: 'Frühstück',
        eatenAt: queued.newMeal!.eatenAt,
        slot: 0,
      });
      const [meal] = await readDay(d, DATE);
      expect(meal).toMatchObject({ virtual: false });
      expect(meal!.entries).toHaveLength(1);
      expect(meal!.pending).toHaveLength(1);
    });

    it('writes the meal of a waiting analysis when an entry is moved into it', async () => {
      const d = db();
      await waiting(d, 'new');
      const [id] = await logItems(d, [item('Apfel', 50)], { date: DATE, meal: 2 });
      const target = (await readDay(d, DATE)).find((m) => m.pending.length > 0)!;
      await moveEntriesToDiaryMeal(d, [id!], target);
      expect(await d.diaryMeals.get(target.id)).toMatchObject({ name: 'Frühstück', slot: 0 });
      expect(await d.foodEntries.get(id!)).toMatchObject({ meal: 0, diaryMealId: target.id });
    });

    it('holds the new meal of an open review without showing it in the diary', async () => {
      const d = db();
      server(analysis('Nudeln', 250));
      const id = await enqueuePhotos(d, { date: DATE, meal: 0, dm: 'new', text: '' }, [jpeg()]);
      await processQueue(d);
      const item = (await d.aiQueue.get(id))!;
      const mealId = item.diaryMealId!;
      expect(await readDay(d, DATE)).toEqual([]);
      const choice = await readMealChoice(d, { date: DATE, meal: 0, dm: mealId });
      expect(choice.current).toMatchObject({ id: mealId, name: 'Frühstück' });
      expect(choice.next.name).toBe('Mittagessen');

      // Another meal picked in the review: the one the analysis began is never written.
      await record(d, 'lunch', 'Mittag', 1, 1000);
      const items = [{ food: food('bls:Nudeln', 'Nudeln', 150), grams: 250 }];
      await logReview(d, { item, name: 'Nudeln', items, meal: 1, diaryMealId: 'lunch', savedMealId: null });
      expect(await d.diaryMeals.get(mealId)).toBeUndefined();
      expect((await d.foodEntries.toArray())[0]).toMatchObject({ meal: 1, diaryMealId: 'lunch' });
    });

    it('queues a description for the meal picked', async () => {
      const d = db();
      offline();
      const id = await enqueueDescription(d, { date: DATE, meal: 0, dm: 'new', text: 'Döner' });
      expect(await d.aiQueue.get(id)).toMatchObject({ textOnly: true, newMeal: { name: 'Frühstück' } });
    });
  });

  it('treats a timeout as a failure to repeat by hand, not as offline', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const d = db();
      vi.stubGlobal(
        'fetch',
        vi.fn((_: string, init?: RequestInit) => {
          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
          });
        }),
      );
      const id = await enqueuePhotos(d, { date: '2026-10-07', meal: 1, text: '' }, [jpeg()]);
      const run = processQueue(d);
      await vi.waitFor(async () => expect((await d.aiQueue.get(id))!.status).toBe('analyzing'));
      await vi.advanceTimersByTimeAsync(120_001);
      await run;
      const item = (await d.aiQueue.get(id))!;
      expect(item.status).toBe('failed');
      expect(item.error).toMatch(/zu lange/);
      expect(item.deferred).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('photos', () => {
  const blob = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], { type: 'image/jpeg' });

  it('stores photos as bytes and reads legacy Blob records', async () => {
    const d = db();
    const id = await storePhoto(d, blob());
    const p = (await d.photos.get(id))!;
    expect(isArrayBuffer(p.bytes)).toBe(true);
    expect(p).toMatchObject({ type: 'image/jpeg', uploaded: 0 });
    expect(p.blob).toBeUndefined();
    expect(await bytesOf(photoBlob(p))).toEqual([0xff, 0xd8, 0xff, 1, 2, 3]);
    // Records written by older app versions hold a Blob.
    await d.photos.put({
      id: 'old',
      blob: legacyBlob([0xff, 0xd8, 0xff, 1, 2, 3]),
      uploaded: 1,
      createdAt: 1,
    });
    expect(await bytesOf(await loadPhoto(d, 'old', async () => new Response(null, { status: 500 })))).toEqual(
      [0xff, 0xd8, 0xff, 1, 2, 3],
    );
    // Uploads send the bytes with their type.
    let sent: { type: string | null; body: unknown } | null = null;
    await uploadPendingPhotos(d, async (_path, init) => {
      sent = { type: new Headers(init?.headers).get('content-type'), body: init?.body };
      return new Response(null, { status: 200 });
    });
    expect(sent!.type).toBe('image/jpeg');
    expect(isArrayBuffer(sent!.body)).toBe(true);
  });

  it('uploads pending photos once and survives permanent server refusals', async () => {
    const d = db();
    const a = await storePhoto(d, blob());
    const b = await storePhoto(d, blob());
    const calls: string[] = [];
    const fetchFn = async (path: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${path}`);
      return new Response(null, { status: path.endsWith(b) ? 415 : 200 });
    };
    expect(await uploadPendingPhotos(d, fetchFn)).toEqual({ uploaded: 1, error: null });
    expect(await uploadPendingPhotos(d, fetchFn)).toEqual({ uploaded: 0, error: null });
    expect(calls).toHaveLength(2);
    expect((await d.photos.get(a))!.uploaded).toBe(1);
    expect((await d.photos.get(b))!.uploaded).toBe(PHOTO_REJECTED);
    expect(await countRejectedPhotos(d)).toBe(1);
  });

  it('keeps photos queued while offline and reports the first failure after trying all', async () => {
    const d = db();
    const a = await storePhoto(d, blob());
    const b = await storePhoto(d, blob());
    const c = await storePhoto(d, blob());
    const result = await uploadPendingPhotos(d, async (path) => {
      if (path.endsWith(a)) throw new TypeError('Failed to fetch');
      if (path.endsWith(b)) return new Response(null, { status: 429 });
      return new Response(null, { status: 200 });
    });
    expect(result.uploaded).toBe(1);
    expect(result.error).toBeInstanceOf(TypeError);
    expect((await d.photos.get(a))!.uploaded).toBe(0);
    expect((await d.photos.get(b))!.uploaded).toBe(0);
    expect((await d.photos.get(c))!.uploaded).toBe(1);
  });

  it('downloads a photo from another device once and caches it', async () => {
    const d = db();
    let gets = 0;
    const fetchFn = async () => {
      gets++;
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 1]), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      });
    };
    // (jsdom and Node have different Blob classes, so compare the content instead of instanceof)
    expect(await loadPhoto(d, 'remote-1', fetchFn)).toMatchObject({ size: 4, type: 'image/jpeg' });
    expect(await loadPhoto(d, 'remote-1', fetchFn)).toMatchObject({ size: 4 });
    expect(gets).toBe(1);
    expect(isArrayBuffer((await d.photos.get('remote-1'))!.bytes)).toBe(true);
    expect(await loadPhoto(d, 'gone', async () => new Response(null, { status: 404 }))).toBeNull();
  });
});

describe('into parameter', () => {
  it('parses only well-formed targets', () => {
    expect(parseInto('meal:abc-123')).toEqual({ kind: 'meal', mealId: 'abc-123' });
    expect(parseInto('ai:7')).toEqual({ kind: 'ai', localId: 7 });
    expect(parseInto('ai:x')).toBeNull();
    expect(parseInto('meal:<script>')).toBeNull();
    expect(formatInto({ kind: 'ai', localId: 3 })).toBe('ai:3');
    // A diary group being edited (its day travels in the `date` search param).
    expect(parseInto('group:0199c3a0-7f1e-7abc-8def-0123456789ab')).toEqual({
      kind: 'group',
      groupId: '0199c3a0-7f1e-7abc-8def-0123456789ab',
    });
    expect(parseInto('group:')).toBeNull();
    expect(formatInto({ kind: 'group', groupId: 'g1' })).toBe('group:g1');
  });

  it('returns to the screen that opened the search', () => {
    const moves: number[] = [];
    const history = { location: { state: { __TSR_index: 4 } }, go: (n: number) => moves.push(n) };
    rememberIntoStart(history);
    history.location.state.__TSR_index = 7;
    let fallback = 0;
    returnFromInto(history, () => fallback++);
    expect(moves).toEqual([-3]);
    returnFromInto(history, () => fallback++);
    expect(fallback).toBe(1);
  });
});

describe('a saved meal as ingredients (food search with a target)', () => {
  it('appends all ingredients to the draft of another meal, false when the meal is gone', async () => {
    const d = db();
    await saveRecord(d, 'meals', {
      id: 'm1',
      name: 'Bowl',
      items: [item('Reis', 130)],
      photoId: null,
      cookedGrams: null,
    });
    expect(await addItemsToMealDraft(d, 'm1', [item('Huhn', 110), item('Mais', 90)])).toBe(true);
    expect((await readMealDraft(d, 'm1'))!.items.map((i) => i.name)).toEqual(['Reis', 'Huhn', 'Mais']);
    // The saved meal itself stays until the editor saves.
    expect((await d.meals.get('m1'))!.items).toHaveLength(1);
    expect(await addItemsToMealDraft(d, 'gone', [item('Huhn', 110)])).toBe(false);
  });
});

describe('"Neues Meal": a meal from scratch', () => {
  it('starts as a draft only, takes ingredients and creates the record on saving', async () => {
    const d = db();
    const id = await startNewMeal(d);
    expect(await d.meals.get(id)).toBeUndefined();
    expect(await readMealDraft(d, id)).toMatchObject({ name: '', items: [], isNew: true });
    expect(await addItemToMealDraft(d, id, item('Hafer', 370))).toBe(true);
    const draft = { ...(await readMealDraft(d, id))!, name: ' Oats ' };
    // Without a name it cannot be saved.
    await expect(saveMealDraft(d, { ...draft, name: '' })).rejects.toThrow();
    expect(await saveMealDraft(d, draft)).toBeTruthy();
    expect(await d.meals.get(id)).toMatchObject({ name: 'Oats', deleted: false, cookedGrams: null });
    expect((await d.meals.get(id))!.items.map((i) => i.name)).toEqual(['Hafer']);
    expect(await readMealDraft(d, id)).toBeNull();
  });

  it('refuses an empty new meal, and a deleted existing meal stays gone', async () => {
    const d = db();
    const id = await startNewMeal(d);
    await expect(saveMealDraft(d, (await readMealDraft(d, id))!)).rejects.toThrow();
    await saveRecord(d, 'meals', {
      id: 'm1',
      name: 'Alt',
      items: [item('A', 1)],
      photoId: null,
      cookedGrams: null,
    });
    await d.meals.update('m1', { deleted: true });
    expect(
      await saveMealDraft(d, { mealId: 'm1', name: 'Alt', items: [item('A', 1)], photo: 'keep' }),
    ).toBeNull();
    expect(await addItemToMealDraft(d, 'm1', item('B', 1))).toBe(false);
  });
});
