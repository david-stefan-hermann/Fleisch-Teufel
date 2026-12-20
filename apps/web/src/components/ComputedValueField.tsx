import { useId, type ReactNode } from 'react';
import { NumberField } from '@/components/NumberField';
import { TextLink } from '@/components/tappable';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { fmt0, fmt1, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Classes per tone, written out (Tailwind finds no composed names). */
const TONES = {
  exercise: { text: 'text-exercise', typed: 'border-exercise ring-[3px] ring-exercise/25' },
  // Grey, not ink: a light ink ring in dark mode read as a glaring double outline (a focus ring).
  neutral: { text: 'text-foreground', typed: 'border-muted-foreground ring-[3px] ring-muted-foreground/20' },
} as const;

/**
 * A value the app computes that the person may type over (the one element for "computed or own
 * number"): a field that shows the computed value with a grey `note` below until a number is typed.
 * A typed value is marked and the link "Berechneten Wert verwenden (…)" takes the computed one again.
 * `own` is null while the computed value counts and NaN while the field is empty (only when there
 * is a computed value; without one an emptied field counts as nothing typed). Without `onOwnChange`
 * the value is only shown.
 *
 * `layout="field"` is the plain form field (label above, full width, the size of every other field)
 * for a form whose other fields look like that (the quick entry): the same form must look the same
 * whether there is something to compute or not. There a missing computed value offers no link.
 */
export function ComputedValueField({
  label,
  marks = [],
  computed,
  own = null,
  onOwnChange,
  unit,
  decimals = 0,
  tone,
  note,
  error,
  disabled,
  layout = 'box',
}: {
  label: string;
  /** Short states next to the label ("Standardgewicht", "nicht angerechnet"). */
  marks?: string[];
  /** The computed value; null while there is none yet. */
  computed: number | null;
  /** null = the computed value counts, NaN = the field was emptied, else the typed number. */
  own?: number | null;
  /** Without it the value is only shown (the editor of a saved training). */
  onOwnChange?: (own: number | null) => void;
  unit: string;
  decimals?: 0 | 1;
  /** Blue for trainings, green for steps, ink for everything else. */
  tone: keyof typeof TONES;
  /** The grey line while nothing is typed: the formula, or where the value comes from. */
  note?: ReactNode;
  error?: string | null;
  /** Locked while the page works (an analysis or a log runs). */
  disabled?: boolean;
  /** `box` (default): label left, the value large right, in its own frame; `field`: a plain form field. */
  layout?: 'box' | 'field';
}) {
  const id = useId();
  const marksId = `${id}-marks`;
  const noteId = `${id}-note`;
  const typed = own !== null;
  const showNote = !typed && note != null && note !== '';
  // Marks and the grey line belong to the field: a screen reader hears them with it.
  const describedBy =
    [marks.length > 0 ? marksId : null, showNote ? noteId : null].filter(Boolean).join(' ') || undefined;
  const color = TONES[tone].text;
  const fmt = decimals === 1 ? fmt1 : fmt0;
  const roundTo = (v: number) => (decimals === 1 ? Math.round(v * 10) / 10 : Math.round(v));
  const onValueChange = (v: number | null) => {
    if (!onOwnChange) return;
    if (v === null) return onOwnChange(computed === null ? null : Number.NaN);
    onOwnChange(roundTo(v) === computed && !typed ? null : roundTo(v));
  };
  const reset = (
    <TextLink
      className="justify-self-start text-left"
      disabled={disabled}
      onClick={() => onOwnChange?.(null)}
    >
      {computed === null
        ? 'Berechneten Wert verwenden'
        : `Berechneten Wert verwenden (${fmt(computed)} ${unit})`}
    </TextLink>
  );
  if (layout === 'field' && onOwnChange) {
    const hint = !typed && typeof note === 'string' && note !== '' ? note : undefined;
    return (
      // gap-3: the link's hit area reaches 12 px above it and must not lie on the field.
      <div className="grid gap-3">
        <NumberField
          id={id}
          label={label}
          // Marked only against a computed value: without one a typed number is simply the value.
          inputClassName={cn(typed && computed !== null && TONES[tone].typed)}
          value={typed ? own : computed}
          unit={unit}
          disabled={disabled}
          integer={decimals === 0}
          maxDecimals={decimals}
          onValueChange={onValueChange}
          hint={hint}
          error={error}
        />
        {typed && computed !== null && reset}
      </div>
    );
  }
  return (
    // gap-3: the reset link's hit area reaches 12 px above it and must not lie on the field.
    <div className="grid gap-3 rounded-md border border-border/70 bg-card p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <Label htmlFor={onOwnChange ? id : undefined} className="text-sm font-normal">
            {label}
          </Label>
          {marks.length > 0 && (
            <div id={marksId} className="flex flex-wrap gap-1">
              {marks.map((m) => (
                <Badge key={m} variant="secondary">
                  {m}
                </Badge>
              ))}
            </div>
          )}
        </div>
        {onOwnChange ? (
          <NumberField
            id={id}
            className="w-36 shrink-0"
            inputClassName={cn('text-lg font-bold', color, typed && TONES[tone].typed)}
            value={typed ? own : computed}
            unit={unit}
            disabled={disabled}
            integer={decimals === 0}
            maxDecimals={decimals}
            onValueChange={onValueChange}
            error={error}
            aria-describedby={describedBy}
          />
        ) : (
          <span className={cn('tabular shrink-0 text-stat-md font-bold', color)}>
            {computed === null ? NO_VALUE : `${fmt(computed)} ${unit}`}
          </span>
        )}
      </div>
      {typed ? (
        reset
      ) : showNote ? (
        <p id={noteId} className="text-xs text-muted-foreground">
          {note}
        </p>
      ) : null}
    </div>
  );
}
