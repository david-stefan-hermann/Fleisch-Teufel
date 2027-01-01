import type { KeyboardEvent, ReactNode } from 'react';
import { IconBack, IconForward } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';

/**
 * Arrow keys in a radio group (WAI-ARIA APG): Right and Down step to the next radio, Left and Up to the
 * one before, wrapping at the ends; the focused radio is chosen at once, like `ChoiceList` and native
 * radio buttons. Put it on the group's `onKeyDownCapture` (it calls `preventDefault`, so Radix's roving
 * focus does not move a second time); `choose` gets the radio that took the focus (`data-value`).
 * Only a key chooses: a tap or a pointer focus never reaches this.
 */
export function chooseByArrow(e: KeyboardEvent<HTMLElement>, choose: (radio: HTMLElement) => void) {
  const step =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? -1
        : 0;
  if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)'));
  const i = radios.indexOf(e.target as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const next = radios[(i + step + radios.length) % radios.length]!;
  next.focus();
  if (next !== radios[i]) choose(next);
}

export interface RangeOption<T extends string> {
  value: T;
  label: ReactNode;
  /** An icon before the word (`size-4` from `components/icons`). */
  icon?: ReactNode;
}

/**
 * One of 2 to 5 short options (design system: the one component for a small choice): an outline
 * `ToggleGroup` over the full width, 44 px (`size="lg"` 48 px next to pictures), 14 px text, every
 * option the same width. A tap on the chosen option keeps it: there is always exactly one choice once
 * one is made (`value` null shows none chosen, the onboarding's sex). For a period (7 T, 30 T; Woche,
 * Monat; plan K16) its place is the first row in the `SectionBody` of the card it filters, the first row
 * of the page when it filters the whole page (reports), the `headerExtra` of the wide history view.
 * Under a visible label in a `Field`, pass the label's id as `aria-labelledby`; else name it with
 * `label`.
 */
export function RangeSwitch<T extends string>({
  label,
  'aria-labelledby': labelledBy,
  options,
  value,
  onChange,
  size = 'default',
  disabled,
  iconsFrom,
  className,
}: {
  /** The name of the group for screen readers ("Zeitraum"), when no visible label names it. */
  label?: string;
  'aria-labelledby'?: string;
  options: readonly RangeOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  size?: 'default' | 'lg';
  disabled?: boolean;
  /** Icons only from the `sm` breakpoint on, where four words with icons do not fit a phone. */
  iconsFrom?: 'sm';
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size={size}
      value={value ?? ''}
      disabled={disabled}
      onValueChange={(v) => {
        // Radix reports '' when the chosen option is tapped again: the choice stays.
        if (v) onChange(v as T);
      }}
      // Arrow keys choose (radio group), not only move the focus as Radix's toggle group does.
      onKeyDownCapture={(e) => chooseByArrow(e, (radio) => onChange(radio.dataset.value as T))}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      className={cn('w-full', className)}
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          data-value={o.value}
          className={cn('flex-1 gap-1.5 px-2', iconsFrom === 'sm' && 'max-sm:[&>svg]:hidden')}
        >
          {o.icon}
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

// Looks like `disabled` (and takes no pointer), but stays focusable.
const ENDED = 'aria-disabled:pointer-events-none aria-disabled:opacity-50';

/**
 * Steps a period back and forth (reports): the period in the middle, the arrows as 40 px icon buttons
 * (44 px to hit) at the ends. An arrow at the end of the periods is `aria-disabled`, not `disabled`:
 * it keeps the keyboard focus that just stepped there (a `disabled` button drops it to `body`).
 */
export function PeriodNav({
  label,
  onPrev,
  onNext,
  prevDisabled,
  nextDisabled,
  className,
}: {
  label: ReactNode;
  onPrev: () => void;
  onNext: () => void;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-2', className)}>
      <Button
        // Also inside a form (`DateMenu`): paging sends nothing.
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Vorheriger Zeitraum"
        aria-disabled={prevDisabled || undefined}
        onClick={() => !prevDisabled && onPrev()}
        className={ENDED}
      >
        <IconBack aria-hidden />
      </Button>
      <span className="tabular min-w-0 text-center font-medium" aria-live="polite">
        {label}
      </span>
      <Button
        // Also inside a form (`DateMenu`): paging sends nothing.
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Nächster Zeitraum"
        aria-disabled={nextDisabled || undefined}
        onClick={() => !nextDisabled && onNext()}
        className={ENDED}
      >
        <IconForward aria-hidden />
      </Button>
    </div>
  );
}
