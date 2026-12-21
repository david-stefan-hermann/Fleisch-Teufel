import {
  dayId,
  groupTrainingEntries,
  trainingKcal,
  uuidv7,
  type ExerciseEntry,
  type Intensity,
} from '@ft/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { addDraftPhotos, readDraftPhotos } from '@/db/draftPhotos';
import { logTrainings, saveTraining } from '@/db/entries';
import { groupVersion } from '@/db/groupDraft';
import { adoptTrainingPhotos } from '@/db/groupPhotos';
import { LOCAL_PHOTO_GRACE_MS, pruneLocalPhotos } from '@/db/photos';
import {
  clearTrainingGroupDraft,
  draftFromTrainingEntries,
  isTrainingGroupDirty,
  isTrainingGroupDraftStale,
  itemKcal,
  readTrainingGroupDraft,
  saveTrainingGroupAsTraining,
  saveTrainingGroupDraft,
  trainingGroupDraftPhotosKey,
  trainingGroupEntries,
  writeTrainingGroupDraft,
  type TrainingGroupDraft,
  type TrainingGroupDraftItem,
} from '@/db/trainingGroupDraft';
import { copiesOf, copyTrainingToClipboard } from '@/db/clipboard';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import { removeTrainingsWithUndo } from '@/features/diary/ExerciseCard';
import { entryTypeOption } from '@/features/exercise/training';

/*
 * Data of a logged training package (plan "trainingspaket-seite", block 3): the draft, saving it
 * with the weight of the package's day, deleting it with undo and saving it as a training.
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
const undos: (() => void)[] = [];
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: (_m: string, action: () => void) => {
      undos.push(action);
      return 0;
    },
    dismiss: () => 0,
  });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

let db: UserDb;
beforeEach(() => {
  db = new UserDb(`tgd-${uuidv7()}`);
  undos.length = 0;
});

const DAY = '2026-11-05';
const RUN = { light: 7, moderate: 9.8, vigorous: 11.8 }; // running
const STRETCH = 2.3;

const weigh = (date: string, kg: number) =>
  saveRecord(db, 'weightEntries', { id: dayId.weight(date), date, kg });

function activity(
  typeKey: string,
  name: string,
  met: number,
  weightKg: number,
  minutes: number,
  opts: { intensity?: Intensity; kcal?: number; note?: string } = {},
) {
  return {
    typeKey,
    name,
    minutes,
    intensity: opts.intensity ?? ('moderate' as Intensity),
    met,
    weightKg,
    kcal: opts.kcal ?? trainingKcal(met, weightKg, minutes),
    note: opts.note ?? null,
  };
}

/** Logs a package of running 30 min, stretching 15 min (and optionally more) from a saved training. */
async function logPackage(weightKg = 80, extra: ReturnType<typeof activity>[] = []) {
  const templateId = await saveTraining(db, {
    name: 'Gym-Besuch',
    items: [
      { typeKey: 'running', typeName: 'Laufen / Joggen', minutes: 30, intensity: 'moderate', note: null },
      { typeKey: 'stretching', typeName: 'Dehnen', minutes: 15, intensity: 'moderate', note: null },
    ],
  });
  const rows = [
    activity('running', 'Laufen / Joggen', RUN.moderate, weightKg, 30),
    activity('stretching', 'Dehnen', STRETCH, weightKg, 15),
    ...extra,
  ].map((r) => ({ ...r, templateId, group: templateId }));
  const ids = await logTrainings(db, DAY, rows);
  const entries = await trainingGroupEntries(db, (await db.exerciseEntries.get(ids[0]!))!.groupId!, DAY);
  return { templateId, ids, entries, groupId: entries[0]!.groupId! };
}

const jpeg = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
/** The photo list of every entry of the package. */
const listsOf = async (groupId: string) =>
  (await trainingGroupEntries(db, groupId, DAY)).map((e) => e.photoIds);
const draftNow = async (groupId: string) =>
  draftFromTrainingEntries(await trainingGroupEntries(db, groupId, DAY));

const get = async (id: string) => (await db.exerciseEntries.get(id))!;
const withItem = (
  draft: TrainingGroupDraft,
  index: number,
  change: Partial<TrainingGroupDraftItem>,
): TrainingGroupDraft => ({
  ...draft,
  items: draft.items.map((i, n) => (n === index ? { ...i, ...change } : i)),
});

describe('draft from entries', () => {
  it('takes the entries in order with their stored values and recognises typed kcal', async () => {
    const { entries, groupId } = await logPackage(80, [
      activity('cycling', 'Radfahren', 7.5, 80, 40, { kcal: 512 }),
    ]);
    const draft = draftFromTrainingEntries(entries);
    expect(draft.groupId).toBe(groupId);
    expect(draft.date).toBe(DAY);
    expect(draft.baseUpdatedAt).toBe(groupVersion(entries));
    expect(draft.items.map((i) => i.name)).toEqual(['Laufen / Joggen', 'Dehnen', 'Radfahren']);
    expect(draft.items[0]).toMatchObject({
      entryId: entries[0]!.id,
      minutes: 30,
      intensity: 'moderate',
      met: RUN.moderate,
      own: null,
      note: '',
      stored: { minutes: 30, intensity: 'moderate', met: RUN.moderate, weightKg: 80, kcal: entries[0]!.kcal },
    });
    expect(draft.items[2]!.own).toBe(512);
    expect(isTrainingGroupDirty(draft, entries, 'Paket')).toBe(false);
  });

  it('reads only live non-steps entries of the group on its day', async () => {
    const { ids, groupId } = await logPackage();
    await deleteRecord(db, 'exerciseEntries', ids[1]!);
    expect((await trainingGroupEntries(db, groupId, DAY)).map((e) => e.id)).toEqual([ids[0]]);
    expect(await trainingGroupEntries(db, groupId, '2026-11-06')).toEqual([]);
  });

  it('keeps the draft in kv per package', async () => {
    const { entries, groupId } = await logPackage();
    const draft = withItem(draftFromTrainingEntries(entries), 0, { minutes: 45 });
    await writeTrainingGroupDraft(db, draft);
    expect(await readTrainingGroupDraft(db, groupId)).toEqual(draft);
    await clearTrainingGroupDraft(db, groupId);
    expect(await readTrainingGroupDraft(db, groupId)).toBeNull();
  });
});

describe('stale and dirty', () => {
  it('an untouched draft is stale but not dirty after a foreign change of the order (the page drops it)', async () => {
    const { ids, entries, groupId } = await logPackage();
    const draft = draftFromTrainingEntries(entries);
    await patchRecord(db, 'exerciseEntries', ids[0]!, { loggedAt: entries[0]!.loggedAt - 10 });
    const now = await trainingGroupEntries(db, groupId, DAY);
    expect(isTrainingGroupDraftStale(draft, now)).toBe(true);
    expect(isTrainingGroupDirty(draft, now, 'Paket')).toBe(false);
  });

  it('a changed draft against a foreign change is a conflict', async () => {
    const { ids, entries, groupId } = await logPackage();
    const draft = withItem(draftFromTrainingEntries(entries), 1, { note: 'Hüfte' });
    expect(isTrainingGroupDirty(draft, entries, 'Paket')).toBe(true);
    expect(isTrainingGroupDraftStale(draft, entries)).toBe(false);
    await patchRecord(db, 'exerciseEntries', ids[0]!, { minutes: 50 });
    const now = await trainingGroupEntries(db, groupId, DAY);
    expect(isTrainingGroupDraftStale(draft, now) && isTrainingGroupDirty(draft, now, 'Paket')).toBe(true);
  });

  it('an entry deleted elsewhere moves the version', async () => {
    const { ids, entries, groupId } = await logPackage();
    const draft = draftFromTrainingEntries(entries);
    await deleteRecord(db, 'exerciseEntries', ids[1]!);
    expect(isTrainingGroupDraftStale(draft, await trainingGroupEntries(db, groupId, DAY))).toBe(true);
  });

  it('a note with only spaces is no change', async () => {
    const { entries } = await logPackage();
    expect(
      isTrainingGroupDirty(withItem(draftFromTrainingEntries(entries), 0, { note: '  ' }), entries, 'Paket'),
    ).toBe(false);
  });
});

describe('itemKcal', () => {
  const stored = {
    minutes: 30,
    intensity: 'moderate' as Intensity,
    met: RUN.moderate,
    weightKg: 80,
    kcal: 345,
  };
  it('typed, kept, recomputed', () => {
    const base = { minutes: 30, intensity: 'moderate' as Intensity, met: RUN.moderate, stored, own: null };
    // Stored 345 is not the computed value for 80 kg: a typed value reset keeps the stored MET and weight.
    expect(itemKcal(base, 70)).toBe(trainingKcal(RUN.moderate, 80, 30));
    const auto = { ...base, stored: { ...stored, kcal: trainingKcal(RUN.moderate, 80, 30) } };
    expect(itemKcal(auto, 70)).toBe(trainingKcal(RUN.moderate, 80, 30));
    expect(itemKcal({ ...auto, minutes: 40 }, 70)).toBe(trainingKcal(RUN.moderate, 70, 40));
    expect(itemKcal({ ...auto, minutes: 40, own: 400.4 }, 70)).toBe(400);
    expect(itemKcal({ ...auto, stored: null, minutes: null }, 70)).toBe(0);
  });
});

describe('saveTrainingGroupDraft', () => {
  it('writes only changed entries and drops the draft', async () => {
    const { ids, entries, groupId } = await logPackage(80, [activity('cycling', 'Radfahren', 7.5, 80, 40)]);
    const before = await Promise.all(ids.map(get));
    let draft = draftFromTrainingEntries(entries);
    draft = withItem(draft, 1, { note: ' Hüfte ' });
    await writeTrainingGroupDraft(db, draft);
    const outbox = await db.outbox.count();
    expect(await saveTrainingGroupDraft(db, draft)).toBe(true);
    const after = await Promise.all(ids.map(get));
    expect(after[0]!.updatedAt).toBe(before[0]!.updatedAt);
    expect(after[2]!.updatedAt).toBe(before[2]!.updatedAt);
    expect(after[1]).toMatchObject({ note: 'Hüfte', weightKg: 80, kcal: before[1]!.kcal, met: STRETCH });
    expect(after[1]!.updatedAt).toBeGreaterThan(before[1]!.updatedAt);
    expect(await db.outbox.count()).toBeGreaterThanOrEqual(outbox);
    expect(await readTrainingGroupDraft(db, groupId)).toBeNull();
  });

  it('an unchanged draft writes nothing (no drift with a newer weight)', async () => {
    const { ids, entries } = await logPackage(80);
    await weigh(DAY, 70);
    const before = await Promise.all(ids.map(get));
    expect(await saveTrainingGroupDraft(db, draftFromTrainingEntries(entries))).toBe(true);
    expect(await Promise.all(ids.map(get))).toEqual(before);
  });

  it('a note only change keeps weightKg and kcal even when the day has another weight now', async () => {
    const { ids, entries } = await logPackage(80);
    await weigh(DAY, 70);
    await saveTrainingGroupDraft(db, withItem(draftFromTrainingEntries(entries), 0, { note: 'Intervalle' }));
    expect(await get(ids[0]!)).toMatchObject({
      note: 'Intervalle',
      weightKg: 80,
      kcal: trainingKcal(RUN.moderate, 80, 30),
    });
  });

  it('a changed intensity takes the new MET and the weight of the day', async () => {
    const { ids, entries } = await logPackage(80);
    await weigh(DAY, 72);
    const draft = withItem(draftFromTrainingEntries(entries), 0, {
      intensity: 'vigorous',
      met: RUN.vigorous,
    });
    await saveTrainingGroupDraft(db, draft);
    expect(await get(ids[0]!)).toMatchObject({
      intensity: 'vigorous',
      met: RUN.vigorous,
      weightKg: 72,
      kcal: trainingKcal(RUN.vigorous, 72, 30),
    });
  });

  describe('a changed duration computes with the weight of the package day', () => {
    const save = async () => {
      const { ids, entries } = await logPackage(80);
      return { ids, entries };
    };
    const changeAndSave = async (entries: ExerciseEntry[]) =>
      saveTrainingGroupDraft(db, withItem(draftFromTrainingEntries(entries), 0, { minutes: 60 }));

    it('a weight logged on that day after the package counts', async () => {
      const { ids, entries } = await save();
      await weigh(DAY, 77);
      await changeAndSave(entries);
      expect(await get(ids[0]!)).toMatchObject({
        minutes: 60,
        weightKg: 77,
        kcal: trainingKcal(RUN.moderate, 77, 60),
      });
    });

    it('with an earlier weighing a later one does not count', async () => {
      const { ids, entries } = await save();
      await weigh('2026-11-01', 81);
      await weigh('2026-11-09', 90);
      await changeAndSave(entries);
      expect(await get(ids[0]!)).toMatchObject({ weightKg: 81, kcal: trainingKcal(RUN.moderate, 81, 60) });
    });

    it('only a later weighing: that one', async () => {
      const { ids, entries } = await save();
      await weigh('2026-11-09', 90);
      await weigh('2026-11-12', 95);
      await changeAndSave(entries);
      expect(await get(ids[0]!)).toMatchObject({ weightKg: 90 });
    });

    it('no weighing at all: the standard 75 kg', async () => {
      const { ids, entries } = await save();
      await changeAndSave(entries);
      expect(await get(ids[0]!)).toMatchObject({ weightKg: 75, kcal: trainingKcal(RUN.moderate, 75, 60) });
    });
  });

  it('typed kcal stay typed when the duration changes', async () => {
    const { ids, entries } = await logPackage(80, [
      activity('cycling', 'Radfahren', 7.5, 80, 40, { kcal: 512 }),
    ]);
    await weigh(DAY, 70);
    const draft = draftFromTrainingEntries(entries);
    expect(draft.items[2]!.own).toBe(512);
    await saveTrainingGroupDraft(db, withItem(draft, 2, { minutes: 60 }));
    expect(await get(ids[2]!)).toMatchObject({ minutes: 60, kcal: 512, weightKg: 70 });
  });

  it('a typed kcal on an unchanged activity writes only the kcal', async () => {
    const { ids, entries } = await logPackage(80);
    await weigh(DAY, 70);
    await saveTrainingGroupDraft(db, withItem(draftFromTrainingEntries(entries), 1, { own: 99 }));
    expect(await get(ids[1]!)).toMatchObject({ kcal: 99, weightKg: 80, minutes: 15 });
  });

  it('a removed activity is deleted', async () => {
    const { ids, entries } = await logPackage(80, [activity('cycling', 'Radfahren', 7.5, 80, 40)]);
    const draft = draftFromTrainingEntries(entries);
    await saveTrainingGroupDraft(db, { ...draft, items: draft.items.filter((_, i) => i !== 1) });
    expect((await get(ids[1]!)).deleted).toBe(true);
    expect((await get(ids[0]!)).deleted).toBe(false);
    expect((await get(ids[2]!)).deleted).toBe(false);
  });

  it('an activity deleted on another device is not revived', async () => {
    const { ids, entries } = await logPackage(80, [activity('cycling', 'Radfahren', 7.5, 80, 40)]);
    const draft = withItem(draftFromTrainingEntries(entries), 1, { minutes: 50 });
    await deleteRecord(db, 'exerciseEntries', ids[1]!);
    const deleted = await get(ids[1]!);
    expect(await saveTrainingGroupDraft(db, draft)).toBe(true);
    expect(await get(ids[1]!)).toEqual(deleted);
  });

  it('false when the package is gone; throws for an empty draft or a missing duration', async () => {
    const { ids, entries } = await logPackage();
    const draft = draftFromTrainingEntries(entries);
    await expect(saveTrainingGroupDraft(db, { ...draft, items: [] })).rejects.toThrow();
    await expect(saveTrainingGroupDraft(db, withItem(draft, 0, { minutes: null }))).rejects.toThrow();
    for (const id of ids) await deleteRecord(db, 'exerciseEntries', id);
    expect(await saveTrainingGroupDraft(db, draft)).toBe(false);
  });

  it('writes nothing when a write throws', async () => {
    const { ids, entries } = await logPackage();
    const before = await Promise.all(ids.map(get));
    let draft = withItem(draftFromTrainingEntries(entries), 0, { minutes: 45 });
    draft = withItem(draft, 1, { own: 99_999 }); // beyond the schema's 20 000
    await writeTrainingGroupDraft(db, draft);
    await expect(saveTrainingGroupDraft(db, draft)).rejects.toThrow();
    expect(await Promise.all(ids.map(get))).toEqual(before);
    expect(await readTrainingGroupDraft(db, draft.groupId)).not.toBeNull();
  });

  it('an added activity joins the package after its last one and keeps the card order', async () => {
    const { entries, groupId, templateId } = await logPackage(80);
    const [later] = await logTrainings(db, DAY, [activity('swimming', 'Schwimmen', 6, 80, 20)]);
    // The single row logged right after the package: its `loggedAt` is the package's last + 1 or more.
    await patchRecord(db, 'exerciseEntries', later!, { loggedAt: entries[1]!.loggedAt + 1 });
    await weigh(DAY, 70);
    const draft = draftFromTrainingEntries(entries);
    const added: TrainingGroupDraftItem = {
      entryId: null,
      typeKey: 'cycling',
      name: 'Radfahren',
      minutes: 20,
      intensity: 'moderate',
      met: 7.5,
      stored: null,
      note: '',
      own: null,
    };
    await saveTrainingGroupDraft(db, { ...draft, items: [...draft.items, added] });
    const pkg = await trainingGroupEntries(db, groupId, DAY);
    expect(pkg.map((e) => e.name)).toEqual(['Laufen / Joggen', 'Dehnen', 'Radfahren']);
    expect(pkg[2]).toMatchObject({ templateId, weightKg: 70, kcal: trainingKcal(7.5, 70, 20), note: null });
    const live = (await db.exerciseEntries.where('date').equals(DAY).toArray()).filter((e) => !e.deleted);
    const rows = groupTrainingEntries(live);
    expect(rows.map((r) => (r.kind === 'group' ? 'pkg' : r.entry.name))).toEqual(['pkg', 'Schwimmen']);
    expect(new Set(live.map((e) => e.loggedAt)).size).toBe(live.length);
  });
});

describe('delete the package with undo', () => {
  it('deletes every activity in one go and undo restores exactly these', async () => {
    const { ids, entries, groupId } = await logPackage();
    const [other] = await logTrainings(db, DAY, [activity('swimming', 'Schwimmen', 6, 80, 20)]);
    await deleteRecord(db, 'exerciseEntries', other!);
    await clearTrainingGroupDraft(db, groupId);
    await removeTrainingsWithUndo(db, entries, '„Gym-Besuch“');
    expect(await trainingGroupEntries(db, groupId, DAY)).toEqual([]);
    expect(undos).toHaveLength(1);
    undos[0]!();
    await vi.waitFor(async () =>
      expect((await trainingGroupEntries(db, groupId, DAY)).map((e) => e.id)).toEqual(ids),
    );
    expect((await get(other!)).deleted).toBe(true);
  });
});

describe('saveTrainingGroupAsTraining', () => {
  it('update of a live training replaces its activities; name, pin and photo stay', async () => {
    const { ids, entries, templateId } = await logPackage(80);
    const photoId = uuidv7();
    await patchRecord(db, 'exerciseTemplates', templateId, { pinned: true, photoId });
    const draft = withItem(draftFromTrainingEntries(entries), 0, { minutes: 45, note: 'Hügel' });
    expect(await saveTrainingGroupAsTraining(db, draft, { mode: 'update', name: 'Egal' })).toBe(templateId);
    const t = (await db.exerciseTemplates.get(templateId))!;
    expect(t).toMatchObject({ name: 'Gym-Besuch', pinned: true, photoId, minutes: 45, note: 'Hügel' });
    expect(t.extraItems).toEqual([
      { typeKey: 'stretching', typeName: 'Dehnen', minutes: 15, intensity: 'moderate', note: null },
    ]);
    expect(await get(ids[0]!)).toMatchObject({ minutes: 45, templateId });
    expect((await get(ids[1]!)).templateId).toBe(templateId);
  });

  it('update of a training deleted meanwhile saves a new one and the entries take its id', async () => {
    const { ids, entries, templateId } = await logPackage(80);
    await deleteRecord(db, 'exerciseTemplates', templateId);
    const id = await saveTrainingGroupAsTraining(db, draftFromTrainingEntries(entries), {
      mode: 'update',
      name: 'Gym-Besuch',
    });
    expect(id).not.toBe(templateId);
    expect((await db.exerciseTemplates.get(templateId))!.deleted).toBe(true);
    expect(await db.exerciseTemplates.get(id!)).toMatchObject({
      name: 'Gym-Besuch',
      deleted: false,
      pinned: null,
    });
    for (const e of ids) expect((await get(e)).templateId).toBe(id);
  });

  it('a new training gets every activity and every entry of the package its id', async () => {
    const { ids, entries, templateId } = await logPackage(80);
    const before = await get(ids[0]!);
    const id = await saveTrainingGroupAsTraining(db, draftFromTrainingEntries(entries), {
      mode: 'new',
      name: ' Abendrunde ',
    });
    expect(id).not.toBe(templateId);
    const t = (await db.exerciseTemplates.get(id!))!;
    expect(t).toMatchObject({ name: 'Abendrunde', typeKey: 'running', photoId: null, pinned: null });
    expect(t.extraItems).toHaveLength(1);
    expect((await db.exerciseTemplates.get(templateId))!.name).toBe('Gym-Besuch');
    const after = await get(ids[0]!);
    expect(after).toEqual({ ...before, templateId: id, updatedAt: after.updatedAt });
    expect((await get(ids[1]!)).templateId).toBe(id);
  });

  it('a new training takes the photo of the package; an update keeps its own, else takes it too', async () => {
    const { ids, entries, templateId } = await logPackage(80);
    for (const id of ids) await patchRecord(db, 'exerciseEntries', id, { photoIds: ['pack'] });
    const draft = async () =>
      draftFromTrainingEntries(await trainingGroupEntries(db, entries[0]!.groupId!, DAY));
    const photoOf = async (id: string | null) => (await db.exerciseTemplates.get(id!))!.photoId;
    await saveTrainingGroupAsTraining(db, await draft(), { mode: 'update', name: '' });
    expect(await photoOf(templateId)).toBe('pack');
    await patchRecord(db, 'exerciseTemplates', templateId, { photoId: 'own' });
    await saveTrainingGroupAsTraining(db, await draft(), { mode: 'update', name: '' });
    expect(await photoOf(templateId)).toBe('own');
    const id = await saveTrainingGroupAsTraining(db, await draft(), { mode: 'new', name: 'Neu' });
    expect(await photoOf(id)).toBe('pack');
    for (const e of ids) expect((await get(e)).photoIds).toEqual(['pack']);
  });

  it('a package without a list takes what it shows as its own on saving; added activities carry the list', async () => {
    const { ids, entries, templateId, groupId } = await logPackage(80);
    await patchRecord(db, 'exerciseTemplates', templateId, { photoId: 'tp' });
    for (const id of ids) await patchRecord(db, 'exerciseEntries', id, { photoIds: null });
    const draft = draftFromTrainingEntries(await trainingGroupEntries(db, groupId, DAY));
    const added: TrainingGroupDraftItem = {
      ...draft.items[1]!,
      entryId: null,
      stored: null,
    };
    await saveTrainingGroupDraft(db, { ...draft, items: [...draft.items, added] });
    const lists = async () => (await trainingGroupEntries(db, groupId, DAY)).map((e) => e.photoIds);
    expect(entries).toHaveLength(2);
    expect(await lists()).toEqual([['tp'], ['tp'], ['tp']]);
    // Another photo of the training later: an activity added now still takes the package's.
    await patchRecord(db, 'exerciseTemplates', templateId, { photoId: 'later' });
    const again = draftFromTrainingEntries(await trainingGroupEntries(db, groupId, DAY));
    await saveTrainingGroupDraft(db, { ...again, items: [...again.items, added] });
    expect(await lists()).toEqual([['tp'], ['tp'], ['tp'], ['tp']]);
  });

  it('added and removed photos land as one list on every entry, added activities too', async () => {
    const { ids, groupId, templateId } = await logPackage(80);
    // One entry with an older list (another device wrote it): saving makes them equal.
    await patchRecord(db, 'exerciseEntries', ids[0]!, { photoIds: ['a', 'b'] });
    await patchRecord(db, 'exerciseEntries', ids[1]!, { photoIds: ['a'] });
    await addDraftPhotos(db, trainingGroupDraftPhotosKey(groupId), [jpeg(), jpeg()]);
    expect(await db.photos.count()).toBe(0);
    const draft = await draftNow(groupId);
    const added = { ...draft.items[1]!, entryId: null, stored: null };
    await saveTrainingGroupDraft(db, { ...draft, items: [...draft.items, added], removedPhotoIds: ['a'] });
    const lists = await listsOf(groupId);
    const stored = (await db.photos.orderBy('id').toArray()).map((p) => p.id);
    expect(stored).toHaveLength(2);
    expect(lists).toEqual(Array(3).fill(['b', ...stored]));
    expect((await db.exerciseTemplates.get(templateId))!.photoId ?? null).toBeNull();
    expect(await readDraftPhotos(db, trainingGroupDraftPhotosKey(groupId))).toEqual([]);
  });

  it('the last photo removed leaves an empty list; only this package changes', async () => {
    const { groupId, templateId, ids } = await logPackage(80);
    for (const id of ids) await patchRecord(db, 'exerciseEntries', id, { photoIds: null });
    await patchRecord(db, 'exerciseTemplates', templateId, { photoId: 'tp' });
    const other = await logTrainings(db, DAY, [
      { ...activity('running', 'Laufen / Joggen', RUN.moderate, 80, 30), templateId, group: 'o' },
    ]);
    const template = await db.exerciseTemplates.get(templateId);
    const entries = await trainingGroupEntries(db, groupId, DAY);
    // The saved training's photo stands in: removing it counts as a change like an own one.
    const draft = { ...draftFromTrainingEntries(entries), removedPhotoIds: ['tp'] };
    expect(isTrainingGroupDirty(draft, entries, 'Gym-Besuch', template)).toBe(true);
    expect(
      isTrainingGroupDirty({ ...draft, removedPhotoIds: ['gone'] }, entries, 'Gym-Besuch', template),
    ).toBe(false);
    await saveTrainingGroupDraft(db, draft);
    expect(await listsOf(groupId)).toEqual([[], []]);
    expect(await db.exerciseTemplates.get(templateId)).toEqual(template);
    expect((await get(other[0]!)).photoIds).toEqual(['tp']);
    // Neither the takeover nor another save brings it back.
    await adoptTrainingPhotos(db);
    await saveTrainingGroupDraft(db, withItem(await draftNow(groupId), 0, { note: 'Hügel' }));
    expect(await listsOf(groupId)).toEqual([[], []]);
  });

  it('a takeover under an open draft: no conflict, its removed and added photos stay', async () => {
    const { groupId, templateId, ids } = await logPackage(80);
    for (const id of ids) await patchRecord(db, 'exerciseEntries', id, { photoIds: null });
    await patchRecord(db, 'exerciseTemplates', templateId, { photoId: 'tp' });
    await writeTrainingGroupDraft(db, { ...(await draftNow(groupId)), removedPhotoIds: ['tp'] });
    await addDraftPhotos(db, trainingGroupDraftPhotosKey(groupId), [jpeg()]);
    await adoptTrainingPhotos(db);
    expect(await listsOf(groupId)).toEqual([['tp'], ['tp']]);
    const draft = (await readTrainingGroupDraft(db, groupId))!;
    expect(isTrainingGroupDraftStale(draft, await trainingGroupEntries(db, groupId, DAY))).toBe(false);
    // The cleanup of device photos never reaches the waiting one (it is not in `photos` yet).
    await pruneLocalPhotos(db, Date.now() + 2 * LOCAL_PHOTO_GRACE_MS);
    await saveTrainingGroupDraft(db, draft);
    const [photo] = await db.photos.toArray();
    expect(photo!.bytes!.byteLength).toBe(3);
    expect(await listsOf(groupId)).toEqual([[photo!.id], [photo!.id]]);
  });

  it('"Als Training speichern" takes the first photo of the draft; removed ones never', async () => {
    const { groupId, templateId, ids } = await logPackage(80);
    for (const id of ids) await patchRecord(db, 'exerciseEntries', id, { photoIds: ['old'] });
    await addDraftPhotos(db, trainingGroupDraftPhotosKey(groupId), [jpeg()]);
    const removed = async () => ({ ...(await draftNow(groupId)), removedPhotoIds: ['old'] });
    await saveTrainingGroupAsTraining(db, await removed(), { mode: 'update', name: '' });
    const [photo] = await db.photos.toArray();
    expect((await db.exerciseTemplates.get(templateId))!.photoId).toBe(photo!.id);
    expect(await listsOf(groupId)).toEqual([[photo!.id], [photo!.id]]);
    const id = await saveTrainingGroupAsTraining(
      db,
      { ...(await draftNow(groupId)), removedPhotoIds: [photo!.id] },
      { mode: 'new', name: 'Ohne Foto' },
    );
    expect((await db.exerciseTemplates.get(id!))!.photoId).toBeNull();
    expect(await listsOf(groupId)).toEqual([[], []]);
  });

  it('a save that fails keeps the draft and its photos, and stores none', async () => {
    const { groupId } = await logPackage(80);
    await addDraftPhotos(db, trainingGroupDraftPhotosKey(groupId), [jpeg()]);
    const bad = { ...(await draftNow(groupId)), removedPhotoIds: [] };
    await expect(saveTrainingGroupDraft(db, withItem(bad, 1, { minutes: -5 }))).rejects.toThrow();
    expect(await db.photos.count()).toBe(0);
    expect(await readDraftPhotos(db, trainingGroupDraftPhotosKey(groupId))).toHaveLength(1);
  });

  it('while its saved training is not on this device a package without a list stays without one', async () => {
    const { ids, templateId, groupId } = await logPackage(80);
    for (const id of ids) await patchRecord(db, 'exerciseEntries', id, { photoIds: null });
    await db.exerciseTemplates.delete(templateId);
    const draft = draftFromTrainingEntries(await trainingGroupEntries(db, groupId, DAY));
    await saveTrainingGroupDraft(db, withItem(draft, 0, { note: 'Hügel' }));
    expect((await trainingGroupEntries(db, groupId, DAY)).map((e) => e.photoIds)).toEqual([null, null]);
  });

  it('null when the package is gone (no training saved)', async () => {
    const { ids, entries } = await logPackage();
    for (const id of ids) await deleteRecord(db, 'exerciseEntries', id);
    const count = await db.exerciseTemplates.count();
    expect(
      await saveTrainingGroupAsTraining(db, draftFromTrainingEntries(entries), { mode: 'new', name: 'X' }),
    ).toBe(null);
    expect(await db.exerciseTemplates.count()).toBe(count);
  });
});

describe("the package name (H4-b, the twin of a meal group's name)", () => {
  it('an own name lands on every entry and on added ones; empty keeps it; the default clears it', async () => {
    const { ids, entries, groupId } = await logPackage(80);
    expect(
      isTrainingGroupDirty(
        { ...draftFromTrainingEntries(entries), name: 'Gym-Besuch' },
        entries,
        'Gym-Besuch',
      ),
    ).toBe(false);
    const named = { ...draftFromTrainingEntries(entries), name: ' Montag ' };
    expect(isTrainingGroupDirty(named, entries, 'Gym-Besuch')).toBe(true);
    await saveTrainingGroupDraft(db, {
      ...named,
      items: [...named.items, { ...named.items[1]!, entryId: null, stored: null, own: null }],
    });
    const after = await trainingGroupEntries(db, groupId, DAY);
    expect(after.map((e) => e.groupName)).toEqual(['Montag', 'Montag', 'Montag']);
    expect((await get(ids[0]!)).minutes).toBe(30);
    // An empty name in a later draft keeps it.
    await saveTrainingGroupDraft(db, withItem(draftFromTrainingEntries(after), 0, { note: 'Hügel' }));
    expect((await trainingGroupEntries(db, groupId, DAY)).map((e) => e.groupName)).toEqual([
      'Montag',
      'Montag',
      'Montag',
    ]);
    // The saved training's name is no own name: the row follows the training again.
    const now = await trainingGroupEntries(db, groupId, DAY);
    await saveTrainingGroupDraft(db, { ...draftFromTrainingEntries(now), name: 'Gym-Besuch' });
    expect((await trainingGroupEntries(db, groupId, DAY)).map((e) => e.groupName)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("saved as a new training under its own name: the name is the training's, no own name stays", async () => {
    const { entries, groupId } = await logPackage(80);
    const id = await saveTrainingGroupAsTraining(
      db,
      { ...draftFromTrainingEntries(entries), name: 'Abendrunde' },
      { mode: 'new', name: 'Abendrunde' },
    );
    expect((await db.exerciseTemplates.get(id!))!.name).toBe('Abendrunde');
    expect((await trainingGroupEntries(db, groupId, DAY)).map((e) => e.groupName)).toEqual([null, null]);
  });

  it("an update keeps the training's name and the package's own name", async () => {
    const { entries, groupId, templateId } = await logPackage(80);
    await saveTrainingGroupAsTraining(
      db,
      withItem({ ...draftFromTrainingEntries(entries), name: 'Montag' }, 0, { minutes: 40 }),
      { mode: 'update', name: 'Gym-Besuch' },
    );
    expect((await db.exerciseTemplates.get(templateId))!.name).toBe('Gym-Besuch');
    expect((await trainingGroupEntries(db, groupId, DAY)).map((e) => e.groupName)).toEqual([
      'Montag',
      'Montag',
    ]);
  });

  it('a name carried by a later entry only (an older app wrote the first) survives a save without retyping', async () => {
    const { entries, groupId } = await logPackage(80);
    await db.exerciseEntries.update(entries[1]!.id, { groupName: 'Montag' });
    const mixed = await trainingGroupEntries(db, groupId, DAY);
    await saveTrainingGroupDraft(db, withItem(draftFromTrainingEntries(mixed), 0, { note: 'Hügel' }));
    expect((await trainingGroupEntries(db, groupId, DAY)).map((e) => e.groupName)).toEqual([
      'Montag',
      'Montag',
    ]);
  });

  it('a copied package keeps its name when pasted (clipboard)', async () => {
    const { entries, groupId } = await logPackage(80);
    await saveTrainingGroupDraft(db, { ...draftFromTrainingEntries(entries), name: 'Montag' });
    const named = await trainingGroupEntries(db, groupId, DAY);
    const clip = await copyTrainingToClipboard(db, 'Montag', named);
    expect(clip.parts.map((p) => p.groupName)).toEqual(['Montag', 'Montag']);
    const pasted = await logTrainings(db, '2026-11-06', copiesOf(clip.parts, 80));
    expect((await Promise.all(pasted.map(get))).map((e) => e.groupName)).toEqual(['Montag', 'Montag']);
    // A single training copied out of a package has no package name.
    const single = await logTrainings(db, '2026-11-07', [
      activity('running', 'Laufen', RUN.moderate, 80, 20),
    ]);
    expect((await get(single[0]!)).groupName).toBeNull();
  });
});

describe('a package of one', () => {
  it('removing down to one activity keeps a package row that still saves', async () => {
    const { ids, entries, groupId } = await logPackage();
    const draft = draftFromTrainingEntries(entries);
    await saveTrainingGroupDraft(db, { ...draft, items: [draft.items[0]!] });
    const left = await trainingGroupEntries(db, groupId, DAY);
    expect(left.map((e) => e.id)).toEqual([ids[0]]);
    expect(groupTrainingEntries(left)[0]!.kind).toBe('group');
    // The page still edits what is left.
    const one = draftFromTrainingEntries(left);
    expect(await saveTrainingGroupDraft(db, withItem(one, 0, { minutes: 40 }))).toBe(true);
    expect(await get(ids[0]!)).toMatchObject({ minutes: 40, groupId });
  });
});

describe('entryTypeOption', () => {
  const entry = (typeKey: string, name = 'Alt', met = 4) => ({ typeKey, name, met });
  it('built-in, own sport, own sport deleted meanwhile', () => {
    expect(entryTypeOption(entry('running'), [])).toMatchObject({ key: 'running', custom: false, met: RUN });
    const own = { id: uuidv7(), name: 'Klettern', met: 8 };
    expect(entryTypeOption(entry(own.id), [own])).toEqual({
      key: own.id,
      name: 'Klettern',
      met: { moderate: 8 },
      custom: true,
    });
    expect(entryTypeOption(entry('gone', 'Bouldern', 5.5), [own])).toEqual({
      key: 'gone',
      name: 'Bouldern',
      met: { moderate: 5.5 },
      custom: true,
    });
  });
});
