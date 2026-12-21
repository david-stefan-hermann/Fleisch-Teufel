import {
  dayId,
  groupPicture,
  summarizeDay,
  uuidv7,
  type ExerciseEntry,
  type ISODate,
  type TrainingItem,
} from '@ft/shared';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  copiesOf,
  copySavedTrainingToClipboard,
  copyTrainingToClipboard,
  readClipboard,
  trainingClipboard,
  trainingParts,
} from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { logTrainings, saveEntryAsTraining, saveExercise, saveTraining } from '@/db/entries';
import { adoptTrainingPhotos } from '@/db/groupPhotos';
import { pinCreating, trainingGroupPin, type PinSource } from '@/db/pins';
import {
  draftFromTrainingEntries,
  isTrainingGroupDraftStale,
  readTrainingGroupDraft,
  trainingGroupEntries,
  writeTrainingGroupDraft,
} from '@/db/trainingGroupDraft';
import { runUndo } from '@/db/undo';
import { deleteRecord, patchRecord, restoreRecord, saveRecord } from '@/db/write';
import { applyOps } from '@/features/assistant/execute';
import { logCopiesWithUndo } from '@/features/diary/ExerciseCard';
import { DayShareImage } from '@/features/diary/share/DayShareImage';
import { collectShareData } from '@/features/diary/share/shareDay';
import { rowsToLog, toLog, type TypeOption } from '@/features/exercise/training';

/*
 * What is logged is logged, also for trainings (plan 2026-12-trainingsfotos-eigene-bilder), the twin of
 * `group-photos-own.test.tsx`: a package logged from a saved training takes the training's photo of that
 * moment into its own list on every entry (every path goes through `logTrainings`); a later change of that
 * photo, its removal or the training's deletion never reaches the package. Packages logged before the rule
 * take what they show as their own once (`adoptTrainingPhotos`).
 */

vi.mock('@/app/session', () => ({ useDb: () => d }));
const undos: (() => void)[] = [];
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: (_m: string, action: () => void) => void undos.push(action),
  }),
  notifyCopied: () => 0,
}));

afterEach(cleanup);

const DAY = '2026-12-01' as ISODate;
const NEXT = '2026-12-02' as ISODate;
let d: UserDb;
beforeEach(() => {
  d = new UserDb(`train-own-${uuidv7()}`);
  undos.length = 0;
});

const ITEMS: TrainingItem[] = [
  { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
  { typeKey: 'stretching', typeName: 'Dehnen', minutes: 15, intensity: 'light', note: null },
];
const OPTIONS = ITEMS.map(
  (i) =>
    ({
      key: i.typeKey,
      name: i.typeName,
      met: { light: 3, moderate: 5, vigorous: 7 },
      custom: false,
    }) as unknown as TypeOption,
);

/** The saved training "Gym" with a photo (or none). */
const gym = (photoId: string | null) =>
  saveTraining(d, { name: 'Gym', items: ITEMS, photoId }, 'gym').then(() => d.exerciseTemplates.get('gym'));
/** As the log page and "Zuletzt" log it. */
const rows = () =>
  rowsToLog(
    OPTIONS,
    ITEMS.map((i) => ({ ...i, name: i.typeName })),
    80,
    'gym',
  ).rows;
const free = () => toLog(OPTIONS[0]!, { minutes: 30, intensity: 'moderate', note: null }, 80);

const live = (date: ISODate = DAY) =>
  d.exerciseEntries
    .where('date')
    .equals(date)
    .filter((e) => !e.deleted)
    .sortBy('loggedAt');
const lists = async (date: ISODate = DAY) => (await live(date)).map((e) => e.photoIds);
const shown = async (e: ExerciseEntry) =>
  groupPicture(e, e.templateId ? await d.exerciseTemplates.get(e.templateId) : null).ids;

/** Every later change of the saved training: another photo, none, deleted. */
async function changeTrainingEveryWay(check: () => Promise<void>) {
  await patchRecord(d, 'exerciseTemplates', 'gym', { photoId: 'tp2' });
  await check();
  await patchRecord(d, 'exerciseTemplates', 'gym', { photoId: null });
  await check();
  await deleteRecord(d, 'exerciseTemplates', 'gym');
  await check();
}

describe('logging a saved training: the package owns the photo of that moment', () => {
  it('on every entry; without a photo an empty list; nothing later reaches it', async () => {
    await gym('tp');
    await logTrainings(d, DAY, rows());
    expect(await lists()).toEqual([['tp'], ['tp']]);
    await changeTrainingEveryWay(async () => {
      for (const e of await live()) expect(await shown(e)).toEqual(['tp']);
    });
  });

  it('a training without a photo that gets one later: the package stays without', async () => {
    await gym(null);
    await logTrainings(d, DAY, rows());
    expect(await lists()).toEqual([[], []]);
    await patchRecord(d, 'exerciseTemplates', 'gym', { photoId: 'tp' });
    for (const e of await live()) expect(await shown(e)).toEqual([]);
  });

  it('a free sport has no list; a training not on this device waits without one', async () => {
    await logTrainings(d, DAY, [free(), ...rows()]);
    expect(await lists()).toEqual([null, null, null]);
    await saveExercise(d, { ...free(), date: NEXT }, null);
    expect(await lists(NEXT)).toEqual([null]);
  });

  it('two packages in one go each get their own; a row of a training without a mark too', async () => {
    await gym('tp');
    await saveTraining(d, { name: 'Lauf', items: [ITEMS[0]!], photoId: 'run' }, 'lauf');
    await logTrainings(d, DAY, [...rows(), { ...free(), templateId: 'lauf' }]);
    expect(await lists()).toEqual([['tp'], ['tp'], ['run']]);
  });

  it('the assistant', async () => {
    await gym('tp');
    const r = await applyOps(
      d,
      [
        {
          kind: 'logTraining',
          date: DAY,
          items: [{ typeKey: null, templateId: 'gym', minutes: null, intensity: null }],
        },
      ],
      { today: DAY, now: Date.now(), mealNames: ['A', 'B', 'C', 'D'] },
    );
    expect(await lists()).toEqual([['tp'], ['tp']]);
    await runUndo(d, r.undo);
    expect(await live()).toEqual([]);
  });

  it('a copied saved training pastes with the photo it had when copied', async () => {
    const training = (await gym('tp'))!;
    await copySavedTrainingToClipboard(d, training, () => OPTIONS[0], 80);
    await changeTrainingEveryWay(async () => {});
    const clip = trainingClipboard(await readClipboard(d))!;
    await logTrainings(d, DAY, copiesOf(clip.parts, 80));
    expect(await lists()).toEqual([['tp'], ['tp']]);
  });
});

describe('copying a logged package: paste and "Wie gestern"', () => {
  it('a row and a whole day keep what the package shows, also an empty list', async () => {
    await gym('tp');
    await logTrainings(d, DAY, [...rows(), free()]);
    await patchRecord(d, 'exerciseTemplates', 'gym', { photoId: 'tp2' });
    const clip = await copyTrainingToClipboard(d, 'Tag', await live());
    expect(clip.parts.map((p) => p.photoIds)).toEqual([['tp'], ['tp'], null]);
    await logCopiesWithUndo(d, NEXT, clip.parts, 'eingetragen');
    expect(await lists(NEXT)).toEqual([['tp'], ['tp'], null]);
    for (const e of await live()) await patchRecord(d, 'exerciseEntries', e.id, { photoIds: [] });
    const third = '2026-12-03' as ISODate;
    await logCopiesWithUndo(d, third, trainingParts((await live()).slice(0, 2)), 'eingetragen');
    expect(await lists(third)).toEqual([[], []]);
  });

  it('a package without a list, and a copy of an older app without the field: the photo of this moment', async () => {
    await gym('tp');
    const ids = await logTrainings(d, DAY, rows());
    for (const id of ids) await patchRecord(d, 'exerciseEntries', id, { photoIds: null });
    const parts = trainingParts(await live());
    expect(parts.map((p) => p.photoIds)).toEqual([null, null]);
    await deleteRecord(d, 'exerciseTemplates', 'gym');
    const older = parts.map(({ photoIds: _p, ...p }) => p);
    await logTrainings(d, NEXT, copiesOf(older, 80));
    expect(await lists(NEXT)).toEqual([['tp'], ['tp']]);
  });
});

describe('what keeps the list', () => {
  it('editing an entry, deleting it and undo, the trash', async () => {
    await gym('tp');
    const [id] = await logTrainings(d, DAY, rows());
    const entry = (await d.exerciseEntries.get(id!))!;
    await saveExercise(d, { ...free(), minutes: 50, photoIds: ['other'], date: DAY }, entry);
    expect(await d.exerciseEntries.get(id!)).toMatchObject({ minutes: 50, photoIds: ['tp'] });
    await deleteRecord(d, 'exerciseEntries', id!);
    expect((await d.exerciseEntries.get(id!))!.photoIds).toEqual(['tp']);
    await restoreRecord(d, 'exerciseEntries', id!);
    expect(await lists()).toEqual([['tp'], ['tp']]);
  });
});

describe('a package that becomes a saved training', () => {
  it('a single entry saved as a training: attached in one go, no picture as its own', async () => {
    const [id] = await logTrainings(d, DAY, [free()]);
    const templateId = await saveEntryAsTraining(d, id!, { name: 'Kraft', items: [ITEMS[0]!] });
    expect(await d.exerciseEntries.get(id!)).toMatchObject({ templateId, photoIds: [] });
    expect(await d.exerciseTemplates.get(templateId)).toMatchObject({ name: 'Kraft', photoId: null });
    await patchRecord(d, 'exerciseTemplates', templateId, { photoId: 'later' });
    expect(await shown((await d.exerciseEntries.get(id!))!)).toEqual([]);
  });

  it('an entry of a deleted training passes its picture on', async () => {
    await gym('tp');
    const [id] = await logTrainings(d, DAY, [{ ...free(), templateId: 'gym' }]);
    await patchRecord(d, 'exerciseEntries', id!, { photoIds: null });
    await deleteRecord(d, 'exerciseTemplates', 'gym');
    const templateId = await saveEntryAsTraining(d, id!, { name: 'Kraft', items: [ITEMS[0]!] });
    expect((await d.exerciseEntries.get(id!))!.photoIds).toEqual(['tp']);
    expect((await d.exerciseTemplates.get(templateId))!.photoId).toBe('tp');
  });

  it('writes nothing when the training cannot be saved', async () => {
    const [id] = await logTrainings(d, DAY, [free()]);
    await expect(saveEntryAsTraining(d, id!, { name: ' ', items: [ITEMS[0]!] })).rejects.toThrow();
    expect(await d.exerciseTemplates.count()).toBe(0);
    expect((await d.exerciseEntries.get(id!))!.templateId).toBeNull();
  });

  it.each([
    ['its own list', ['own'], ['own']],
    ['no list: the photo of its purged training', null, ['tp']],
    ['an empty list', [], []],
  ])('pinned after its training was purged, with %s; undo gives the entries back', async (_n, list, want) => {
    await gym('tp');
    const ids = await logTrainings(d, DAY, rows());
    for (const id of ids) await patchRecord(d, 'exerciseEntries', id, { photoIds: list });
    await patchRecord(d, 'exerciseTemplates', 'gym', { deleted: true, purgedAt: Date.now() });
    const old = await d.exerciseTemplates.get('gym');
    const made = await pinCreating(d, trainingGroupPin(await live(), old, 'Gym') as PinSource);
    expect(made.outcome).toBe('created');
    expect(await lists()).toEqual([want, want]);
    expect((await d.exerciseTemplates.get(made.target.ref))!.photoId).toBe(want[0] ?? null);
    await made.undo();
    expect((await live()).map((e) => [e.templateId, e.photoIds])).toEqual([
      ['gym', list],
      ['gym', list],
    ]);
  });

  it('a pin that restores the deleted training leaves the entries untouched', async () => {
    await gym('tp');
    await logTrainings(d, DAY, rows());
    await deleteRecord(d, 'exerciseTemplates', 'gym');
    const before = await live();
    const old = await d.exerciseTemplates.get('gym');
    const made = await pinCreating(d, trainingGroupPin(before, old, 'Gym') as PinSource);
    expect(made.outcome).toBe('restored');
    expect(await live()).toEqual(before);
  });
});

describe('packages logged before the rule (adoptTrainingPhotos)', () => {
  /** A package of "Gym" as an older app logged it: no list, as records from before the field `undefined`. */
  async function legacy(date: ISODate = DAY, templateId = 'gym') {
    const ids = await logTrainings(
      d,
      date,
      rows().map((r) => ({ ...r, templateId, group: templateId })),
    );
    for (const id of ids) {
      const { photoIds: _p, ...e } = (await d.exerciseEntries.get(id))!;
      await d.exerciseEntries.put(e as ExerciseEntry);
    }
    return (await d.exerciseEntries.get(ids[0]!))!.groupId!;
  }

  it('takes the photo it shows as its own once, as a weak version through the outbox', async () => {
    await gym('tp');
    await legacy();
    await d.outbox.clear();
    const before = await live();
    expect(await adoptTrainingPhotos(d)).toBe(2);
    const after = await live();
    expect(after.map((e) => e.photoIds)).toEqual([['tp'], ['tp']]);
    expect(after.map((e) => e.updatedAt)).toEqual(before.map((e) => e.updatedAt + 1));
    expect(await d.outbox.count()).toBe(2);
    expect(await adoptTrainingPhotos(d)).toBe(0);
    expect(await live()).toEqual(after);
    await changeTrainingEveryWay(async () => {
      for (const e of await live()) expect(await shown(e)).toEqual(['tp']);
    });
  });

  it('a training without a photo gives an empty list, a deleted one its photo; one not here waits', async () => {
    await gym('tp');
    await saveTraining(d, { name: 'Ohne', items: ITEMS }, 'bare');
    await legacy(DAY);
    await legacy(NEXT, 'bare');
    await legacy('2026-12-03' as ISODate, 'missing');
    await deleteRecord(d, 'exerciseTemplates', 'gym');
    expect(await adoptTrainingPhotos(d)).toBe(4);
    expect(await lists(DAY)).toEqual([['tp'], ['tp']]);
    expect(await lists(NEXT)).toEqual([[], []]);
    expect(await lists('2026-12-03' as ISODate)).toEqual([undefined, undefined]);
    await saveTraining(d, { name: 'Spät', items: ITEMS, photoId: 'late' }, 'missing');
    expect(await adoptTrainingPhotos(d)).toBe(2);
    expect(await lists('2026-12-03' as ISODate)).toEqual([['late'], ['late']]);
  });

  it('an entry without `groupId` is a package of its own; free sports and steps keep null', async () => {
    await gym('tp');
    await logTrainings(d, DAY, [{ ...free(), templateId: 'gym' }, free()]);
    const [old] = await live();
    await patchRecord(d, 'exerciseEntries', old!.id, { photoIds: null });
    await saveRecord(d, 'exerciseEntries', {
      ...old!,
      id: dayId.steps(DAY),
      typeKey: 'steps',
      templateId: null,
      photoIds: null,
      steps: 8000,
      loggedAt: old!.loggedAt + 5,
    });
    expect(await adoptTrainingPhotos(d)).toBe(1);
    expect((await live()).map((e) => [e.groupId, e.photoIds])).toEqual([
      [null, ['tp']],
      [null, null],
      [null, null],
    ]);
  });

  it("an activity an older app added without a list takes the package's, not the training's photo", async () => {
    await gym('tp');
    const ids = await logTrainings(d, DAY, rows());
    await patchRecord(d, 'exerciseTemplates', 'gym', { photoId: 'tp2' });
    await patchRecord(d, 'exerciseEntries', ids[0]!, { photoIds: null });
    expect(await adoptTrainingPhotos(d)).toBe(1);
    expect(await lists()).toEqual([['tp'], ['tp']]);
  });

  it('never touches a tombstone; an open draft of the package follows without a conflict', async () => {
    await gym('tp');
    const groupId = await legacy();
    const [, b] = await live();
    await deleteRecord(d, 'exerciseEntries', b!.id);
    await writeTrainingGroupDraft(d, draftFromTrainingEntries(await trainingGroupEntries(d, groupId, DAY)));
    expect(await adoptTrainingPhotos(d)).toBe(1);
    expect((await d.exerciseEntries.get(b!.id))!.photoIds).toBeUndefined();
    const draft = (await readTrainingGroupDraft(d, groupId))!;
    expect(isTrainingGroupDraftStale(draft, await trainingGroupEntries(d, groupId, DAY))).toBe(false);
  });
});

describe('the day image', () => {
  it('draws what the package shows after its training changed the photo and was deleted', async () => {
    await gym('tp');
    for (const id of ['tp', 'tp2'])
      await d.photos.put({ id, bytes: new ArrayBuffer(3), type: 'image/jpeg', uploaded: 1, createdAt: 1 });
    await logTrainings(d, DAY, [...rows(), free()]);
    await changeTrainingEveryWay(async () => {});
    const exercises = await live();
    const data = await collectShareData(d, {
      date: DAY,
      summary: summarizeDay({ date: DAY, entries: [], exercises, goals: [], settings: undefined }),
      exerciseCredited: true,
      meals: [],
      exercises,
      note: '',
      parts: { food: false, training: true, note: false },
    });
    expect([...data.photos.keys()]).toEqual(['tp']);
    const { container } = render(<DayShareImage data={data} />);
    expect(container.querySelectorAll(`img[src="${data.photos.get('tp')}"]`)).toHaveLength(1);
    expect(container.textContent).toContain('Gym');
  });
});
