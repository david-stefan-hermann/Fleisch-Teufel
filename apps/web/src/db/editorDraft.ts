/**
 * The device draft of an editor of a saved thing (saved meal, `mealDraft.ts`; saved training,
 * `trainingDraft.ts`; own food, `foodDraft.ts`): one store for every kind. Nothing is written to the synced record until "Speichern";
 * the draft lives on this device in `kv`, so it survives the way through a search and back, and a reload.
 *
 * A draft lies in a slot: `<name>:<slot>` in `kv`. `slotOf` reads the slot from the draft itself. For the
 * editor of a record the slot is the record's id; a second kind of draft over the same record takes a store
 * with a name (and slots) of its own, so the two never meet.
 *
 * A picked photo waits as bytes under its own key (`<name>Photo:<slot>`): the draft itself is rewritten on
 * every keystroke, and the photo only goes to `photos` (which queues an upload) once the draft is saved.
 *
 * Each kind keeps in its file what differs: the fields, the start from a record, what counts as a change,
 * and the save, which writes a table of its own. The page side is `hooks/useEditorDraft.ts` and
 * `hooks/useDraftLeave.ts`.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { uuidv7Timestamp } from '@ft/shared';
import type { UserDb } from './dexie';
import type { DraftPhoto } from './draftPhotos';
import { dropPhotoJob } from './photoJobs';

/**
 * The version of what an editor shows: `updatedAt` of its record, or for an editor over several records a text
 * that names each with its own (`recordsVersion`: `readOwnFood`, `groupVersion`).
 */
export type RecordVersion = number | string;

/**
 * The version of several records: each one named with its own, in any order. A changed, added or missing record
 * always gives another text; a sum could stay the same over two changes of devices with different clocks.
 */
export const recordsVersion = (records: readonly { id: string; updatedAt: number }[]): string =>
  records
    .map((r) => `${r.id}:${r.updatedAt}`)
    .sort()
    .join(' ');

/** What every editor draft carries beside its own fields. `Start`: what a new draft can begin with. */
export interface EditorDraftBase<Start = unknown> {
  /**
   * The version of the record the draft started from. Differs from the current record when another device
   * changed it meanwhile: the editor then asks before the draft overwrites that (older drafts: unset).
   */
  baseUpdatedAt?: RecordVersion;
  /**
   * The base the open editor form was mounted with, kept when a pin moves `baseUpdatedAt` along (`follow`):
   * the form is keyed by it and stays mounted (open row, focus). Only a kind whose pin is a field of the
   * record needs it (training).
   */
  formBase?: RecordVersion;
  /** A new thing: there is no record yet, saving creates it. */
  isNew?: true;
  /**
   * What a new draft started with (pasted on the list). The editor compares against it, so an untouched
   * paste leaves without a question and stores nothing.
   */
  pasted?: Start;
}

/** The stored drafts of one kind (`draftStore`). */
export interface DraftStore<D extends EditorDraftBase> {
  key(slot: string): string;
  photoKey(slot: string): string;
  read(db: UserDb, slot: string): Promise<D | null>;
  write(db: UserDb, draft: D): Promise<void>;
  /**
   * Changes only the given fields of the stored draft, read and written in one transaction: an editor
   * writes from async handlers (a photo pick waits for compression while a field commits), and a whole
   * draft from an older render would undo the other change. `base` is used while none is stored.
   */
  patch(db: UserDb, base: D, patch: Partial<D>): Promise<void>;
  /** Drops the draft and its picked photo, also one still on its way (`photoJobs.ts`). */
  clear(db: UserDb, slot: string): Promise<void>;
  readPhoto(db: UserDb, slot: string): Promise<DraftPhoto | null>;
  /** Stores a picked photo, or drops it (null). */
  setPhoto(db: UserDb, slot: string, photo: DraftPhoto | null): Promise<void>;
  /**
   * After a write that changes the record's `updatedAt` but nothing its editor shows (a pin that is a field
   * of the record): a draft based on the version before moves its base to the one after, so the editor shows
   * no `ConflictBanner` for it. A draft based on another version stays: that change came from elsewhere.
   * Runs inside the caller's transaction.
   */
  follow(db: UserDb, slot: string, before: number, after: number): Promise<void>;
}

export function draftStore<D extends EditorDraftBase>({
  name,
  slotOf,
  normalize = (stored) => stored as D,
}: {
  /** The prefix of the keys in `kv`; drafts on devices lie under it, so it never changes. */
  name: string;
  slotOf: (draft: D) => string;
  /** Reads a stored draft, also one an older app version wrote. */
  normalize?: (stored: unknown) => D;
}): DraftStore<D> {
  const key = (slot: string) => `${name}:${slot}`;
  const photoKey = (slot: string) => `${name}Photo:${slot}`;
  const read = async (db: UserDb, slot: string) => {
    const row = await db.kv.get(key(slot));
    return row?.value ? normalize(row.value) : null;
  };
  const write = async (db: UserDb, draft: D) => {
    await db.kv.put({ key: key(slotOf(draft)), value: draft });
  };
  return {
    key,
    photoKey,
    read,
    write,
    async patch(db, base, patch) {
      await db.transaction('rw', db.kv, async () => {
        const current = (await read(db, slotOf(base))) ?? base;
        await write(db, { ...current, ...patch });
      });
    },
    async clear(db, slot) {
      dropPhotoJob(key(slot));
      await db.kv.bulkDelete([key(slot), photoKey(slot)]);
    },
    async readPhoto(db, slot) {
      const row = await db.kv.get(photoKey(slot));
      return (row?.value as DraftPhoto | undefined) ?? null;
    },
    async setPhoto(db, slot, photo) {
      if (photo) await db.kv.put({ key: photoKey(slot), value: photo });
      else await db.kv.delete(photoKey(slot));
    },
    async follow(db, slot, before, after) {
      const draft = await read(db, slot);
      if (!draft || draft.isNew || draft.baseUpdatedAt !== before) return;
      await write(db, { ...draft, baseUpdatedAt: after, formBase: draft.formBase ?? before });
    },
  };
}

/**
 * The slot of a draft that belongs to one visit of a page (`hooks/useLogVisit.ts`): what is changed while logging a
 * saved thing counts for that logging only. `visit` is a uuid v7.
 */
export const visitSlot = (id: string, visit: string) => `${id}:${visit}`;

const SAVED = 'saved:';

/**
 * The parts of a saved thing with keys that say which one each is (`partOf`: its food, its sport; and the how
 * manieth of it): "Wiederherstellen" while logging finds the missing ones by them, also after the saved thing changed.
 */
export function savedParts<T>(parts: readonly T[], partOf: (part: T) => string): (T & { key: string })[] {
  const seen = new Map<string, number>();
  return parts.map((part) => {
    const of = partOf(part);
    const n = seen.get(of) ?? 0;
    seen.set(of, n + 1);
    return { ...part, key: `${SAVED}${of}#${n}` };
  });
}

/** Which part of the saved thing this one is; null for one added for this entry. */
export const savedKeyOf = (part: { key?: string }): string | null =>
  part.key?.startsWith(SAVED) ? part.key : null;

const LOST_VISIT_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the drafts of visits begun more than a day ago: nothing leads back to them (the app was ended there).
 * `current`, the visit of the page that asks, stays however old it is (an app left open over a day).
 */
export async function pruneVisitDrafts<D extends EditorDraftBase>(
  db: UserDb,
  drafts: DraftStore<D>,
  current: string | null = null,
  now = Date.now(),
): Promise<void> {
  const keys = await db.kv.where('key').startsWithAnyOf(drafts.key(''), drafts.photoKey('')).primaryKeys();
  const lost = keys.filter((key) => {
    const visit = key.slice(key.lastIndexOf(':') + 1);
    return visit !== current && uuidv7Timestamp(visit) < now - LOST_VISIT_MS;
  });
  if (lost.length) await db.kv.bulkDelete(lost);
}

/** Whether the record changed since the draft was started (another device, or a pull). */
export function isDraftStale(draft: EditorDraftBase, record: { updatedAt: RecordVersion }): boolean {
  return draft.baseUpdatedAt !== undefined && draft.baseUpdatedAt !== record.updatedAt;
}
