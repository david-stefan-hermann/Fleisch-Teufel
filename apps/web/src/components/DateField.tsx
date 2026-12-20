import { useId, useRef, useState, type FocusEventHandler, type ReactNode } from 'react';
import { FieldNote } from '@/components/Field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToday } from '@/hooks/data';
import { fmtDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { inlineTargetClass } from '@/components/tappable';

/**
 * The one way to enter a date or a time of day: the platform's own field (on iOS a wheel, on Android
 * a calendar or clock), always visible under its label. Never a raw `<input type="date|time">`
 * elsewhere, never wheels or a list of hours for a time (design system E1, E2).
 */

function Field({
  label,
  error,
  hint,
  children,
  className,
  render,
}: {
  label: string;
  error?: string | null;
  /** A grey line under the field ("32 Jahre"). */
  hint?: ReactNode;
  /** What stands under the field instead of a line: a computed value, a state ("unverändert"). */
  children?: ReactNode;
  className?: string;
  /** The input with its id, invalid state and the id of the note under it (null when there is none). */
  render: (id: string, invalid: boolean, describedBy: string | undefined) => ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error || hint || children;
  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {render(id, !!error, note ? noteId : undefined)}
      <FieldNote id={noteId} error={error} hint={children ? undefined : hint}>
        {children}
      </FieldNote>
    </div>
  );
}

export function DateField({
  label,
  value,
  onChange,
  max,
  clearable = false,
  autoComplete,
  disabled,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  /** `yyyy-MM-dd`, or empty. */
  value: string;
  /** The chosen day; null only with `clearable` when the field was emptied. */
  onChange: (value: string | null) => void;
  /** The last day offered: today unless given, null for no limit (a planned day). */
  max?: string | null;
  clearable?: boolean;
  autoComplete?: string;
  disabled?: boolean;
  error?: string | null;
  /** A grey line about the value under the field ("32 Jahre"); `children` for anything richer. */
  hint?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const today = useToday();
  const limit = max === null ? undefined : (max ?? today);
  // A day after `limit` (the iOS wheel offers it, a typed date passes the browser) never reaches the
  // caller: the field keeps the old value and says why under it until a valid day is chosen.
  const [tooLate, setTooLate] = useState(false);
  const ownError =
    tooLate && limit ? `Bitte einen Tag bis ${limit === today ? 'heute' : fmtDate(limit)} wählen` : null;
  return (
    <Field
      label={label}
      error={error || ownError}
      hint={hint}
      className={className}
      render={(id, invalid, describedBy) => (
        <Input
          id={id}
          type="date"
          value={value}
          max={limit}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          // A day that cannot change (editing a weight) stays readable: grey text, not half transparent.
          className="disabled:text-muted-foreground disabled:opacity-100"
          onChange={(e) => {
            const v = e.target.value;
            if (v && limit && v > limit) {
              setTooLate(true);
              return;
            }
            setTooLate(false);
            if (v) onChange(v);
            else if (clearable) onChange(null);
          }}
        />
      )}
    >
      {children}
    </Field>
  );
}

export function TimeField({
  label,
  value,
  onChange,
  clearable = false,
  disabled,
  error,
  children,
  className,
  onFocus,
  onBlur,
  step,
}: {
  label: string;
  /** `HH:mm`, or empty. */
  value: string;
  /** The chosen time; null only with `clearable` when the field was emptied. */
  onChange: (value: string | null) => void;
  clearable?: boolean;
  disabled?: boolean;
  error?: string | null;
  children?: ReactNode;
  className?: string;
  /** Entering the field (its picker may open: a page that saves the time only after it closes). */
  onFocus?: FocusEventHandler<HTMLInputElement>;
  /** Leaving the field (a page that saves the time only then). */
  onBlur?: FocusEventHandler<HTMLInputElement>;
  /** Seconds between the times offered (the platform default is a minute). */
  step?: number;
}) {
  return (
    <Field
      label={label}
      error={error}
      className={className}
      render={(id, invalid, describedBy) => (
        <Input
          id={id}
          type="time"
          value={value}
          disabled={disabled}
          step={step}
          onFocus={onFocus}
          onBlur={onBlur}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value);
            else if (clearable) onChange(null);
          }}
        />
      )}
    >
      {children}
    </Field>
  );
}

/**
 * A date picker behind a piece of text (the diary's title): the transparent field lies on top of
 * its children, because iOS Safari opens its picker only on a direct tap on the field itself.
 */
export function DateTrigger({
  label,
  value,
  onChange,
  children,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label
      className={cn(
        inlineTargetClass,
        // The input below is the tap area (iOS opens its picker only on a direct tap).
        'min-w-0 cursor-pointer focus-within:ring-[3px] focus-within:ring-focus-ring after:hidden',
        className,
      )}
    >
      {children}
      <input
        type="date"
        aria-label={label}
        className="absolute -top-1.5 left-0 h-[calc(100%+0.75rem)] w-full cursor-pointer opacity-0"
        value={value}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            // Not allowed in this browser/context: the native tap behaviour still applies.
          }
        }}
        onChange={(e) => e.target.value && onChange(e.target.value)}
      />
    </label>
  );
}

/**
 * A time behind a piece of text (the time above a diary meal), built like `DateTrigger`: the
 * transparent field lies on top of the text, so iOS opens its wheel on the tap. The time counts only
 * when the field is left (the wheel confirmed, a tap elsewhere, Enter), never while it turns or a
 * digit is typed: `onCommit` gets it then, and only when it differs from `value`. Escape takes the
 * typed time back. The text shows the time being chosen. `onUnchanged`: the picker was opened by a
 * tap or click (never by tabbing to the field) and left with the same time.
 */
export function TimeTrigger({
  label,
  value,
  onCommit,
  onUnchanged,
  className,
}: {
  label: string;
  /** `HH:mm`. */
  value: string;
  onCommit: (value: string) => void;
  onUnchanged?: () => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  // A pointer opened the field: leaving it unchanged is an answer too (the night question).
  const byPointer = useRef(false);
  const shown = draft ?? value;
  return (
    <label
      className={cn(
        inlineTargetClass,
        // The input below is the tap area (iOS opens its picker only on a direct tap).
        'cursor-pointer focus-within:ring-[3px] focus-within:ring-focus-ring after:hidden',
        className,
      )}
    >
      <span aria-hidden>{shown}</span>
      <input
        type="time"
        aria-label={label}
        className="absolute -top-1.5 left-0 h-[calc(100%+0.75rem)] w-full cursor-pointer opacity-0"
        value={shown}
        onFocus={() => {
          cancelled.current = false;
        }}
        onPointerDown={() => {
          byPointer.current = true;
        }}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            // Not allowed in this browser/context: the native tap behaviour still applies.
          }
        }}
        onChange={(e) => e.target.value && setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') cancelled.current = true;
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const next = e.currentTarget.value;
          const pointer = byPointer.current;
          byPointer.current = false;
          setDraft(null);
          if (cancelled.current || !next) return;
          if (next !== value) onCommit(next);
          else if (pointer) onUnchanged?.();
        }}
      />
    </label>
  );
}
