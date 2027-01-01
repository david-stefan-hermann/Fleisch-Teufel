/** The duration of an earlier day: at the foot of its column and in the window of its clock. */
import type { TrainingChange, TrainingSession } from '@ft/shared';
import { SheetCell, SheetDate } from '@/components/desktop/SheetGrid';
import { fmtDayDot, NO_VALUE } from '@/lib/format';

const minutesText = (m: number | null | undefined) => (m == null ? 'ohne Dauer' : `${m} min`);

/** The duration before its first change; undefined when it is the same. */
function minutesBefore(session: TrainingSession, first?: TrainingChange): string | undefined {
  const before = (first?.before as { minutes?: number | null } | undefined)?.minutes ?? null;
  return first && before !== session.minutes ? minutesText(before) : undefined;
}

/** Minutes, typed as in the sheet; empty: none. */
export function Minutes({
  session,
  first,
  onMinutes,
}: {
  session: TrainingSession;
  /** The first change of the clock or the duration. */
  first?: TrainingChange;
  onMinutes: (minutes: number | null) => void;
}) {
  const value = session.minutes === null ? '' : String(session.minutes);
  return (
    <SheetCell
      label={`Dauer am ${fmtDayDot(session.date)} in Minuten`}
      value={value}
      numeric
      suffix="min"
      clean={(t) => (/^\d{0,3}$/.test(t.trim()) ? t.trim() : null)}
      format={(v) => v || NO_VALUE}
      was={minutesBefore(session, first)}
      onCommit={(v) => v !== value && onMinutes(v === '' ? null : Number(v))}
    />
  );
}

/** A tap opens the window with the duration and the course of the clock. */
export function DurationCell({
  session,
  first,
  onOpen,
}: {
  session: TrainingSession;
  first?: TrainingChange;
  onOpen: () => void;
}) {
  if (session.state !== 'done') return null;
  const before = minutesBefore(session, first);
  return (
    <SheetDate
      aria-label={`Dauer am ${fmtDayDot(session.date)}: ${minutesText(session.minutes)}`}
      aria-haspopup="dialog"
      was={before}
      onClick={onOpen}
    >
      {session.minutes === null ? NO_VALUE : `${session.minutes} min`}
    </SheetDate>
  );
}
