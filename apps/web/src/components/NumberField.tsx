import { useId, useState, type ComponentProps } from 'react';
import { FieldNote } from '@/components/Field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { fmt0, fmt1, fmt2, fmtFixed, parseDecimal } from '@/lib/format';
import { cn } from '@/lib/utils';

interface NumberFieldProps extends Omit<
  ComponentProps<typeof Input>,
  'value' | 'onChange' | 'type' | 'size'
> {
  label?: string;
  value: number | null;
  onValueChange: (v: number | null) => void;
  unit?: string;
  hint?: string;
  error?: string | null;
  integer?: boolean;
  /** Fixed decimals shown while the field is not being edited ("80,00"); typing stays free. */
  decimals?: 1 | 2;
  /** At most this many decimals for values set from outside (e.g. computed kJ "1208"). Default 2. */
  maxDecimals?: 0 | 1 | 2;
  /**
   * `compact`: a narrow right-aligned field in a dense row (nutrient editor), 44 px high, the number bold
   * and the unit small inside; `width` picks its width (`sm` 80 px for "g", `md` 112 px for longer units).
   */
  size?: 'default' | 'compact';
  width?: 'sm' | 'md';
  /** The value is computed (grey) until typed over. */
  computed?: boolean;
  /** The value was just filled from outside (label photo, scan): the field flashes once. */
  highlight?: boolean;
  /** Classes of the input itself, for components only (features use `size`; `className` styles the wrapper). */
  inputClassName?: string;
  /**
   * Show `error` only once the field is left, never while typing (the owner still gets every value at
   * once, so a page can block its button). Typing again hides it until the field is left again.
   */
  deferError?: boolean;
}

/**
 * Right padding of a default field for its unit (14 px text 12 px from the edge, plus a small gap): a
 * flat 56 px left "2500" too little room beside "g" in a row of three at 375 px, and was too little for
 * "Schritte". Roughly 8 px per character; static classes so Tailwind sees them.
 */
export function unitPaddingClass(unit: string): string {
  const n = [...unit].length;
  if (n <= 1) return 'pr-7';
  if (n === 2) return 'pr-10';
  if (n === 3) return 'pr-12';
  if (n === 4) return 'pr-14';
  if (n <= 6) return 'pr-16';
  return 'pr-20';
}

const LOOSE = { 0: fmt0, 1: fmt1, 2: fmt2 } as const;
const display = (v: number | null, decimals?: 1 | 2, maxDecimals: 0 | 1 | 2 = 2) =>
  v === null || Number.isNaN(v)
    ? ''
    : (decimals ? fmtFixed(v, decimals) : LOOSE[maxDecimals](v)).replace(/\./g, '');

/** Decimal input that accepts "1,5" and "1.5" (iOS shows the decimal keypad). */
export function NumberField({
  label,
  value,
  onValueChange,
  unit,
  hint,
  error,
  integer,
  decimals,
  maxDecimals,
  size = 'default',
  width = 'sm',
  computed,
  highlight,
  inputClassName,
  deferError,
  className,
  id,
  onBlur,
  'aria-describedby': describedBy,
  ...rest
}: NumberFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const compact = size === 'compact';
  const unitId = `${inputId}-unit`;
  const noteId = `${inputId}-hint`;
  // With `deferError`: true from the first keystroke until the field is left.
  const [typing, setTyping] = useState(false);
  const shownError = deferError && typing ? null : error;
  // The unit is part of what the field says ("120, g"); then the given ids, then the note under it.
  const describedByIds =
    [unit ? unitId : null, describedBy, shownError || hint ? noteId : null].filter(Boolean).join(' ') ||
    undefined;
  const [text, setText] = useState(() => display(value, decimals, maxDecimals));
  // Follow external changes (e.g. +/- buttons, presets) unless the text already means that number.
  const [lastValue, setLastValue] = useState(value);
  if (!Object.is(value, lastValue)) {
    setLastValue(value);
    const parsed = parseDecimal(text);
    const same = value === null ? Number.isNaN(parsed) : parsed === value;
    if (!same) setText(display(value, decimals, maxDecimals));
  }
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      {label && <Label htmlFor={inputId}>{label}</Label>}
      <div className="relative">
        <Input
          id={inputId}
          inputMode={integer ? 'numeric' : 'decimal'}
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedByIds}
          onChange={(e) => {
            setText(e.target.value);
            if (deferError) setTyping(true);
            const n = parseDecimal(e.target.value);
            onValueChange(Number.isNaN(n) ? null : integer ? Math.round(n) : n);
          }}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => {
            setTyping(false);
            // "84,3" becomes "84,30" once the field is left.
            if (decimals && value !== null && parseDecimal(text) === value) setText(display(value, decimals));
            onBlur?.(e);
          }}
          className={cn(
            'tabular',
            compact
              ? cn('pl-2 text-right font-semibold', width === 'md' ? 'w-28 pr-10' : 'w-20 pr-6')
              : unit && unitPaddingClass(unit),
            computed && value !== null && 'text-muted-foreground',
            highlight && 'field-flash',
            inputClassName,
          )}
          {...rest}
        />
        {unit && (
          <span
            id={unitId}
            className={cn(
              'pointer-events-none absolute inset-y-0 flex items-center text-muted-foreground',
              compact ? cn('text-xs', width === 'md' ? 'right-2.5' : 'right-2') : 'right-3 text-sm',
            )}
          >
            {unit}
          </span>
        )}
      </div>
      <FieldNote id={noteId} hint={hint} error={shownError} />
    </div>
  );
}
