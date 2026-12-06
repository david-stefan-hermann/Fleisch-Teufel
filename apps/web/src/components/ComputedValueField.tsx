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
  steps: { text: 'text-steps', typed: 'border-steps ring-[3px] ring-steps/25' },
  neutral: { text: 'text-foreground', typed: 'border-foreground ring-[3px] ring-foreground/25' },
} as const;

/**
 * A value the app computes that the person may type over (the one element for "computed or own
 * number"): a field that shows the computed value with a grey `note` below until a number is typed.
 * A typed value is marked and the link "Berechneten Wert verwenden (…)" takes the computed one again.
 * `own` is null while the computed value counts and NaN while the field is empty (only when there
 * is a computed value; without one an emptied field counts as nothing typed). Without `onOwnChange`
 * the value is only shown.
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
  note: ReactNode;
  error?: string | null;
}) {
  const id = useId();
  const typed = own !== null;
  const color = TONES[tone].text;
  const fmt = decimals === 1 ? fmt1 : fmt0;
  const roundTo = (v: number) => (decimals === 1 ? Math.round(v * 10) / 10 : Math.round(v));
  return (
    <div className="grid gap-2 rounded-xl border border-border/70 bg-card p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <Label htmlFor={onOwnChange ? id : undefined} className="text-sm font-normal">
            {label}
          </Label>
          {marks.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {marks.map((m) => (
                <Badge key={m} variant="secondary" className="px-1.5 py-0 text-[11px] font-normal">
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
            integer={decimals === 0}
            maxDecimals={decimals}
            onValueChange={(v) => {
              if (v === null) return onOwnChange(computed === null ? null : Number.NaN);
              onOwnChange(roundTo(v) === computed && !typed ? null : roundTo(v));
            }}
            error={error}
          />
        ) : (
          <span className={cn('tabular shrink-0 text-2xl font-bold', color)}>
            {computed === null ? NO_VALUE : `${fmt(computed)} ${unit}`}
          </span>
        )}
      </div>
      {typed ? (
        <TextLink className="justify-self-start text-left" onClick={() => onOwnChange?.(null)}>
          {computed === null
            ? 'Berechneten Wert verwenden'
            : `Berechneten Wert verwenden (${fmt(computed)} ${unit})`}
        </TextLink>
      ) : (
        <p className="text-xs text-muted-foreground">{note}</p>
      )}
    </div>
  );
}
