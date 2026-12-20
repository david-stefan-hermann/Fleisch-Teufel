import { IconCheck } from '@/components/icons';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { rowClass, RowEnd } from '@/components/tappable';
import { cn } from '@/lib/utils';

export interface Choice<T extends string> {
  value: T;
  title: string;
  /** A second line that says what the option means. */
  hint?: string | null;
  /** Computed values of the option at the right end ("−0,4 kg pro Woche"). */
  trailing?: ReactNode;
  /** A picture of the option under title and explanation, full width (the week strip looks). */
  preview?: ReactNode;
}

/**
 * One of two to seven options as rows, all visible, the chosen one with a check (design system E8):
 * for options that need more than a word or two, also the two ways to finish a dialog ("„…“
 * aktualisieren" / "Als neues … speichern"). Two to five short words are a `RangeSwitch`, eight or
 * more a `Select`. Goes edge to edge in a `Section`; in a `DialogBody` pass `className="-mx-4"`.
 */
export function ChoiceList<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  /** The accessible name of the group; the visible title is the `Section`'s. */
  label: string;
  value: T | null;
  onChange: (value: T) => void;
  options: readonly Choice<T>[];
  className?: string;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const chosenIndex = options.findIndex((o) => o.value === value);
  // Arrow keys move and choose like native radio buttons; only the chosen option is in the tab order.
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const step =
      e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? 1
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    buttons.current[next]?.focus();
    onChange(options[next]!.value);
  };
  return (
    <div role="radiogroup" aria-label={label} className={cn('divide-y divide-border/70', className)}>
      {options.map((o, i) => {
        const chosen = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={chosen}
            // With a picture the name is the title alone (the picture is decoration).
            aria-label={o.preview ? o.title : undefined}
            tabIndex={i === (chosenIndex < 0 ? 0 : chosenIndex) ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(rowClass, 'w-full flex-wrap text-left', o.preview && 'py-3')}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{o.title}</span>
              {o.hint && <span className="block text-sm text-muted-foreground">{o.hint}</span>}
            </span>
            {o.trailing && (
              <span className="tabular shrink-0 text-right text-sm text-muted-foreground">{o.trailing}</span>
            )}
            {/* On the end line of the rows (`RowEnd`), like the arrows and trashes of every other list. */}
            <RowEnd>
              <IconCheck className={cn('size-5 shrink-0 text-primary', !chosen && 'invisible')} aria-hidden />
            </RowEnd>
            {o.preview && (
              // A picture, not a sign at the row's end: the end line check (`e2e/rowEnds.ts`) skips it.
              <span className="block w-full" aria-hidden data-row-picture="">
                {o.preview}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
