/**
 * What "Training eintragen" changes for one entry only, the twin of `mealLogDraft.ts`: the same draft as the
 * training editor's (`trainingDraft.ts`), in a store of its own, so it never meets the draft or the record of the
 * saved training. An activity also takes typed kcal (`own`), which a saved training never holds. The draft belongs
 * to one visit of the page (`visitSlot`, `pruneVisitDrafts`).
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { trainingItemsOf, uuidv7, type ExerciseTemplate, type ISODate, type TrainingItem } from '@ft/shared';
import type { UserDb } from './dexie';
import { draftStore, savedParts, visitSlot } from './editorDraft';
import { logTrainings, type TrainingToLog } from './entries';
import { storePhotoBytes } from './photos';
import { draftFromTraining, isTrainingDirty, type TrainingDraft } from './trainingDraft';

/** An activity in a form or draft, with its React key (dropped on saving and logging). */
export type KeyedActivity = TrainingItem & {
  key?: string;
  /** Typed kcal (a watch's value), only while logging; null or missing = computed. */
  own?: number | null;
};

export interface TrainingLogDraft extends TrainingDraft {
  visit: string;
  items: KeyedActivity[];
}

export const trainingLogDrafts = draftStore<TrainingLogDraft>({
  name: 'trainingLogDraft',
  slotOf: (d) => visitSlot(d.templateId, d.visit),
});

/**
 * The pin of a saved training is a field of its record (`followTrainingDraft`): what is changed while logging it
 * follows too, whichever visit it belongs to, so pinning in the head shows no conflict.
 */
export async function followTrainingLogDrafts(
  db: UserDb,
  templateId: string,
  before: number,
  after: number,
): Promise<void> {
  const prefix = trainingLogDrafts.key('');
  const keys = await db.kv
    .where('key')
    .startsWith(prefix + visitSlot(templateId, ''))
    .primaryKeys();
  for (const key of keys) await trainingLogDrafts.follow(db, key.slice(prefix.length), before, after);
}

/** The sports (`typeKey`) of the training that were deleted: their activities are not logged. */
export type GoneSports = ReadonlySet<string>;
const NONE_GONE: GoneSports = new Set();

const loggable = (t: ExerciseTemplate, gone: GoneSports) =>
  trainingItemsOf(t).filter((i) => !gone.has(i.typeKey));

/** The activities of the saved training that can be logged, keyed for "Wiederherstellen" (`savedParts`). */
export const savedActivities = (t: ExerciseTemplate, gone: GoneSports = NONE_GONE): KeyedActivity[] =>
  savedParts(loggable(t, gone), (i) => i.typeKey);

export const trainingLogStart =
  (visit: string, gone?: GoneSports) =>
  (t: ExerciseTemplate): TrainingLogDraft => ({
    ...draftFromTraining(t),
    items: savedActivities(t, gone),
    visit,
  });

/** Whether something differs from the saved training, typed kcal too. */
export const isTrainingLogChanged = (
  draft: TrainingLogDraft,
  t: ExerciseTemplate,
  gone: GoneSports = NONE_GONE,
): boolean => draft.items.some((i) => i.own != null) || isTrainingDirty(draft, t, loggable(t, gone));

/** Appends an activity ("Aktivität hinzufügen"). Returns false when the training is gone. */
export async function addActivityToTrainingLog(
  db: UserDb,
  templateId: string,
  visit: string,
  item: TrainingItem,
): Promise<boolean> {
  return db.transaction('rw', [db.exerciseTemplates, db.kv], async () => {
    const t = await db.exerciseTemplates.get(templateId);
    if (!t || t.deleted) return false;
    const draft =
      (await trainingLogDrafts.read(db, visitSlot(templateId, visit))) ?? trainingLogStart(visit)(t);
    await trainingLogDrafts.write(db, { ...draft, items: [...draft.items, item] });
    return true;
  });
}

/**
 * Logs the draft as one package of its training (`templateId`) and drops it. `rows`: its activities with the
 * values the page shows (`rowsToLog`, the weight of the day). The saved training is never written: a changed name
 * becomes the package's own, a picked photo the package's own (stored here, queued for upload), a removed one
 * leaves the package without; unchanged, the package is what logging the training always gives. Returns the ids
 * of the entries, or null when the training is gone.
 */
export async function logTrainingDraft(
  db: UserDb,
  draft: TrainingLogDraft,
  date: ISODate,
  rows: readonly TrainingToLog[],
): Promise<string[] | null> {
  if (rows.length === 0) throw new Error('An entry needs at least one activity');
  const slot = visitSlot(draft.templateId, draft.visit);
  const tables = [db.exerciseEntries, db.exerciseTemplates, db.outbox, db.photos, db.kv];
  return db.transaction('rw', tables, async () => {
    const t = await db.exerciseTemplates.get(draft.templateId);
    if (!t || t.deleted) return null;
    // Before the photo: a photo younger than its package is one a person added (`addedPhotoId`).
    const groupId = uuidv7();
    const picked = draft.photo === 'pending' ? await trainingLogDrafts.readPhoto(db, slot) : null;
    const photoIds = picked
      ? [await storePhotoBytes(db, picked.bytes, picked.type)]
      : draft.photo === 'remove'
        ? []
        : null;
    const name = draft.name.trim().slice(0, 80);
    const own = { templateId: t.id, group: t.id, groupName: name === t.name ? null : name, photoIds };
    const ids = await logTrainings(
      db,
      date,
      rows.map((r) => ({ ...r, ...own })),
      new Map([[t.id, groupId]]),
    );
    await trainingLogDrafts.clear(db, slot);
    return ids;
  });
}
