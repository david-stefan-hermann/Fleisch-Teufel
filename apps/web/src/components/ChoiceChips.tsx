import type { ReactNode } from 'react';
import { DashedAddButton } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * The chip of the app: 36 px to see, 44 px to hit (the `after:` area reaches 4 to 5 px above and below,
 * measured inside a border; neighbours in rows 8 px apart overlap by at most 2 px; design system E37).
 */
const CHIP =
  "relative h-9 rounded-full px-3.5 text-sm after:absolute after:inset-x-0 after:-inset-y-[5px] after:content-['']";
const GROUP = 'flex flex-wrap gap-x-2 gap-y-2.5';

export interface ChipOption<T extends string | number> {
  value: T;
  label: string;
  ariaLabel?: string;
}

/**
 * A few frequent values next to a field (durations, factors) or a filter above a list (poses): one
 * chip per value, the chosen one filled (`aria-pressed`). With `allowNone` a tap on the chosen chip
 * takes it off; `add` puts a dashed chip at the end ("+ Pose").
 */
export function ChoiceChips<T extends string | number>({
  label,
  options,
  value,
  onChange,
  allowNone = false,
  add,
  disabled,
  className,
}: {
  /** The accessible name of the group. */
  label: string;
  options: readonly ChipOption<T>[];
  value: T | null;
  /** null only with `allowNone`. */
  onChange: (value: T | null) => void;
  allowNone?: boolean;
  add?: { label: string; onAdd: () => void };
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn(GROUP, className)} role="group" aria-label={label}>
      {options.map((o) => {
        const active = value !== null && o.value === value;
        return (
          <Button
            key={String(o.value)}
            type="button"
            variant={active ? 'default' : 'secondary'}
            aria-pressed={active}
            aria-label={o.ariaLabel}
            disabled={disabled}
            className={CHIP}
            onClick={() => onChange(active && allowNone ? null : o.value)}
          >
            {o.label}
          </Button>
        );
      })}
      {add && (
        <DashedAddButton disabled={disabled} className={cn(CHIP, 'w-auto')} onClick={add.onAdd}>
          {add.label}
        </DashedAddButton>
      )}
    </div>
  );
}

/**
 * Chips that do something instead of choosing (hint words of the photo analysis, "+ Öl 10 g"): the
 * look of `ChoiceChips`, no pressed state. `oneLine`: they never wrap; the longest texts are cut and the short ones stay whole, so the row keeps its height
 * whatever it holds (the suggestions of `EntryComposer`).
 */
export function ActionChips({
  label,
  items,
  disabled,
  oneLine = false,
  className,
  children,
}: {
  /** The accessible name of the group. */
  label: string;
  items: readonly { label: string; icon?: ReactNode; onClick: () => void }[];
  disabled?: boolean;
  oneLine?: boolean;
  className?: string;
  /** Grey 14 px text before the chips in the same row ("Kein Bratfett dabei?"). */
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        oneLine ? 'grid auto-cols-[minmax(0,max-content)] grid-flow-col gap-x-2' : GROUP,
        'items-center',
        className,
      )}
      role="group"
      aria-label={label}
    >
      {children && <span className="text-sm text-muted-foreground">{children}</span>}
      {items.map((item) => (
        <Button
          key={item.label}
          type="button"
          variant="secondary"
          disabled={disabled}
          className={cn(CHIP, oneLine && 'min-w-0')}
          onClick={item.onClick}
        >
          {item.icon}
          {oneLine ? <span className="truncate">{item.label}</span> : item.label}
        </Button>
      ))}
    </div>
  );
}
