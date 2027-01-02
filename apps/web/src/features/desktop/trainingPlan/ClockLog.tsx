/** The course of the clock: every event with its time, and a pause that was forgotten. */
import { addPause, atClock, DEFAULT_DAY_START_HOUR, runTime, timerState, type ClockEvent } from '@ft/shared';
import { useState } from 'react';
import { TimeField } from '@/components/DateField';
import { IconDelete } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { dayStartHour, today } from '@/lib/day';
import { fmtDayDot, fmtTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useNow } from './useNow';

const WORD = { start: 'Gestartet', pause: 'Pausiert', resume: 'Weiter', end: 'Beendet' } as const;
const TIME = 'min-w-32 [&_label]:sr-only';
const WRONG = 'Diese Reihenfolge geht nicht';

/** A time that counts once the field is left; refused, the old one stands again. */
function Clock({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (time: string) => Promise<boolean>;
}) {
  const [text, setText] = useState(value);
  return (
    <form
      // Enter leaves the field, which takes the time.
      onSubmit={(e) => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      <TimeField
        label={label}
        value={text}
        onChange={(v) => setText(v ?? '')}
        className={TIME}
        onBlur={() => {
          if (text === value) return;
          if (!text) return setText(value);
          void onCommit(text).then((ok) => !ok && setText(value));
        }}
      />
    </form>
  );
}

const moment = (day: string, time: string) => atClock(day, time, dayStartHour() ?? DEFAULT_DAY_START_HOUR);
const dayOf = (e: ClockEvent) => today(new Date(e.t));

export function ClockLog({
  name,
  log,
  lastSet,
  date,
  baseMs,
  onChange,
}: {
  /** The name of the unit, where nothing around it says it. */
  name?: string;
  log: readonly ClockEvent[];
  /** When the last set was ticked. */
  lastSet: number | null;
  date: string;
  /** Duration that is not in the log. */
  baseMs: number | null;
  /** Writes the log `edit` gives, with the toast `said`; false when it does not fit. */
  onChange: (edit: (log: readonly ClockEvent[]) => ClockEvent[] | null, said: string) => Promise<boolean>;
}) {
  const running = timerState(log) === 'running';
  const at = useNow(running);
  const [adding, setAdding] = useState(false);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [error, setError] = useState('');
  const apply = async (edit: Parameters<typeof onChange>[0], said: string) => {
    const ok = await onChange(edit, said);
    setError(ok ? '' : WRONG);
    return ok;
  };
  const remove = (i: number) => {
    const e = log[i]!;
    // A pause goes with its resume, a resume with its pause.
    const from = e.kind === 'resume' ? i - 1 : i;
    const count = (e.kind === 'pause' && log[i + 1]?.kind === 'resume') || e.kind === 'resume' ? 2 : 1;
    void apply((stored) => stored.filter((_, j) => j < from || j >= from + count), 'Eintrag gelöscht');
  };
  const add = () => {
    if (!a || !b) return setError('Beide Uhrzeiten angeben');
    void apply((stored) => {
      // A clock that went on another day holds events of two days.
      for (const day of new Set(stored.map(dayOf))) {
        const next = addPause(stored, moment(day, a), moment(day, b), Date.now());
        if (next) return next;
      }
      return null;
    }, 'Pause nachgetragen').then((ok) => ok && setAdding(false));
  };
  return (
    <div data-timer-log="" className="grid gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          {name && <p className="text-sm font-semibold">{name}</p>}
          <p className={cn('text-sm', name ? 'text-muted-foreground' : 'font-semibold')}>
            Verlauf {fmtDayDot(date)}
          </p>
        </div>
        <span className="tabular shrink-0 text-sm text-muted-foreground" data-log-total="">
          {log.length ? `${Math.round(runTime({ log: [...log], baseMs }, at) / 60_000)} min` : ''}
        </span>
      </div>
      {!log.length && <p className="text-sm text-muted-foreground">Noch nicht gestartet</p>}
      <div className="grid">
        {log.map((e, i) => {
          const next = log[i + 1];
          const span = (next?.t ?? (running ? at : e.t)) - e.t;
          const training = e.kind === 'start' || e.kind === 'resume';
          return (
            <div key={`${i}-${e.t}`} className="grid">
              <div className="flex min-h-9 items-center gap-3">
                <Clock
                  key={e.t}
                  label={`Uhrzeit ${WORD[e.kind]}`}
                  value={fmtTime(e.t)}
                  onCommit={(time) =>
                    apply(
                      (stored) => stored.map((x, j) => (j === i ? { ...x, t: moment(dayOf(x), time) } : x)),
                      'Uhrzeit geändert',
                    )
                  }
                />
                <span className="flex-1 text-sm">{WORD[e.kind]}</span>
                {e.kind === 'pause' || e.kind === 'resume' ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${WORD[e.kind]} löschen`}
                    onClick={() => remove(i)}
                  >
                    <IconDelete aria-hidden />
                  </Button>
                ) : (
                  <span className="size-9" />
                )}
              </div>
              {e.kind !== 'end' && (next || running || e.kind === 'pause') && (
                <p
                  className={cn(
                    'tabular ml-2 border-l-2 border-border py-0.5 pl-3 text-xs text-muted-foreground',
                    training && 'border-exercise',
                  )}
                >
                  {next || running
                    ? `${Math.round(span / 60_000)} min ${training ? 'Training' : 'Pause'}`
                    : 'Pause läuft'}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {lastSet !== null && (
        <p className="tabular text-xs text-muted-foreground">Letzter Satz {fmtTime(lastSet)}</p>
      )}
      <p aria-live="polite" className={cn('text-xs text-destructive', !error && 'invisible')}>
        {error || WRONG}
      </p>
      {log.length > 0 &&
        (adding ? (
          <form
            className="grid grid-cols-[auto_1fr] items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <span className="text-sm">von</span>
            <TimeField label="Pause von" value={a} onChange={(v) => setA(v ?? '')} className={TIME} />
            <span className="text-sm">bis</span>
            <TimeField label="Pause bis" value={b} onChange={(v) => setB(v ?? '')} className={TIME} />
            <Button type="submit" className="col-start-2 w-fit">
              Eintragen
            </Button>
          </form>
        ) : (
          <Button variant="outline" className="w-fit" onClick={() => setAdding(true)}>
            Pause nachtragen
          </Button>
        ))}
    </div>
  );
}
