import { type DayNote, type ISODate } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { IconDone } from '@/components/icons';
import { useEffect, useId, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';
import { TextLink } from '@/components/tappable';
import { useDb } from '@/app/session';
import { TextAreaField } from '@/components/Field';
import { Footnote } from '@/components/Footnote';
import { Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { joined, undoChange } from '@/db/change';
import type { Change, UserDb } from '@/db/dexie';
import { completeDays, reopenDays, saveDayNote } from '@/db/notes';
import { useDayNote, useOpenPastDays } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { errorMessage } from '@/lib/api';
import { fmtTime } from '@/lib/format';

/** Longest note the schema accepts. */
export const NOTE_MAX_LENGTH = 5000;
const SAVE_DELAY_MS = 700;

/** What the form still has to save. */
interface Unsaved {
  /** The text typed and not saved yet; null: nothing waits. */
  text: string | null;
  /**
   * Since the text began to get shorter: the text and the stored note at that moment, and what the saves wrote
   * together. A note deleted word by word with pauses is saved on the way, and "Rückgängig" brings the whole
   * text back, not its rest.
   */
  deleting: { from: string; stored: string; change: Change | null } | null;
}

export function NoteCard({ date }: { date: ISODate }) {
  const note = useDayNote(date);
  if (note === undefined) return null;
  return <NoteForm key={date} date={date} note={note} />;
}

/**
 * The text of a day's note as it is typed, with every rule of saving it (debounce, flush on leaving, undo of an
 * emptied note): the phone's card and the desktop's side use this one. Mount one per day (`key={date}`).
 */
export function useNoteDraft(date: ISODate, note: DayNote | null) {
  const db = useDb();
  // null: not editing, the record's text shows. A string: typed here, waiting to be saved.
  const [local, setLocal] = useState<string | null>(null);
  const pending = useRef<Unsaved>({ text: null, deleting: null });
  const saved = note?.note ?? '';
  // The record caught up with what was typed: back to following it (a flush of the same text is a no-op).
  if (local !== null && local === saved) setLocal(null);
  const text = local ?? saved;

  useEffect(() => {
    // Back on the record's text (typed and taken back, or saved): nothing waits any more.
    if (local === null) {
      pending.current.text = null;
      return;
    }
    pending.current.text = local;
    const t = setTimeout(() => void flush(db, date, pending.current), SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [local, db, date]);

  function change(next: string) {
    if (next.length >= text.length) pending.current.deleting = null;
    else pending.current.deleting ??= { from: text, stored: saved, change: null };
    setLocal(next);
  }

  // Leaving the card (day change, navigation) or the app: save what is still waiting.
  useEffect(() => {
    const unsaved = pending.current;
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush(db, date, unsaved);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      void flush(db, date, unsaved);
    };
  }, [db, date]);

  return { text, change };
}

/**
 * The note text is saved while typing (debounced) and in any case when the card goes away or the
 * app is hidden, so the last words of a note never get lost by switching the day or the app.
 * While nothing is typed the text follows the record (another device may edit it).
 * Only a note that was emptied says so, with "Rückgängig" (`flush`).
 */
function NoteForm({ date, note }: { date: ISODate; note: DayNote | null }) {
  const { text, change } = useNoteDraft(date, note);
  const titleId = useId();
  return (
    <Section title={<span id={titleId}>Notiz</span>}>
      <SectionBody>
        <TextAreaField
          labelledBy={titleId}
          placeholder="Wie lief der Tag? Hunger, Schlaf, Besonderheiten…"
          value={text}
          maxLength={NOTE_MAX_LENGTH}
          onChange={change}
        />
        {note?.completedAt ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <Footnote icon={<IconDone className="text-good-text" aria-hidden />}>
              Abgeschlossen um {fmtTime(note.completedAt)}
            </Footnote>
            <TextLink asChild>
              <Link to="/day/$date/complete" params={{ date }}>
                Prognose ansehen
              </Link>
            </TextLink>
          </div>
        ) : (
          <Button variant="secondary" asChild>
            <Link to="/day/$date/complete" params={{ date }}>
              <IconDone aria-hidden /> Tag abschließen
            </Link>
          </Button>
        )}
        <CompletePastDays date={date} />
      </SectionBody>
    </Section>
  );
}

/**
 * "Alle vergangenen Tage abschließen": shown only while a day before the shown one has entries and
 * is not closed. Closes them at once; the toast offers undo (it holds only `db` and the days, the
 * card may be gone by then).
 */
export function CompletePastDays({ date }: { date: ISODate }) {
  const db = useDb();
  const open = useOpenPastDays(date);
  const { run, busy } = useSubmitting();
  if (!open?.length) return null;
  return (
    <TextLink
      tone="quiet"
      disabled={busy}
      onClick={() =>
        void run(async () => {
          const closed = await completeDays(db, open);
          if (closed.length === 0) return;
          notify.undo(
            closed.length === 1 ? '1 Tag abgeschlossen' : `${closed.length} Tage abgeschlossen`,
            () => void reopenDays(db, closed),
          );
        })
      }
      className="justify-self-center disabled:opacity-50"
    >
      Alle vergangenen Tage abschließen
    </TextLink>
  );
}

/** The first save of a deletion; the text it began with comes back also when its last words were not stored yet. */
function withText(change: Change, deleting: Unsaved['deleting']): Change {
  const [{ table, prev, record }] = change as [Change[number]];
  const before = prev && !prev.deleted ? (prev as DayNote) : { ...(record as DayNote), note: '' };
  // Not over what another device stored meanwhile.
  if (before.note !== deleting?.stored) return change;
  return [{ table, prev: { ...before, note: deleting.from }, record }];
}

const textBefore = (change: Change) => (change[0]!.prev as DayNote).note;

const isEmpty = (note: string) => note.trim() === '';

async function flush(db: UserDb, date: ISODate, unsaved: Unsaved): Promise<void> {
  const { text, deleting } = unsaved;
  if (text === null) return;
  unsaved.text = null;
  try {
    const change = await saveDayNote(db, date, text);
    if (!change) return;
    const whole = deleting?.change ? joined(db, deleting.change, change) : withText(change, deleting);
    if (deleting) deleting.change = whole;
    const prev = change[0]!.prev as DayNote | null;
    if (!isEmpty(text) || !prev || prev.deleted || isEmpty(prev.note)) return;
    const undo = async () => {
      // What is being typed right now is newer than the emptied note.
      await flush(db, date, unsaved);
      // Emptied down to a space and that deleted later: still the same deletion, back to the same text.
      const last = deleting?.change;
      return undoChange(db, last && textBefore(last) === textBefore(whole) ? last : whole);
    };
    notifyChanged(db, 'Notiz', undo, { message: 'Notiz geleert' });
  } catch (e) {
    unsaved.text ??= text;
    notify.error(errorMessage(e));
  }
}
