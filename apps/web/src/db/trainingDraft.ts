/**
 * Unsaved edits of a saved training (its editor), like `mealDraft.ts`: nothing is written to the
 * synced `exerciseTemplates` record until "Speichern"; the draft lives on this device in `kv` so it
 * survives the way through the training search ("Aktivität hinzufügen", `/exercise?into=training:<id>`
 * → sport page → back) and a reload. "Neues Training" is a draft with `isNew` and no record.
 *
 * A new photo waits as bytes under its own key, exactly as a meal's (`mealDraftPhoto`): the draft is
 * rewritten on every keystroke, and the photo only goes to `photos` (which queues an upload) once the
 * draft is saved.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { trainingItemsOf, uuidv7, type ExerciseTemplate, type TrainingItem } from '@ft/shared';
import type { UserDb } from './dexie';
import { saveTraining, updateTraining } from './entries';
import { storePhotoBytes } from './photos';

export interface TrainingDraft {
  templateId: string;
  name: string;
  items: TrainingItem[];
  /** `keep` the saved photo, `remove` it, or replace it with the `pending` draft photo. */
  photo: 'keep' | 'remove' | 'pending';
  /** `updatedAt` of the training the draft started from (another device may change it meanwhile). */
  baseUpdatedAt?: number;
  /** "Neues Training": there is no record yet; saving creates it under `templateId`. */
  isNew?: true;
}

/** A photo picked in the editor and not saved yet (bytes, never a Blob: see `db/photos.ts`). */
export interface TrainingDraftPhoto {
  bytes: ArrayBuffer;
  type: string;
  /** When it was picked; tells a new photo apart from the previous one without comparing bytes. */
  at: number;
}

export const trainingDraftKey = (templateId: string) => `trainingDraft:${templateId}`;
export const trainingDraftPhotoKey = (templateId: string) => `trainingDraftPhoto:${templateId}`;

export function draftFromTraining(t: ExerciseTemplate): TrainingDraft {
  return {
    templateId: t.id,
    name: t.name,
    items: trainingItemsOf(t),
    photo: 'keep',
    baseUpdatedAt: t.updatedAt,
  };
}

/** Whether the training changed since the draft was started (another device, or a pull). */
export function isTrainingDraftStale(draft: TrainingDraft, t: Pick<ExerciseTemplate, 'updatedAt'>): boolean {
  return draft.baseUpdatedAt !== undefined && draft.baseUpdatedAt !== t.updatedAt;
}

const itemKey = (i: TrainingItem) =>
  JSON.stringify([i.typeKey, i.typeName, i.minutes, i.intensity, i.note?.trim() || null]);

/** Whether the draft differs from the saved training (name, activities, photo). */
export function isTrainingDirty(draft: TrainingDraft, t: ExerciseTemplate): boolean {
  return (
    draft.photo !== 'keep' ||
    (draft.name.trim() || t.name) !== t.name ||
    draft.items.map(itemKey).join('|') !== trainingItemsOf(t).map(itemKey).join('|')
  );
}

/**
 * The stored draft. A draft written by an older app version may still carry `pinned` (its editor had a
 * switch); the field is dropped here and never written back: the pin lives on the record (`db/pins.ts`).
 * One written before trainings had photos has no `photo`: it keeps the saved one.
 */
export async function readTrainingDraft(db: UserDb, templateId: string): Promise<TrainingDraft | null> {
  const row = await db.kv.get(trainingDraftKey(templateId));
  const stored = row?.value as
    (Omit<TrainingDraft, 'photo'> & { photo?: TrainingDraft['photo']; pinned?: unknown }) | undefined;
  if (!stored) return null;
  const { pinned: _pinned, ...draft } = stored;
  return { ...draft, photo: draft.photo ?? 'keep' };
}

export async function writeTrainingDraft(db: UserDb, draft: TrainingDraft): Promise<void> {
  await db.kv.put({ key: trainingDraftKey(draft.templateId), value: draft });
}

/**
 * Changes only the given fields of the stored draft, read and written in one transaction (see
 * `patchMealDraft`): a photo pick waits for compression while a field may commit meanwhile, and a whole
 * draft from an older render would undo the other change. `base` is used while none is stored.
 */
export async function patchTrainingDraft(
  db: UserDb,
  base: TrainingDraft,
  patch: Partial<Omit<TrainingDraft, 'templateId'>>,
): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const current = (await readTrainingDraft(db, base.templateId)) ?? base;
    await writeTrainingDraft(db, { ...current, ...patch });
  });
}

export async function readTrainingDraftPhoto(
  db: UserDb,
  templateId: string,
): Promise<TrainingDraftPhoto | null> {
  const row = await db.kv.get(trainingDraftPhotoKey(templateId));
  return (row?.value as TrainingDraftPhoto | undefined) ?? null;
}

export async function setTrainingDraftPhoto(
  db: UserDb,
  templateId: string,
  photo: TrainingDraftPhoto | null,
): Promise<void> {
  if (photo) await db.kv.put({ key: trainingDraftPhotoKey(templateId), value: photo });
  else await db.kv.delete(trainingDraftPhotoKey(templateId));
}

export async function clearTrainingDraft(db: UserDb, templateId: string): Promise<void> {
  await db.kv.bulkDelete([trainingDraftKey(templateId), trainingDraftPhotoKey(templateId)]);
}

/** "Neues Training": an empty draft under a new id, the record follows on "Speichern". Returns the id. */
export async function startNewTraining(db: UserDb): Promise<string> {
  const templateId = uuidv7();
  await writeTrainingDraft(db, { templateId, name: '', items: [], photo: 'keep', isNew: true });
  return templateId;
}

/** Stand-in for the record of a new training while only its draft exists (the editor needs one). */
export function newTrainingPlaceholder(templateId: string): ExerciseTemplate {
  return {
    id: templateId,
    name: '',
    typeKey: '-',
    typeName: '-',
    minutes: 30,
    intensity: 'moderate',
    note: null,
    extraItems: null,
    pinned: null,
    photoId: null,
    purgedAt: null,
    updatedAt: 0,
    deleted: false,
  };
}

/**
 * Writes the draft to the training (one synced change) and drops it; a new training's draft creates
 * the record. A pending photo is stored (and queued for upload) only now, in the same transaction, so an
 * empty or vanished training leaves no orphaned photo. Returns false when the training is gone.
 */
export async function saveTrainingDraft(db: UserDb, draft: TrainingDraft): Promise<boolean> {
  if (draft.items.length === 0) throw new Error('A saved training needs an activity');
  return db.transaction('rw', [db.exerciseTemplates, db.outbox, db.photos, db.kv], async () => {
    const t = await db.exerciseTemplates.get(draft.templateId);
    if (!t && draft.isNew) {
      if (!draft.name.trim()) throw new Error('A saved training needs a name');
      const photo = draft.photo === 'pending' ? await readTrainingDraftPhoto(db, draft.templateId) : null;
      const photoId = photo ? await storePhotoBytes(db, photo.bytes, photo.type) : null;
      await saveTraining(db, { name: draft.name, items: draft.items, photoId }, draft.templateId);
    } else {
      if (!t || t.deleted) return false;
      let photoId = t.photoId;
      if (draft.photo === 'remove') photoId = null;
      if (draft.photo === 'pending') {
        const photo = await readTrainingDraftPhoto(db, draft.templateId);
        if (photo) photoId = await storePhotoBytes(db, photo.bytes, photo.type);
      }
      if (!(await updateTraining(db, draft.templateId, { name: draft.name, items: draft.items, photoId })))
        return false;
    }
    await clearTrainingDraft(db, draft.templateId);
    return true;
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
