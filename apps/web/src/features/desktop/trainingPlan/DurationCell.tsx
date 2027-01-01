/** The duration of an earlier day: at the foot of its column and in the window of its clock. */
import type { TrainingChange, TrainingSession } from '@ft/shared';
import { SheetCell } from '@/components/desktop/SheetGrid';
import { IconHistory } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { fmtDayDot, NO_VALUE } from '@/lib/format';

const minutesText = (m: number | null | undefined) => (m == null ? 'ohne Dauer' : `${m} min`);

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
  const before = first && (first.before as { minutes?: number | null }).minutes;
  const value = session.minutes === null ? '' : String(session.minutes);
  return (
    <SheetCell
      label={`Dauer am ${fmtDayDot(session.date)} in Minuten`}
      value={value}
      numeric
      suffix="min"
      clean={(t) => (/^\d{0,3}$/.test(t.trim()) ? t.trim() : null)}
      format={(v) => v || NO_VALUE}
      was={first && (before ?? null) !== session.minutes ? minutesText(before) : undefined}
      onCommit={(v) => v !== value && onMinutes(v === '' ? null : Number(v))}
    />
  );
}

export function DurationCell({
  session,
  first,
  onMinutes,
  onLog,
}: {
  session: TrainingSession;
  first?: TrainingChange;
  onMinutes: (minutes: number | null) => void;
  onLog: () => void;
}) {
  if (session.state !== 'done') return null;
  return (
    <span className="flex items-center justify-center gap-0.5">
      {/* As wide as the button on the other side: the duration stands in the middle. */}
      {!!session.log?.length && <span className="w-9 shrink-0" />}
      <Minutes session={session} first={first} onMinutes={onMinutes} />
      {!!session.log?.length && (
        <Button
          variant="ghost"
          size="icon-sm"
          tabIndex={-1}
          className="shrink-0 text-muted-foreground"
          aria-label={`Timer-Verlauf ${fmtDayDot(session.date)}`}
          onClick={onLog}
        >
          <IconHistory className="size-4" aria-hidden />
        </Button>
      )}
    </span>
  );
}
