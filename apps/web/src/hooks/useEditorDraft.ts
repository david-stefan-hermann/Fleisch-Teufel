import type { Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useDb } from '@/app/session';
import type { UserDb } from '@/db/dexie';
import type { DraftPhoto } from '@/db/draftPhotos';
import { usePhotoComing } from '@/hooks/useAfterPhoto';
import { isDraftStale, type DraftStore, type EditorDraftBase, type RecordVersion } from '@/db/editorDraft';

/** A saved thing with an editor, as the page has it (a placeholder for a new one). */
interface EditedRecord {
  id: string;
  updatedAt: RecordVersion;
  deleted: boolean;
}

/** What one kind of editor tells the shared hooks (a constant of its page). */
export interface EditorKind<R extends EditedRecord, D extends EditorDraftBase> {
  drafts: DraftStore<D>;
  /** The tables `stored` and `current` read; `kv` comes by itself. */
  tables: (db: UserDb) => Table[];
  /** The record as the editor shows it. */
  stored: (db: UserDb, id: string) => Promise<R | undefined>;
  /** The stored draft as the editor shows it (the meal's ingredients with their foods as they are now). */
  current?: (db: UserDb, draft: D) => Promise<D>;
  /** The draft of an unchanged record. */
  start: (record: R) => D;
  /** Whether the draft holds a change of the person's own. */
  isDirty: (draft: D, record: R) => boolean;
  /**
   * What makes a form without a draft start again: `updatedAt`, or for a kind whose pin is a field of the
   * record only what the form shows, so a pin keeps the form mounted.
   */
  version: (record: R) => string;
}

/** The record changed on another device while the draft holds changes: the two answers of `ConflictBanner`. */
export interface DraftConflict {
  reload: () => void;
  keep: () => void;
}

/**
 * The loader of an editor over a device draft (`db/editorDraft.ts`), the part above the form: it waits for
 * the draft, drops one that is only old (the record changed, the draft holds no change) and reports a
 * conflict for one with changes. Null while the form cannot be mounted yet (nothing is shown: it reads from
 * the device); else the props of the form and its `key`.
 *
 * Record, draft and picked photo are read in one transaction: a pin writes the record and moves the draft's
 * base in one transaction (`follow`), and separate live queries could show the new record with the old draft
 * for a moment (a conflict that is none).
 *
 * `slot`: where the draft lies in the store; it need not be the record's id. `shown`: the record as the page
 * has it, also the placeholder of a new thing.
 */
export function useEditorDraft<R extends EditedRecord, D extends EditorDraftBase>(
  kind: EditorKind<R, D>,
  slot: string,
  shown: R,
) {
  const db = useDb();
  const { drafts } = kind;
  const coming = usePhotoComing(drafts.key(slot));
  const read = useLiveQuery(
    () =>
      db.transaction('r', [...kind.tables(db), db.kv], async () => {
        const stored = await kind.stored(db, shown.id);
        const draft = await drafts.read(db, slot);
        return {
          stored,
          draft: draft && kind.current ? await kind.current(db, draft) : draft,
          photo: await drafts.readPhoto(db, slot),
        };
      }),
    [db, kind, slot, shown.id],
  );
  // A new thing has no record yet: the page's placeholder stands in.
  const record = read?.stored && !read.stored.deleted ? read.stored : shown;
  const draft = read?.draft;
  const photo = read?.photo ?? null;
  const stale = !!draft && !draft.isNew && isDraftStale(draft, record);
  const conflict = stale && (kind.isDirty(draft, record) || photo !== null || coming);
  const drop = stale && !conflict;
  useEffect(() => {
    if (drop) void drafts.clear(db, slot);
  }, [drop, drafts, db, slot]);
  // The version a form without a draft was mounted on. A write that changes nothing the form shows (a pin)
  // keeps it mounted (open row, focus); its first change starts the draft with that base as `formBase`
  // (`useDraftForm`), so the key holds. A change from elsewhere, or a draft that went (reloaded, dropped),
  // mounts the form again on the current version.
  const version = kind.version(record);
  const [mounted, setMounted] = useState({ version, base: record.updatedAt, hadDraft: !!draft });
  if (read && !draft && (mounted.hadDraft || mounted.version !== version))
    setMounted({ version, base: record.updatedAt, hadDraft: false });
  if (draft && !mounted.hadDraft) setMounted({ ...mounted, hadDraft: true });
  // Mount only once the device answered, or the form would start from the record and miss the draft.
  if (!read || drop) return null;
  return {
    key: `${record.id}:${draft ? (draft.formBase ?? draft.baseUpdatedAt ?? 'draft') : mounted.base}`,
    record,
    initial: draft ?? kind.start(record),
    photo,
    /** A stored draft was there: the form goes on with it. */
    fromDraft: !!draft,
    conflict:
      draft && conflict
        ? ({
            reload: () => void drafts.clear(db, slot),
            keep: () => void drafts.write(db, { ...draft, baseUpdatedAt: record.updatedAt }),
          } satisfies DraftConflict)
        : null,
  };
}

/** What the form of an editor gets from `useEditorDraft` (without its `key`). */
export interface EditorFormProps<R, D> {
  record: R;
  initial: D;
  photo: DraftPhoto | null;
  fromDraft: boolean;
  conflict: DraftConflict | null;
}

/**
 * The draft inside the form, written through: local state for smooth typing, the `kv` draft for surviving
 * navigation. `commit` takes only the changed fields, on top of the current state and the stored draft: a
 * handler that finishes late (a photo pick) must not bring back what another change replaced meanwhile.
 * `setDraft` changes the state alone (a wheel that still turns).
 */
export function useDraftForm<R extends EditedRecord, D extends EditorDraftBase>(
  kind: EditorKind<R, D>,
  initial: D | (() => D),
  record: R,
) {
  const db = useDb();
  const [draft, setDraft] = useState(initial);
  const commit = (patch: Partial<D>) => {
    setDraft((d) => ({ ...d, ...patch }));
    // Without a stored draft the first change starts one on the record as it is now: a pin since the form
    // mounted moved its `updatedAt` (the form stayed mounted), and the older base would be a conflict. The
    // form's own base goes into `formBase`, the key it is mounted with.
    const base = draft.baseUpdatedAt;
    void kind.drafts.patch(
      db,
      draft.isNew || base === record.updatedAt
        ? draft
        : { ...draft, baseUpdatedAt: record.updatedAt, formBase: draft.formBase ?? base },
      patch,
    );
  };
  return { draft, setDraft, commit };
}
