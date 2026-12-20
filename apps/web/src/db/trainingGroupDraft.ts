/**
 * Unsaved edits of a logged training package (the activities logged together from a saved training,
 * one `groupId`), edited on `/diary-training/$groupId`. The training counterpart of `groupDraft.ts`:
 * nothing touches the synced entries until "Änderungen übernehmen"; the draft lives on this device in
 * `kv` so it survives the way through the training search and a reload.
 *
 * Saving changes only these entries, never the saved training they came from; only "Als Training
 * speichern" (`saveTrainingGroupAsTraining`) writes a saved training, on purpose.
 *
 * Computed kcal follow the weight of the package's day (`readTrainingWeight`, plan
 * "trainingspaket-seite" F3): an activity whose duration and intensity stay keeps its stored MET,
 * `weightKg` and `kcal`; a changed one is computed again with the day's weight. Typed kcal stay.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  groupTrainingEntries,
  isAutoTrainingKcal,
  trainingKcal,
  type ExerciseEntry,
  type ISODate,
  type Intensity,
  type TrainingItem,
  type TrainingRow,
  uuidv7,
} from '@ft/shared';
import type { UserDb } from './dexie';
import {
  liveTrainings,
  readTrainingWeight,
  renumberTrainingDay,
  saveTraining,
  trainingRowKey,
  updateTraining,
} from './entries';
import { groupVersion } from './groupDraft';
import { deleteRecord, patchRecord, saveRecord } from './write';

/** What an activity stored when it was logged: kept while its duration and intensity stay. */
export interface StoredTrainingValues {
  minutes: number;
  intensity: Intensity;
  met: number;
  weightKg: number;
  kcal: number;
}

/** An activity of the draft; `entryId` links it to its entry, null for one added on the page. */
export interface TrainingGroupDraftItem {
  /** The entry it edits; null for an activity added on the page. */
  entryId: string | null;
  typeKey: string;
  /** The sport's name as the entry stores it (`ExerciseEntry.name`). */
  name: string;
  /** Null while the field holds no valid duration. */
  minutes: number | null;
  intensity: Intensity;
  /** MET of sport and intensity; set by the page when the intensity changes (a deleted sport keeps the entry's). */
  met: number;
  /** The entry's values as logged (null for an added activity): kept while minutes and intensity are unchanged. */
  stored: StoredTrainingValues | null;
  note: string;
  /** Typed kcal (`isAutoTrainingKcal` false at the start); null = computed. */
  own: number | null;
}

export interface TrainingGroupDraft {
  groupId: string;
  /** Day of the package (the entries are looked up by date). */
  date: ISODate;
  items: TrainingGroupDraftItem[];
  /** `groupVersion` of the entries the draft started from (see `GroupDraft.baseUpdatedAt`). */
  baseUpdatedAt?: number;
}

export const trainingGroupDraftKey = (groupId: string) => `trainingGroupDraft:${groupId}`;

/** Live trainings of a package on its day (never steps), in diary order. */
export async function trainingGroupEntries(
  db: UserDb,
  groupId: string,
  date: ISODate,
): Promise<ExerciseEntry[]> {
  return (await liveTrainings(db, date))
    .filter((e) => e.groupId === groupId)
    .sort((a, b) => a.loggedAt - b.loggedAt);
}

const storedOf = (e: ExerciseEntry): StoredTrainingValues => ({
  minutes: e.minutes,
  intensity: e.intensity,
  met: e.met,
  weightKg: e.weightKg,
  kcal: e.kcal,
});

/** Draft of the package as logged: typed kcal recognised by `isAutoTrainingKcal`. */
export function draftFromTrainingEntries(entries: readonly ExerciseEntry[]): TrainingGroupDraft {
  const first = entries[0]!;
  return {
    groupId: first.groupId!,
    date: first.date,
    items: entries.map((e) => ({
      entryId: e.id,
      typeKey: e.typeKey,
      name: e.name,
      minutes: e.minutes,
      intensity: e.intensity,
      met: e.met,
      stored: storedOf(e),
      note: e.note ?? '',
      own: isAutoTrainingKcal(e) ? null : e.kcal,
    })),
    baseUpdatedAt: groupVersion(entries),
  };
}

/** Whether the package's entries changed since the draft was started (another device, or a pull). */
export function isTrainingGroupDraftStale(
  draft: TrainingGroupDraft,
  entries: readonly { updatedAt: number }[],
): boolean {
  return draft.baseUpdatedAt !== undefined && draft.baseUpdatedAt !== groupVersion(entries);
}

export async function readTrainingGroupDraft(
  db: UserDb,
  groupId: string,
): Promise<TrainingGroupDraft | null> {
  const row = await db.kv.get(trainingGroupDraftKey(groupId));
  return (row?.value as TrainingGroupDraft | undefined) ?? null;
}

export async function writeTrainingGroupDraft(db: UserDb, draft: TrainingGroupDraft): Promise<void> {
  await db.kv.put({ key: trainingGroupDraftKey(draft.groupId), value: draft });
}

/**
 * Lets an open draft of the package follow a change this device made to its entries outside the page
 * (a pin attaching `templateId`, and its undo): when the draft was based on the entries as they were
 * (`before`, their `groupVersion` then), it takes their new version as its base, so the page does not
 * see a change from another device. The twin of `followGroupDraft`; the draft holds no `templateId`,
 * so only the base moves.
 */
export async function followTrainingGroupDraft(
  db: UserDb,
  groupId: string,
  date: ISODate,
  before: number,
): Promise<void> {
  const draft = await readTrainingGroupDraft(db, groupId);
  if (!draft || draft.baseUpdatedAt !== before) return;
  const baseUpdatedAt = groupVersion(await trainingGroupEntries(db, groupId, date));
  await writeTrainingGroupDraft(db, { ...draft, baseUpdatedAt });
}

export async function clearTrainingGroupDraft(db: UserDb, groupId: string): Promise<void> {
  await db.kv.delete(trainingGroupDraftKey(groupId));
}

/** An activity "Aktivität hinzufügen" brings from the sport page (`into=tgroup:<id>`). */
export type AddedTrainingActivity = Pick<
  TrainingGroupDraftItem,
  'typeKey' | 'name' | 'intensity' | 'met' | 'note'
> & {
  minutes: number;
};

/**
 * Appends an activity to the draft of a logged package ("Aktivität hinzufügen" through the training
 * search, `into=tgroup:<id>`), starting a draft from the package's entries when there is none; the
 * counterpart of `addActivityToTraining` and `addItemToGroupDraft`. The activity has no entry yet
 * (`entryId` and `stored` null) and computed kcal: the page and the save compute them with the weight
 * of the package's day (`itemKcal`, `readTrainingWeight`). Returns false when the package is gone.
 */
export async function addActivityToTrainingGroup(
  db: UserDb,
  groupId: string,
  date: ISODate,
  activity: AddedTrainingActivity,
): Promise<boolean> {
  return db.transaction('rw', [db.exerciseEntries, db.kv], async () => {
    const entries = await trainingGroupEntries(db, groupId, date);
    if (entries.length === 0) return false;
    const draft = (await readTrainingGroupDraft(db, groupId)) ?? draftFromTrainingEntries(entries);
    const item: TrainingGroupDraftItem = { ...activity, entryId: null, stored: null, own: null };
    await writeTrainingGroupDraft(db, { ...draft, items: [...draft.items, item] });
    return true;
  });
}

const noteOf = (i: Pick<TrainingGroupDraftItem, 'note'>) => i.note.trim() || null;

const itemKey = (i: TrainingGroupDraftItem) =>
  JSON.stringify([i.entryId, i.typeKey, i.minutes, i.intensity, noteOf(i), i.own]);

/** Whether the draft differs from the logged entries (activities, durations, intensities, notes, typed kcal). */
export function isTrainingGroupDirty(draft: TrainingGroupDraft, entries: readonly ExerciseEntry[]): boolean {
  const saved = draftFromTrainingEntries(entries);
  return draft.items.map(itemKey).join('|') !== saved.items.map(itemKey).join('|');
}

/** Whether an activity still has the duration and intensity it was logged with. */
const unchanged = (
  item: Pick<TrainingGroupDraftItem, 'minutes' | 'intensity' | 'stored'>,
): item is { minutes: number; intensity: Intensity; stored: StoredTrainingValues } =>
  !!item.stored && item.minutes === item.stored.minutes && item.intensity === item.stored.intensity;

/**
 * The kcal of an activity (page and save alike): the typed ones; while duration and intensity equal the
 * entry's, its stored kcal (computed again from its stored MET and weight when the typed value was reset);
 * else `trainingKcal` of its MET with `dayKg`, the weight of the package's day (`trainingWeight`).
 */
export function itemKcal(
  item: Pick<TrainingGroupDraftItem, 'minutes' | 'intensity' | 'met' | 'stored' | 'own'>,
  dayKg: number,
): number {
  if (item.own !== null) return Math.round(item.own);
  if (unchanged(item))
    return isAutoTrainingKcal(item.stored)
      ? item.stored.kcal
      : trainingKcal(item.stored.met, item.stored.weightKg, item.minutes);
  return item.minutes ? trainingKcal(item.met, dayKg, item.minutes) : 0;
}

/**
 * Writes the draft to the package's entries and drops it:
 * - a kept activity is written only when something differs: a changed duration or intensity writes
 *   minutes, intensity, MET, the day's weight and the kcal (`itemKcal`); a note or typed kcal only
 *   change writes that field alone; an unchanged one is not written (its `weightKg` and `kcal` stay),
 * - removed ones are deleted (soft),
 * - added ones become new entries of the package (its saved training, the day's weight) after its last
 *   activity, and the day's order is renumbered like `reorderTrainings`,
 * - an activity whose entry was deleted meanwhile is skipped (a deletion is never undone from a draft).
 * The saved training is never touched. Returns false when the package is gone. Throws for an empty
 * draft or an activity without a duration.
 */
export async function saveTrainingGroupDraft(db: UserDb, draft: TrainingGroupDraft): Promise<boolean> {
  return (await writeTrainingGroup(db, draft, null)) !== null;
}

/** How "Als Training speichern" on the package page treats the saved training (`SaveTrainingDialog`). */
export interface TrainingGroupAsTraining {
  /** `new`: a new saved training; `update`: the one the package was logged from takes over the activities. */
  mode: 'new' | 'update';
  /** Name of a new training (an update keeps the training's name). */
  name: string;
}

/**
 * "Als Training speichern" on the package page: the activities the page shows (the draft) become a
 * saved training and the entries take over the draft like `saveTrainingGroupDraft`. `update` replaces
 * the activities of the package's saved training (name, pin and photo stay); `new`, and `update` of one
 * deleted meanwhile (a deletion is never undone from a draft), saves a new training (unpinned, no photo)
 * and every entry of the package gets its `templateId`. Days logged before stay as they are. Returns the
 * saved training's id, or null when the package is gone.
 */
export async function saveTrainingGroupAsTraining(
  db: UserDb,
  draft: TrainingGroupDraft,
  asTraining: TrainingGroupAsTraining,
): Promise<string | null> {
  return writeTrainingGroup(db, draft, asTraining);
}

/** An activity of the draft as an activity of a saved training. */
const trainingItem = (i: TrainingGroupDraftItem & { minutes: number }): TrainingItem => ({
  typeKey: i.typeKey,
  typeName: i.name,
  minutes: i.minutes,
  intensity: i.intensity,
  note: noteOf(i),
});

const inPackage = (r: TrainingRow<ExerciseEntry>, groupId: string) =>
  r.kind === 'group' ? r.groupId === groupId : r.entry.groupId === groupId;

/**
 * `saveTrainingGroupDraft` and `saveTrainingGroupAsTraining` in one transaction; returns the package's
 * saved training id ('' without).
 */
async function writeTrainingGroup(
  db: UserDb,
  draft: TrainingGroupDraft,
  asTraining: TrainingGroupAsTraining | null,
): Promise<string | null> {
  if (draft.items.length === 0) throw new Error('A training package needs at least one activity');
  const items = draft.items.map((i) => {
    if (!i.minutes) throw new Error('Every activity needs a duration');
    return { ...i, minutes: i.minutes };
  });
  return db.transaction(
    'rw',
    [db.exerciseEntries, db.exerciseTemplates, db.weightEntries, db.outbox, db.kv],
    async () => {
      const entries = await trainingGroupEntries(db, draft.groupId, draft.date);
      const first = entries[0];
      if (!first) return null;
      const dayKg = (await readTrainingWeight(db, first.date)).kg;
      const rowsBefore = groupTrainingEntries(await liveTrainings(db, first.date));

      let templateId = first.templateId ?? null;
      if (asTraining) {
        const template = templateId ? await db.exerciseTemplates.get(templateId) : undefined;
        const saved = items.map(trainingItem);
        // A deleted training is never revived from a draft: "update" of one deleted meanwhile saves a new one.
        if (!(
          asTraining.mode === 'update' &&
          template &&
          (await updateTraining(db, template.id, { items: saved }))
        ))
          templateId = await saveTraining(db, { name: asTraining.name, items: saved });
      }

      const byId = new Map(entries.map((e) => [e.id, e]));
      const kept = new Set<string>();
      let loggedAt = Math.max(...entries.map((e) => e.loggedAt));
      let added = false;
      for (const item of items) {
        const prev = item.entryId ? byId.get(item.entryId) : undefined;
        if (prev) {
          kept.add(prev.id);
          // Compared with the entry as it is now, so "Meine Änderungen behalten" keeps the draft's values.
          const current = { ...item, stored: storedOf(prev) };
          const kcal = itemKcal(current, dayKg);
          const note = noteOf(item);
          const patch: Partial<Omit<ExerciseEntry, 'id' | 'updatedAt'>> = unchanged(current)
            ? {
                ...(note !== (prev.note ?? null) && { note }),
                ...(kcal !== prev.kcal && { kcal }),
              }
            : {
                minutes: item.minutes,
                intensity: item.intensity,
                met: item.met,
                weightKg: dayKg,
                kcal,
                note,
              };
          if (asTraining && templateId !== (prev.templateId ?? null)) patch.templateId = templateId;
          if (Object.keys(patch).length) await patchRecord(db, 'exerciseEntries', prev.id, patch);
          continue;
        }
        // Its entry was deleted meanwhile (another device): a deletion is never undone from a draft.
        if (item.entryId) continue;
        // Added on the page: a new entry of the same package.
        added = true;
        await saveRecord(db, 'exerciseEntries', {
          id: uuidv7(),
          date: first.date,
          loggedAt: ++loggedAt,
          typeKey: item.typeKey,
          name: item.name,
          minutes: item.minutes,
          intensity: item.intensity,
          met: item.met,
          weightKg: dayKg,
          kcal: itemKcal({ ...item, stored: null }, dayKg),
          note: noteOf(item),
          templateId,
          groupId: first.groupId,
          steps: null,
          distanceM: null,
        });
      }
      for (const e of entries) if (!kept.has(e.id)) await deleteRecord(db, 'exerciseEntries', e.id);

      if (added) {
        // The package keeps its place in the card; its new activities may share a `loggedAt` with the next row.
        const rowsAfter = groupTrainingEntries(await liveTrainings(db, first.date));
        const own = rowsAfter.find((r) => inPackage(r, draft.groupId));
        const keys = rowsBefore.map((r) =>
          inPackage(r, draft.groupId) && own ? trainingRowKey(own) : trainingRowKey(r),
        );
        await renumberTrainingDay(db, first.date, [...new Set(keys)]);
      }
      await clearTrainingGroupDraft(db, draft.groupId);
      return templateId ?? '';
    },
  );
}
