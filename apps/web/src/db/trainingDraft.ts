/**
 * Unsaved edits of a saved training (its editor): the training's kind of the editor draft (`editorDraft.ts`),
 * under `trainingDraft:<id>` in `kv`, the twin of `mealDraft.ts`. Nothing is written to the synced
 * `exerciseTemplates` record until "Speichern"; the way through the training search ("Aktivität hinzufügen",
 * `/exercise?into=training:<id>` → sport page → back) keeps the draft. "Neues Training" is a draft with
 * `isNew` and no record.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { trainingItemsOf, uuidv7, type ExerciseTemplate, type TrainingItem } from '@ft/shared';
import type { Change, UserDb } from './dexie';
import { draftStore, type EditorDraftBase } from './editorDraft';
import { MAX_TRAINING_ITEMS, saveTraining, trainingFields, updateTraining } from './entries';
import { storePhotoBytes } from './photos';
import { trackChange } from './write';

/** `pasted`: `photo: 'keep'` keeps the copied photo on saving (the twin of `MealDraft`). */
export interface TrainingDraft extends EditorDraftBase<TrainingPaste> {
  templateId: string;
  name: string;
  items: TrainingItem[];
  /** `keep` the saved photo, `remove` it, or replace it with the `pending` draft photo. */
  photo: 'keep' | 'remove' | 'pending';
}

/** The start of a training pasted from the clipboard (`trainingPaste` in `db/clipboard.ts`). */
export interface TrainingPaste {
  name: string;
  items: TrainingItem[];
  photoId: string | null;
}

/**
 * The drafts of the training editor; the slot is the training's id. A draft written by an older app version
 * may still carry `pinned` (its editor had a switch); the field is dropped on reading and never written back:
 * the pin lives on the record (`db/pins.ts`). One written before trainings had photos has no `photo`: it
 * keeps the saved one.
 */
export const trainingDrafts = draftStore<TrainingDraft>({
  name: 'trainingDraft',
  slotOf: (d) => d.templateId,
  normalize: (stored) => {
    const { pinned: _pinned, ...draft } = stored as Omit<TrainingDraft, 'photo'> & {
      photo?: TrainingDraft['photo'];
      pinned?: unknown;
    };
    return { ...draft, photo: draft.photo ?? 'keep' };
  },
});
export const trainingDraftKey = trainingDrafts.key;
export const trainingDraftPhotoKey = trainingDrafts.photoKey;
export const readTrainingDraft = trainingDrafts.read;
export const writeTrainingDraft = trainingDrafts.write;
export const clearTrainingDraft = trainingDrafts.clear;

/**
 * The pin of a saved training is its own field (`exerciseTemplates.pinned`, written only in `db/pins.ts`):
 * pinning changes the record's `updatedAt` but nothing its editor shows, so an open draft follows it.
 */
export const followTrainingDraft = trainingDrafts.follow;

export function draftFromTraining(t: ExerciseTemplate): TrainingDraft {
  return {
    templateId: t.id,
    name: t.name,
    items: trainingItemsOf(t),
    photo: 'keep',
    baseUpdatedAt: t.updatedAt,
  };
}

/**
 * What the editor shows of a saved training (name, activities, photo), without `updatedAt` and the pin:
 * the key of an editor form without a draft, so a pin (which changes `updatedAt` only) keeps the form
 * mounted (open activity, focus) while a real change from elsewhere mounts it again.
 */
export function trainingFormVersion(t: ExerciseTemplate): string {
  return JSON.stringify([t.name, trainingItemsOf(t).map(itemKey), t.photoId ?? null]);
}

const itemKey = (i: TrainingItem) =>
  JSON.stringify([i.typeKey, i.typeName, i.minutes, i.intensity, i.note?.trim() || null]);

/**
 * Whether the draft differs from the saved training (name, activities, photo). `items`: the activities it started
 * from, when they are not all of the training (one whose sport was deleted is not logged).
 */
export function isTrainingDirty(
  draft: TrainingDraft,
  t: ExerciseTemplate,
  items: readonly TrainingItem[] = trainingItemsOf(t),
): boolean {
  return (
    draft.photo !== 'keep' ||
    (draft.name.trim() || t.name) !== t.name ||
    draft.items.map(itemKey).join('|') !== items.map(itemKey).join('|')
  );
}

/**
 * "Neues Training": an empty draft under a new id, the record follows on "Speichern". With `pasted`
 * (the paste icon of the list) the draft starts as a copy of it (as `startNewMeal`). Returns the id.
 */
export async function startNewTraining(db: UserDb, pasted?: TrainingPaste): Promise<string> {
  const templateId = uuidv7();
  const start = pasted && {
    name: pasted.name.trim().slice(0, 80),
    items: pasted.items.slice(0, MAX_TRAINING_ITEMS),
    photoId: pasted.photoId,
  };
  await writeTrainingDraft(db, {
    templateId,
    name: start?.name ?? '',
    items: start?.items ?? [],
    photo: 'keep',
    isNew: true,
    ...(start && { pasted: start }),
  });
  return templateId;
}

/**
 * Stand-in for the record of a new training while only its draft exists (the editor needs one): empty,
 * or what a pasted draft started with, so the editor shows its photo (as `newMealPlaceholder`).
 */
export function newTrainingPlaceholder(templateId: string, pasted?: TrainingPaste | null): ExerciseTemplate {
  return {
    id: templateId,
    name: pasted?.name ?? '',
    typeKey: '-',
    typeName: '-',
    minutes: 30,
    intensity: 'moderate',
    note: null,
    extraItems: null,
    ...(pasted?.items.length && trainingFields(pasted.items)),
    pinned: null,
    photoId: pasted?.photoId ?? null,
    purgedAt: null,
    updatedAt: 0,
    deleted: false,
  };
}

/**
 * Whether a new training's draft holds anything of the person's own: any input on an empty one, a
 * change against what a pasted one started with.
 */
export function isNewTrainingDirty(draft: TrainingDraft): boolean {
  const start = draft.pasted ?? { name: '', items: [] };
  return (
    draft.photo !== 'keep' ||
    draft.name.trim() !== start.name.trim() ||
    draft.items.map(itemKey).join('|') !== start.items.map(itemKey).join('|')
  );
}

/**
 * Writes the draft to the training (one synced change) and drops it; a new training's draft creates
 * the record. A pending photo is stored (and queued for upload) only now, in the same transaction, so an
 * empty or vanished training leaves no orphaned photo. Returns what it wrote
 * (`undoChange`), null when the training is gone.
 */
export async function saveTrainingDraft(db: UserDb, draft: TrainingDraft): Promise<Change | null> {
  if (draft.items.length === 0) throw new Error('A saved training needs an activity');
  return db.transaction('rw', [db.exerciseTemplates, db.outbox, db.photos, db.kv], async () => {
    const change = trackChange();
    const t = await db.exerciseTemplates.get(draft.templateId);
    if (!t && draft.isNew) {
      if (!draft.name.trim()) throw new Error('A saved training needs a name');
      const photo = draft.photo === 'pending' ? await trainingDrafts.readPhoto(db, draft.templateId) : null;
      // `keep` on a pasted training keeps its photo (shared by id), `remove` drops it.
      const photoId = photo
        ? await storePhotoBytes(db, photo.bytes, photo.type)
        : draft.photo === 'keep'
          ? (draft.pasted?.photoId ?? null)
          : null;
      await saveTraining(db, { name: draft.name, items: draft.items, photoId }, draft.templateId);
    } else {
      if (!t || t.deleted) return null;
      let photoId = t.photoId;
      if (draft.photo === 'remove') photoId = null;
      if (draft.photo === 'pending') {
        const photo = await trainingDrafts.readPhoto(db, draft.templateId);
        if (photo) photoId = await storePhotoBytes(db, photo.bytes, photo.type);
      }
      if (!(await updateTraining(db, draft.templateId, { name: draft.name, items: draft.items, photoId })))
        return null;
    }
    await clearTrainingDraft(db, draft.templateId);
    return change;
  });
}

/**
 * Appends an activity to the draft of a saved training (the search with `into=training:<id>`),
 * starting a draft from the saved training when there is none. Returns false when it is gone.
 */
export async function addActivityToTraining(
  db: UserDb,
  templateId: string,
  item: TrainingItem,
): Promise<boolean> {
  return db.transaction('rw', [db.exerciseTemplates, db.kv], async () => {
    const t = await db.exerciseTemplates.get(templateId);
    const saved = await readTrainingDraft(db, templateId);
    if (!t && !saved?.isNew) return false;
    if (t?.deleted) return false;
    const draft = saved ?? draftFromTraining(t!);
    await writeTrainingDraft(db, { ...draft, items: [...draft.items, item] });
    return true;
  });
}
