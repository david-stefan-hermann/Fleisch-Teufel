import { useId, type ComponentProps, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

/**
 * Hint or error under a field: 12 px, an error in red and announced (`role="alert"`), else the grey
 * `hint`, else `children` (something richer than a line, `DateField`). The field points at `id` with
 * `aria-describedby` while a note is shown.
 */
export function FieldNote({
  id,
  hint,
  error,
  children,
}: {
  id: string;
  hint?: ReactNode;
  error?: ReactNode;
  children?: ReactNode;
}) {
  if (error) {
    return (
      <p id={id} role="alert" className="text-xs text-destructive">
        {error}
      </p>
    );
  }
  if (hint) {
    return (
      <p id={id} className="text-xs text-muted-foreground">
        {hint}
      </p>
    );
  }
  return children ? <div id={id}>{children}</div> : null;
}

/**
 * A visible label over a control that has none of its own (plan K11): a `RangeSwitch`, `ChoiceChips`,
 * a `Select`, a group of chips. The wrapper is a `group` named by the label; hint and error stand under
 * the control (`gap-1.5`). `children` may be a function that gets the label's id (for a `Select`
 * trigger that wants `aria-labelledby`).
 */
export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: ReactNode | ((labelId: string) => ReactNode);
}) {
  const id = useId();
  const labelId = `${id}-label`;
  const noteId = `${id}-note`;
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={error || hint ? noteId : undefined}
      className={cn('grid content-start gap-1.5', className)}
    >
      <span id={labelId} className="text-sm leading-none font-medium">
        {label}
      </span>
      {typeof children === 'function' ? children(labelId) : children}
      <FieldNote id={noteId} hint={hint} error={error} />
    </div>
  );
}

type TextareaProps = Omit<
  ComponentProps<typeof Textarea>,
  'value' | 'onChange' | 'children' | 'autoGrow' | 'className'
>;

/**
 * Several lines of text with its label above (design system: "Several lines"): `Label` plus a
 * `Textarea` that grows with its text, a hint or an error under it like `TextField`. `children` stand
 * right under the field, above the note (the hint chips of an analysis). `compact` starts as one line
 * and stops growing at about six (the analysis hint, `HintField`); otherwise it starts at three lines.
 * The only field of a card whose title names it (the day's note) takes `labelledBy` with the title's
 * id instead of a `label`: the title is the visible label above it.
 */
export function TextAreaField({
  label,
  labelledBy,
  value,
  onChange,
  hint,
  error,
  compact = false,
  id,
  className,
  children,
  autoComplete = 'off',
  ...rest
}: TextareaProps & {
  /** The label above the field; left out only with `labelledBy`. */
  label?: ReactNode;
  /** The id of a visible title that names the field (instead of `label`). */
  labelledBy?: string;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  error?: ReactNode;
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const noteId = `${fieldId}-note`;
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      {labelledBy === undefined && <Label htmlFor={fieldId}>{label}</Label>}
      <Textarea
        id={fieldId}
        aria-labelledby={labelledBy}
        value={value}
        autoGrow
        rows={compact ? 1 : undefined}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? noteId : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={compact ? 'max-h-40 min-h-11 resize-none' : 'min-h-20'}
        {...rest}
      />
      {children}
      <FieldNote id={noteId} hint={hint} error={error} />
    </div>
  );
}

type InputProps = Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'children'>;

/**
 * One line of text with its label above (plan K11): `Label` plus `Input`, a hint or an error under it.
 * `enterKeyHint` defaults to "done"; set `inputMode` and `autoComplete` for what the field takes.
 */
export function TextField({
  label,
  value,
  onChange,
  hint,
  error,
  highlight,
  id,
  className,
  enterKeyHint = 'done',
  autoComplete = 'off',
  ...rest
}: InputProps & {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  error?: ReactNode;
  /** The value was just filled from outside (label photo, scan): the field flashes once. */
  highlight?: boolean;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const noteId = `${inputId}-note`;
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <Label htmlFor={inputId}>{label}</Label>
      <Input
        id={inputId}
        value={value}
        enterKeyHint={enterKeyHint}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? noteId : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={cn(highlight && 'field-flash')}
        {...rest}
      />
      <FieldNote id={noteId} hint={hint} error={error} />
    </div>
  );
}
