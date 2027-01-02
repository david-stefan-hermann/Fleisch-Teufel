import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useDb } from '@/app/session';
import { clipboardExpired } from '@/db/clipboard';
import type { UserDb } from '@/db/dexie';
import { notify } from '@/lib/notify';
import { notifyNewer } from '@/lib/notifyChanged';
import { emptyQuickEntry, quickEntryChanged, type QuickEntryState } from './QuickEntryFields';

/**
 * What was typed under "Eingeben" and not logged yet: one draft per device in `kv`, never synced and without a day or
 * a meal (those come from where the form is opened). It expires like the clipboard, `CLIPBOARD_TTL_MS` after its last
 * change (`changedAt`, the twin of `copiedAt`); opening the form does not extend it.
 */
export interface QuickDraft {
  entry: QuickEntryState;
  changedAt: number;
}

export const QUICK_DRAFT_KEY = 'quickDraft';

/** Anything stands in the fields. */
const isTyped = (entry: QuickEntryState) => quickEntryChanged(entry, emptyQuickEntry());

const expired = (draft: QuickDraft, now: number) => clipboardExpired({ copiedAt: draft.changedAt }, now);

/** The draft, null without one or when it expired. Never writes: it runs inside live queries. */
export async function readQuickDraft(db: UserDb, now = Date.now()): Promise<QuickDraft | null> {
  const draft = (await db.kv.get(QUICK_DRAFT_KEY))?.value as QuickDraft | undefined;
  return draft && !expired(draft, now) ? draft : null;
}

/** Stores what the form holds; emptied fields drop the draft. */
export async function writeQuickDraft(db: UserDb, entry: QuickEntryState, now = Date.now()): Promise<void> {
  if (!isTyped(entry)) return clearQuickDraft(db);
  await db.kv.put({ key: QUICK_DRAFT_KEY, value: { entry, changedAt: now } satisfies QuickDraft });
}

export async function clearQuickDraft(db: UserDb): Promise<void> {
  await db.kv.delete(QUICK_DRAFT_KEY);
}

/** Deletes an expired draft; one written meanwhile stays (as `pruneClipboard`). */
export async function pruneQuickDraft(db: UserDb, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const draft = (await db.kv.get(QUICK_DRAFT_KEY))?.value as QuickDraft | undefined;
    if (draft && expired(draft, now)) await clearQuickDraft(db);
  });
}

/** "Rückgängig" of "Entwurf löschen": false when something was typed since, which stays. */
async function restoreQuickDraft(db: UserDb, entry: QuickEntryState): Promise<boolean> {
  return db.transaction('rw', db.kv, async () => {
    if (await readQuickDraft(db)) return false;
    await writeQuickDraft(db, entry);
    return true;
  });
}

const NOTHING = { entry: null, seen: 0 };

/**
 * The form "Eingeben" over its draft. `open`: the form shows; each opening reads the draft anew, and only then its age
 * counts: what stands in the open form is never taken away.
 */
export function useQuickDraft(open: boolean) {
  const db = useDb();
  useEffect(() => void pruneQuickDraft(db), [db]);
  // Read before it opens too: without a draft the form stands at once, in the tap that opens it (the iPhone shows its
  // keyboard only then).
  const read = useLiveQuery(async () => ({ open, draft: await readQuickDraft(db) }), [db, open]);
  // What the form holds, null while that is nothing, and the time of the last change it knows of: a draft after that
  // ("Rückgängig") shows in the empty form, a late read of one typed and deleted here does not.
  const [form, setForm] = useState<{ entry: QuickEntryState | null; seen: number }>(NOTHING);
  if (!open && form !== NOTHING) setForm(NOTHING);
  const ready = open && !!read?.open;
  const draft = ready && !form.entry && read.draft && read.draft.changedAt > form.seen ? read.draft : null;
  if (draft) setForm({ entry: draft.entry, seen: draft.changedAt });
  const entry =
    form.entry ?? draft?.entry ?? (ready || (open && read && !read.draft) ? emptyQuickEntry() : null);

  const setEntry = (next: QuickEntryState) => {
    const now = Date.now();
    setForm({ entry: isTyped(next) ? next : null, seen: now });
    void writeQuickDraft(db, next, now);
  };
  return {
    /** What the form shows; null while the device is read. */
    entry,
    setEntry,
    /** "Entwurf löschen"; null while nothing was typed. */
    remove: form.entry
      ? async () => {
          const was = form.entry!;
          await clearQuickDraft(db);
          setForm({ entry: null, seen: Date.now() });
          notify.undo(
            'Entwurf gelöscht',
            () => void restoreQuickDraft(db, was).then((back) => !back && notifyNewer('Entwurf')),
          );
        }
      : null,
    /** What was typed is stored elsewhere by now (logged, queued): the draft goes, the form still shows it. */
    done: () => clearQuickDraft(db),
  };
}
