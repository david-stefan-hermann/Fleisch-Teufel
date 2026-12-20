import { type DayNote, type ISODate } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { IconDone } from '@/components/icons';
import { useEffect, useId, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { TextLink } from '@/components/tappable';
import { useDb } from '@/app/session';
import { TextAreaField } from '@/components/Field';
import { Footnote } from '@/components/Footnote';
import { Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import type { UserDb } from '@/db/dexie';
import { completeDays, reopenDays, saveDayNote } from '@/db/notes';
import { useDayNote, useOpenPastDays } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { errorMessage } from '@/lib/api';
import { fmtTime } from '@/lib/format';

/** Longest note the schema accepts. */
export const NOTE_MAX_LENGTH = 5000;
const SAVE_DELAY_MS = 700;

export function NoteCard({ date }: { date: ISODate }) {
  const note = useDayNote(date);
  if (note === undefined) return null;
  return <NoteForm key={date} date={date} note={note} />;
}

/**
 * The note text is saved while typing (debounced) and in any case when the card goes away or the
 * app is hidden, so the last words of a note never get lost by switching the day or the app.
 * While nothing is typed the text follows the record (another device may edit it).
 */
function NoteForm({ date, note }: { date: ISODate; note: DayNote | null }) {
  const db = useDb();
  // null: not editing, the record's text shows. A string: typed here, waiting to be saved.
  const [local, setLocal] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const saved = note?.note ?? '';
  // The record caught up with what was typed: back to following it (a flush of the same text is a no-op).
  if (local !== null && local === saved) setLocal(null);
  const text = local ?? saved;

  useEffect(() => {
    // Back on the record's text (typed and taken back, or saved): nothing waits any more.
    if (local === null) {
      pending.current = null;
      return;
    }
    pending.current = local;
    const t = setTimeout(() => void flush(db, date, pending), SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [local, db, date]);

  // Leaving the card (day change, navigation) or the app: save what is still waiting.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush(db, date, pending);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      void flush(db, date, pending);
    };
  }, [db, date]);

  const titleId = useId();
  return (
    <Section title={<span id={titleId}>Notiz</span>}>
      <SectionBody>
        <TextAreaField
          labelledBy={titleId}
          placeholder="Wie lief der Tag? Hunger, Schlaf, Besonderheiten…"
          value={text}
          maxLength={NOTE_MAX_LENGTH}
          onChange={setLocal}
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
function CompletePastDays({ date }: { date: ISODate }) {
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

async function flush(db: UserDb, date: ISODate, pending: { current: string | null }): Promise<void> {
  const text = pending.current;
  if (text === null) return;
  pending.current = null;
  try {
    await saveDayNote(db, date, text);
  } catch (e) {
    pending.current = text;
    notify.error(errorMessage(e));
  }
}
