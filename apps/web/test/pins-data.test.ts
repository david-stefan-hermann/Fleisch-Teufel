import { uuidv7, type Food } from '@ft/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CLIPBOARD_KEY,
  copyActivityToClipboard,
  copyFoodToClipboard,
  copyItemToClipboard,
  copySavedMealToClipboard,
  copySavedTrainingToClipboard,
  copySportToClipboard,
  ENRICH_TIMEOUT_MS,
  per100Amount,
  readClipboard,
} from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { logTrainings, saveTraining } from '@/db/entries';
import { LOCAL_PHOTO_GRACE_MS, pruneLocalPhotos } from '@/db/photos';
import { readTrainingDraft, saveTrainingDraft, trainingDraftKey } from '@/db/trainingDraft';
import { deleteRecord, patchRecord } from '@/db/write';

const db = () => new UserDb(`pd-${uuidv7()}`);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const hafer: Food = {
  id: 'bls:C1',
  source: 'bls',
  sourceId: 'C1',
  name: 'Haferflocken',
  nameEn: null,
  brand: null,
  group: null,
  unit: 'g',
  nutrients: { ENERCC: 370 },
  portions: [],
};
const run = {
  typeKey: 'running',
  typeName: 'Laufen',
  minutes: 30,
  intensity: 'moderate',
  note: null,
} as const;
const running = { met: { light: 6, moderate: 8, vigorous: 11 } };

describe('copying from lists', () => {
  it('copies a food at an amount as one entry', async () => {
    const d = db();
    const clip = await copyFoodToClipboard(d, hafer, { portionLabel: 'EL', portionGrams: 10, quantity: 3 });
    expect(clip).toMatchObject({ kind: 'entry', name: 'Haferflocken', mealId: null, photoIds: null });
    expect(clip.items[0]).toMatchObject({
      foodId: 'bls:C1',
      source: 'bls',
      grams: 30,
      quantity: 3,
      nutrients: { ENERCC: 111 },
    });
    expect(await readClipboard(d)).toMatchObject({ kind: 'entry' });
    const per100 = await copyFoodToClipboard(d, hafer, per100Amount(hafer));
    expect(per100.items[0]).toMatchObject({ grams: 100, portionLabel: '100 g', nutrients: { ENERCC: 370 } });
  });

  it('replaces a BLS food by its full values while the copy is still there', async () => {
    const d = db();
    const full = { ...hafer, nutrients: { ENERCC: 372, PROT625: 13 } };
    const clip = await copyFoodToClipboard(d, hafer, per100Amount(hafer), async () => full);
    await clip.enriched;
    expect((await readClipboard(d))!).toMatchObject({
      copiedAt: clip.copiedAt,
      items: [{ nutrients: { PROT625: 13 } }],
    });

    // Something else copied meanwhile, even in the same millisecond (CI once): the late values never
    // overwrite it.
    vi.spyOn(Date, 'now').mockReturnValue(clip.copiedAt + 1);
    let release!: (f: Food) => void;
    const late = await copyFoodToClipboard(
      d,
      hafer,
      per100Amount(hafer),
      () => new Promise((r) => (release = r)),
    );
    await copyItemToClipboard(d, { ...late.items[0]!, name: 'Anderes' });
    release(full);
    await late.enriched;
    expect((await readClipboard(d))!.name).toBe('Anderes');
  });

  it('gives up waiting for the full values after the timeout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const d = db();
    const clip = await copyFoodToClipboard(d, hafer, per100Amount(hafer), () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(ENRICH_TIMEOUT_MS);
    await clip.enriched;
    expect((await d.kv.get(CLIPBOARD_KEY))!.value).toMatchObject({ items: [{ nutrients: { ENERCC: 370 } }] });
  });

  it('copies an ingredient and a saved meal', async () => {
    const d = db();
    const item = (await copyFoodToClipboard(d, hafer, per100Amount(hafer))).items[0]!;
    const ing = await copyItemToClipboard(d, { ...item, note: 'x' } as never);
    expect(ing.items[0]).not.toHaveProperty('note');
    const meal = await copySavedMealToClipboard(d, { id: 'm1', name: 'Bowl', items: [item], photoId: 'ph1' });
    expect(meal).toMatchObject({
      kind: 'group',
      name: 'Bowl',
      mealId: 'm1',
      photoIds: ['ph1'],
      groupName: null,
    });
    expect(
      (await copySavedMealToClipboard(d, { id: 'm2', name: 'B', items: [item], photoId: null })).photoIds,
      // No photo list: logged like the meal itself (its photo of that moment, an empty list without one).
    ).toBeNull();
  });

  it('copies a sport, an activity and a saved training as trainings', async () => {
    const d = db();
    const sport = await copySportToClipboard(
      d,
      { typeKey: 'running', name: 'Laufen', type: running, minutes: 30, intensity: 'vigorous' },
      80,
    );
    expect(sport).toMatchObject({ kind: 'training', name: 'Laufen' });
    expect(sport.parts).toEqual([
      {
        typeKey: 'running',
        name: 'Laufen',
        minutes: 30,
        intensity: 'vigorous',
        met: 11,
        note: null,
        kcal: 400,
        auto: true,
        templateId: null,
        group: null,
        photoIds: null,
      },
    ]);
    const act = await copyActivityToClipboard(
      d,
      { typeKey: 'running', name: 'Laufen', type: running, minutes: 20, intensity: 'light', note: ' Bahn ' },
      80,
    );
    expect(act.parts[0]).toMatchObject({ minutes: 20, met: 6, note: 'Bahn' });

    const t = {
      id: 't1',
      name: 'Push',
      ...run,
      extraItems: [{ ...run, typeKey: 'yoga', typeName: 'Yoga' }],
      photoId: 'tp' as string | null,
    };
    const two = (await copySavedTrainingToClipboard(
      d,
      t,
      (k) => (k === 'running' || k === 'yoga' ? running : undefined),
      80,
    ))!;
    // Its photo goes along on every part, as with a saved meal; without one no list.
    expect(two.parts.map((p) => [p.typeKey, p.templateId, p.group, p.photoIds])).toEqual([
      ['running', 't1', 't1', ['tp']],
      ['yoga', 't1', 't1', ['tp']],
    ]);
    const bare = await copySavedTrainingToClipboard(d, { ...t, photoId: null }, () => running, 80);
    expect(bare!.parts.map((p) => p.photoIds)).toEqual([null, null]);
    const one = (await copySavedTrainingToClipboard(
      d,
      t,
      (k) => (k === 'running' ? running : undefined),
      80,
    ))!;
    expect(one.parts).toHaveLength(1);
    // One activity left is still a package of the saved training.
    expect(one.parts[0]!.group).toBe('t1');
    expect(await copySavedTrainingToClipboard(d, t, () => undefined, 80)).toBeNull();
  });
});

describe('saved trainings without the editor pin', () => {
  it('drops `pinned` of a draft from an older app version and never writes it', async () => {
    const d = db();
    const id = await saveTraining(d, { name: 'Push', items: [run] });
    await patchRecord(d, 'exerciseTemplates', id, { pinned: true });
    await d.kv.put({
      key: trainingDraftKey(id),
      value: { templateId: id, name: 'Push 2', items: [run], pinned: false },
    });
    const draft = (await readTrainingDraft(d, id))!;
    expect(draft).not.toHaveProperty('pinned');
    // Written before trainings had photos: keeps the saved one.
    expect(draft.photo).toBe('keep');
    expect(await saveTrainingDraft(d, draft)).toBeTruthy();
    expect(await d.exerciseTemplates.get(id)).toMatchObject({ name: 'Push 2', pinned: true });
  });
});

describe('pruneLocalPhotos', () => {
  it('keeps photos a saved training names, also a deleted one', async () => {
    const d = db();
    const old = Date.now() - LOCAL_PHOTO_GRACE_MS - 1000;
    for (const id of ['tp', 'gone'])
      await d.photos.put({ id, bytes: new ArrayBuffer(1), type: 'image/jpeg', uploaded: 1, createdAt: old });
    const t = await saveTraining(d, { name: 'Push', items: [run], photoId: 'tp' });
    await deleteRecord(d, 'exerciseTemplates', t);
    expect(await pruneLocalPhotos(d)).toBe(1);
    expect(await d.photos.get('tp')).toBeTruthy();
    expect(await d.photos.get('gone')).toBeUndefined();
  });

  it('keeps photos only a training entry names, also a deleted one', async () => {
    const d = db();
    const old = Date.now() - LOCAL_PHOTO_GRACE_MS - 1000;
    for (const id of ['live', 'dead', 'gone'])
      await d.photos.put({ id, bytes: new ArrayBuffer(1), type: 'image/jpeg', uploaded: 1, createdAt: old });
    const ids = await logTrainings(
      d,
      '2026-12-01',
      ['live', 'dead'].map((group) => ({
        typeKey: 'running',
        name: 'Laufen',
        minutes: 30,
        intensity: 'moderate' as const,
        met: 8,
        weightKg: 80,
        kcal: 280,
        note: null,
        templateId: 't',
        group,
      })),
    );
    await patchRecord(d, 'exerciseEntries', ids[0]!, { photoIds: ['live'] });
    await patchRecord(d, 'exerciseEntries', ids[1]!, { photoIds: ['dead'], deleted: true });
    expect(await pruneLocalPhotos(d)).toBe(1);
    expect((await d.photos.toCollection().primaryKeys()).sort()).toEqual(['dead', 'live']);
  });
});
