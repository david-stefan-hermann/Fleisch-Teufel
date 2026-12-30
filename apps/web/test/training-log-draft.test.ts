import {
  isAutoTrainingKcal,
  trainingItemsOf,
  uuidv7,
  type ExerciseEntry,
  type ExerciseTemplate,
  type TrainingItem,
} from '@ft/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import { addedPhotoId } from '@/db/draftPhotos';
import { pruneVisitDrafts, visitSlot } from '@/db/editorDraft';
import { logTrainings, saveTraining } from '@/db/entries';
import {
  draftFromTraining,
  readTrainingDraft,
  saveTrainingDraft,
  writeTrainingDraft,
} from '@/db/trainingDraft';
import {
  draftFromTrainingEntries,
  packageMatchesTraining,
  saveTrainingGroupAsTraining,
} from '@/db/trainingGroupDraft';
import {
  addActivityToTrainingLog,
  isTrainingLogChanged,
  logTrainingDraft,
  savedActivities,
  trainingLogDrafts,
  trainingLogStart,
  type TrainingLogDraft,
} from '@/db/trainingLogDraft';
import { trainingHistory, trainingKey } from '@/db/trainingSuggestions';
import { entryTypeOption, rowsToLog } from '@/features/exercise/training';
import { formatInto, parseInto, trainingIntoParam } from '@/lib/into';

/**
 * "Training eintragen" at record level, the twin of `meal-log-draft.test.ts`: what is changed goes into the entry,
 * the saved training is never written.
 */

const DAY = '2026-12-20';
const KG = 80;
let db: UserDb;
let training: ExerciseTemplate;

const activity = (typeKey: string, typeName: string, patch: Partial<TrainingItem> = {}): TrainingItem => ({
  typeKey,
  typeName,
  minutes: 30,
  intensity: 'moderate',
  note: null,
  ...patch,
});
const swim = activity('swimming', 'Schwimmen', { minutes: 20 });
const options = ['strength', 'running', 'swimming'].map((typeKey) =>
  entryTypeOption({ typeKey, name: '', met: 0 }),
);

const draft = (patch: Partial<TrainingLogDraft> = {}): TrainingLogDraft => ({
  ...trainingLogStart(uuidv7())(training),
  ...patch,
});
/** The rows as the page hands them over. */
const rowsOf = (d: TrainingLogDraft) =>
  rowsToLog(
    options,
    d.items.map((i) => ({ ...i, name: i.typeName })),
    KG,
    d.templateId,
  ).rows;
const log = (d: TrainingLogDraft) => logTrainingDraft(db, d, DAY, rowsOf(d));
const rows = async (ids: string[] | null) => (await db.exerciseEntries.bulkGet(ids!)) as ExerciseEntry[];
/** What an entry says, without what differs between any two loggings. */
const plain = (list: ExerciseEntry[]) =>
  list.map(({ id: _i, groupId: _g, updatedAt: _u, loggedAt: _l, ...rest }) => rest);

beforeEach(async () => {
  db = new UserDb(`training-log-draft-${uuidv7()}`);
  await db.photos.put({
    id: 'saved',
    bytes: new ArrayBuffer(3),
    type: 'image/jpeg',
    uploaded: 1,
    createdAt: 1,
  });
  const id = await saveTraining(db, {
    name: 'Beintag',
    photoId: 'saved',
    items: [
      activity('strength', 'Krafttraining', { minutes: 45, intensity: 'vigorous', note: 'Kniebeugen' }),
      activity('running', 'Laufen / Joggen'),
    ],
  });
  training = (await db.exerciseTemplates.get(id))!;
});

describe('logged unchanged', () => {
  it('it is what logging the training always gave', async () => {
    const d = draft();
    expect(isTrainingLogChanged(d, training)).toBe(false);
    const now = await rows(await log(d));
    // As "Zuletzt" and the assistant log it.
    const before = await rows(
      await logTrainings(
        db,
        DAY,
        rowsToLog(
          options,
          trainingItemsOf(training).map((i) => ({ ...i, name: i.typeName })),
          KG,
          training.id,
        ).rows,
      ),
    );
    expect(plain(now)).toEqual(plain(before));
    expect(new Set(now.map((e) => e.groupId)).size).toBe(1);
    expect(now[0]).toMatchObject({
      templateId: training.id,
      groupName: null,
      photoIds: ['saved'],
      note: 'Kniebeugen',
      intensity: 'vigorous',
      weightKg: KG,
    });
    expect(now[0]).not.toHaveProperty('key');
  });
});

describe('logged with a change', () => {
  const items = () => savedActivities(training);
  const changes: [string, () => Partial<TrainingLogDraft>, (list: ExerciseEntry[]) => void][] = [
    [
      'an activity less',
      () => ({ items: items().slice(0, 1) }),
      (list) => expect(list.map((e) => e.typeKey)).toEqual(['strength']),
    ],
    [
      'an activity more',
      () => ({ items: [...items(), swim] }),
      (list) => expect(list.map((e) => e.typeKey)).toEqual(['strength', 'running', 'swimming']),
    ],
    [
      'duration, intensity and note',
      () => ({
        items: items().map((i, n) => (n ? { ...i, minutes: 50, intensity: 'light', note: 'im Regen' } : i)),
      }),
      (list) => {
        expect(list[1]).toMatchObject({ minutes: 50, intensity: 'light', note: 'im Regen' });
        expect(isAutoTrainingKcal(list[1]!)).toBe(true);
      },
    ],
    [
      'typed kcal',
      () => ({ items: items().map((i, n) => (n ? { ...i, own: 612 } : i)) }),
      (list) => {
        expect(list[1]!.kcal).toBe(612);
        expect(isAutoTrainingKcal(list[1]!)).toBe(false);
        expect(isAutoTrainingKcal(list[0]!)).toBe(true);
      },
    ],
    [
      'the name',
      () => ({ name: 'Beintag kurz' }),
      (list) => expect(list.map((e) => e.groupName)).toEqual(['Beintag kurz', 'Beintag kurz']),
    ],
    [
      'the photo removed',
      () => ({ photo: 'remove' }),
      (list) => expect(list.map((e) => e.photoIds)).toEqual([[], []]),
    ],
  ];
  it.each(changes)('%s: only the entry has it, the training stays as it was', async (_n, patch, check) => {
    // A half finished change of the training itself waits in the editor's own draft.
    await writeTrainingDraft(db, { ...draftFromTraining(training), name: 'Beintag neu' });
    const editor = await readTrainingDraft(db, training.id);
    expect(editor?.name).toBe('Beintag neu');
    const outbox = await db.outbox.toArray();
    const d = draft(patch());
    expect(isTrainingLogChanged(d, training)).toBe(true);
    await trainingLogDrafts.write(db, d);

    const list = await rows(await log(d));
    check(list);
    expect(new Set(list.map((e) => e.templateId))).toEqual(new Set([training.id]));
    expect(new Set(list.map((e) => e.groupId)).size).toBe(1);

    expect(await db.exerciseTemplates.toArray()).toEqual([training]);
    expect((await db.outbox.toArray()).filter((o) => o.table === 'exerciseTemplates')).toEqual(
      outbox.filter((o) => o.table === 'exerciseTemplates'),
    );
    expect(await readTrainingDraft(db, training.id)).toEqual(editor);
    expect(await trainingLogDrafts.read(db, visitSlot(training.id, d.visit))).toBeNull();
  });

  it('a new photo is stored with the entries, waits for the upload and counts as added by hand', async () => {
    const d = draft({ photo: 'pending' });
    const slot = visitSlot(training.id, d.visit);
    await trainingLogDrafts.write(db, d);
    await trainingLogDrafts.setPhoto(db, slot, { bytes: new ArrayBuffer(7), type: 'image/jpeg', at: 1 });
    const list = await rows(await log(d));
    const id = list[0]!.photoIds![0]!;
    expect(id).not.toBe('saved');
    expect(list.map((e) => e.photoIds)).toEqual([[id], [id]]);
    expect(await db.photos.get(id)).toMatchObject({ uploaded: 0, type: 'image/jpeg' });
    expect(addedPhotoId([id], list[0]!.groupId!, training)).toBe(id);
    expect((await db.exerciseTemplates.get(training.id))!.photoId).toBe('saved');
    expect(await trainingLogDrafts.readPhoto(db, slot)).toBeNull();
  });

  it('it counts for "N× eingetragen", and „…“ aktualisieren takes it into the training later', async () => {
    const list = await rows(await log(draft({ name: 'Beintag kurz', items: items().slice(0, 1) })));
    const { stats } = await trainingHistory(db, DAY, { withLogged: true, limit: Number.POSITIVE_INFINITY });
    expect(stats.get(trainingKey(training.id, training.typeKey))?.count).toBe(1);
    const group = draftFromTrainingEntries(list, 'Beintag kurz');
    expect(packageMatchesTraining(group, training)).toBe(false);
    expect((await saveTrainingGroupAsTraining(db, group, { mode: 'update', name: '' }))?.templateId).toBe(
      training.id,
    );
    const now = (await db.exerciseTemplates.get(training.id))!;
    expect(now.name).toBe('Beintag');
    expect(trainingItemsOf(now).map((i) => i.typeKey)).toEqual(['strength']);
  });

  it('a failure leaves neither a photo nor an entry, and the draft stays', async () => {
    const d = draft({ photo: 'pending' });
    const slot = visitSlot(training.id, d.visit);
    await trainingLogDrafts.write(db, d);
    await trainingLogDrafts.setPhoto(db, slot, { bytes: new ArrayBuffer(7), type: 'image/jpeg', at: 1 });
    const bad = rowsOf(d).map((r) => ({ ...r, minutes: Number.NaN }));
    await expect(logTrainingDraft(db, d, DAY, bad)).rejects.toThrow();
    await expect(logTrainingDraft(db, d, DAY, [])).rejects.toThrow();
    expect(await db.photos.count()).toBe(1);
    expect(await db.exerciseEntries.count()).toBe(0);
    expect(await trainingLogDrafts.readPhoto(db, slot)).not.toBeNull();
  });

  it('a training deleted meanwhile logs nothing', async () => {
    const d = draft();
    await db.exerciseTemplates.update(training.id, { deleted: true });
    expect(await log(d)).toBeNull();
    expect(await db.exerciseEntries.count()).toBe(0);
    expect(await addActivityToTrainingLog(db, training.id, d.visit, swim)).toBe(false);
  });
});

describe('the draft of a visit', () => {
  it('takes an activity from the search, never the editor draft', async () => {
    const visit = uuidv7();
    expect(await addActivityToTrainingLog(db, training.id, visit, swim)).toBe(true);
    const d = (await trainingLogDrafts.read(db, visitSlot(training.id, visit)))!;
    expect((await rows(await log(d))).map((e) => e.typeKey)).toEqual(['strength', 'running', 'swimming']);
    expect(await readTrainingDraft(db, training.id)).toBeNull();
  });

  it('belongs to its visit, and a visit nobody ended is removed a day later', async () => {
    const old = draft({ visit: uuidv7(Date.now() - 25 * 60 * 60 * 1000), name: 'alt' });
    const running = draft({ name: 'neu' });
    await trainingLogDrafts.write(db, old);
    await trainingLogDrafts.write(db, running);
    await writeTrainingDraft(db, { ...draftFromTraining(training), name: 'Beintag neu' });
    await pruneVisitDrafts(db, trainingLogDrafts);
    expect(await trainingLogDrafts.read(db, visitSlot(training.id, old.visit))).toBeNull();
    expect((await trainingLogDrafts.read(db, visitSlot(training.id, running.visit)))?.name).toBe('neu');
    expect(await readTrainingDraft(db, training.id)).not.toBeNull();
  });

  it('leaves out an activity whose sport was deleted, which is no change', () => {
    const gone = new Set(['running']);
    const d = trainingLogStart(uuidv7(), gone)(training);
    expect(d.items.map((i) => i.typeKey)).toEqual(['strength']);
    expect(isTrainingLogChanged(d, training, gone)).toBe(false);
  });

  it('is a target of the training search of its own', () => {
    const visit = uuidv7();
    const into = { kind: 'trainingLog', templateId: training.id, visit } as const;
    expect(parseInto(formatInto(into))).toEqual(into);
    expect(trainingIntoParam(formatInto(into))).toBe(formatInto(into));
    expect(parseInto(`tlog:${training.id}`)).toBeNull();
  });
});

describe('saving the training itself', () => {
  it('stores only the fields of an activity, not the key of the form', async () => {
    const start = draftFromTraining(training);
    await saveTrainingDraft(db, { ...start, items: savedActivities(training) });
    expect((await db.exerciseTemplates.get(training.id))!.extraItems).toEqual(training.extraItems);
  });
});
