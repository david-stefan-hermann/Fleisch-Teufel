import { uuidv7, type ExerciseEntry, type ISODate } from '@ft/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import {
  logTrainings,
  MAX_TRAINING_ITEMS,
  saveTraining,
  saveTrainingFromEntries,
  trainingItemsFromEntries,
  type TrainingToLog,
} from '@/db/entries';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';

/**
 * "Als Training speichern" of the diary's training card (plan 2026-12-tagebuch-koepfe, point 2): every
 * training of the day in diary order as the activities of one new saved training, packages taken apart,
 * steps never, no kcal kept, the entries left as they are, the first photo of any package.
 */

const DAY = '2026-12-10' as ISODate;
let db: UserDb;
beforeEach(() => {
  db = new UserDb(`save-day-${uuidv7()}`);
});

const row = (typeKey: string, extra: Partial<TrainingToLog> = {}): TrainingToLog => ({
  typeKey,
  name: typeKey === 'strength' ? 'Krafttraining' : typeKey === 'stretching' ? 'Dehnen' : 'Laufen',
  minutes: 30,
  intensity: 'moderate',
  met: 6,
  weightKg: 80,
  kcal: 400,
  note: null,
  ...extra,
});

const day = async () =>
  (await db.exerciseEntries.where('date').equals(DAY).sortBy('loggedAt')).filter((e) => !e.deleted);

async function addSteps() {
  await saveRecord(db, 'exerciseEntries', {
    id: `s:${DAY}`,
    date: DAY,
    typeKey: 'steps',
    name: 'Schritte',
    minutes: 60,
    intensity: 'light',
    met: 3,
    weightKg: 80,
    kcal: 150,
    note: null,
    loggedAt: 1,
    templateId: null,
    groupId: null,
    groupName: null,
    photoIds: null,
    steps: 8000,
    distanceM: 6000,
  });
}

describe('saving the day as a training', () => {
  it('one activity gives a saved training of one activity; the entry stays as it was', async () => {
    await logTrainings(db, DAY, [row('running', { note: ' 5 km ', kcal: 512 })]);
    const before = await day();
    const id = await saveTrainingFromEntries(db, 'Training 10.12.2026', before);
    const saved = (await db.exerciseTemplates.get(id))!;
    expect(saved).toMatchObject({
      name: 'Training 10.12.2026',
      typeKey: 'running',
      typeName: 'Laufen',
      minutes: 30,
      intensity: 'moderate',
      note: '5 km',
      extraItems: null,
      pinned: null,
      photoId: null,
    });
    // A saved training has no kcal: it computes them with the weight of the day it is logged.
    expect(saved).not.toHaveProperty('kcal');
    expect(await day()).toEqual(before);
  });

  it('a package and single trainings in diary order, the package taken apart, steps left out', async () => {
    await addSteps();
    await logTrainings(db, DAY, [
      row('running'),
      row('strength', { group: 'p', templateId: null }),
      row('stretching', { group: 'p', minutes: 10, intensity: 'light' }),
    ]);
    await logTrainings(db, DAY, [row('running', { minutes: 20, kcal: 999 })]);
    const entries = await day();
    expect(entries.some((e) => e.typeKey === 'steps')).toBe(true);
    const items = trainingItemsFromEntries(entries);
    expect(items.map((i) => [i.typeKey, i.minutes])).toEqual([
      ['running', 30],
      ['strength', 30],
      ['stretching', 10],
      ['running', 20],
    ]);
    const id = await saveTrainingFromEntries(db, 'Tag', entries);
    const saved = (await db.exerciseTemplates.get(id))!;
    expect(saved.typeKey).toBe('running');
    expect(saved.extraItems?.map((i) => i.typeKey)).toEqual(['strength', 'stretching', 'running']);
    expect(saved.extraItems?.[1]).toEqual({
      typeKey: 'stretching',
      typeName: 'Dehnen',
      minutes: 10,
      intensity: 'light',
      note: null,
    });
    // Not attached: no entry points at the new training.
    expect((await day()).every((e) => e.templateId !== id)).toBe(true);
  });

  it('shares the first photo of any package: what it was logged with, also when its training is deleted', async () => {
    const gone = await saveTraining(db, {
      name: 'Alt',
      items: [{ typeKey: 'yoga', typeName: 'Yoga', minutes: 20, intensity: 'light', note: null }],
      photoId: 'photo-gone',
    });
    const bare = await saveTraining(db, {
      name: 'Ohne',
      items: [{ typeKey: 'yoga', typeName: 'Yoga', minutes: 20, intensity: 'light', note: null }],
    });
    const live = await saveTraining(db, {
      name: 'Gym',
      items: [
        { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'vigorous', note: null },
      ],
      photoId: 'photo-gym',
    });
    await logTrainings(db, DAY, [
      row('running'),
      row('strength', { templateId: bare }),
      row('stretching', { templateId: gone }),
      row('strength', { templateId: live }),
    ]);
    await deleteRecord(db, 'exerciseTemplates', gone);
    const photo = async () =>
      (await db.exerciseTemplates.get(await saveTrainingFromEntries(db, 'Tag', await day())))?.photoId;
    expect(await photo()).toBe('photo-gone');
    // A package without a list of its own (logged by an older app): its deleted training's photo.
    const [, , old] = await day();
    await patchRecord(db, 'exerciseEntries', old!.id, { photoIds: null });
    expect(await photo()).toBe('photo-gone');
    // An own empty list shows nothing: the next package's photo.
    await patchRecord(db, 'exerciseEntries', old!.id, { photoIds: [] });
    expect(await photo()).toBe('photo-gym');
  });

  it(`more than ${MAX_TRAINING_ITEMS} activities cannot be saved`, async () => {
    await logTrainings(
      db,
      DAY,
      Array.from({ length: MAX_TRAINING_ITEMS + 1 }, () => row('running')),
    );
    const entries: ExerciseEntry[] = await day();
    expect(trainingItemsFromEntries(entries)).toHaveLength(21);
    await expect(saveTrainingFromEntries(db, 'Zu viel', entries)).rejects.toThrow();
    await expect(saveTrainingFromEntries(db, 'Genau', entries.slice(1))).resolves.toBeTruthy();
  });
});
