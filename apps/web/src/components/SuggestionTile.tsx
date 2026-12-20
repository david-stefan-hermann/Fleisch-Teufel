import type { ReactNode } from 'react';
import { ListHeading } from '@/components/Page';
import { choiceHoverClass } from '@/components/tappable';
import { cn } from '@/lib/utils';

/**
 * A suggestion one tap logs (the "Zuletzt" rows of the diary meals and the training card): a small
 * framed tile, name on top, amount and kcal below, in a row that scrolls sideways. `pressed` makes it a
 * toggle that selects (the training page), tinted in the training colour.
 */
export function SuggestionTile({
  title,
  detail,
  icon,
  onClick,
  ariaLabel,
  disabled,
  pressed,
}: {
  title: string;
  detail: string;
  /** A 14 px icon before the title (history, bookmark, pin, check). */
  icon?: ReactNode;
  onClick: () => void;
  ariaLabel?: string;
  disabled?: boolean;
  /** Only for a tile that selects: whether it is selected. */
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      {...(pressed !== undefined && { 'aria-pressed': pressed })}
      className={cn(
        'grid h-11 max-w-48 min-w-0 content-center rounded-md border px-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset disabled:opacity-50',
        pressed ? 'border-exercise/60 bg-exercise/15' : cn('border-border bg-background', choiceHoverClass),
      )}
    >
      <span className="flex items-center gap-1 truncate text-sm font-medium">
        {icon}
        <span className="truncate">{title}</span>
      </span>
      <span className="tabular truncate text-micro text-muted-foreground">{detail}</span>
    </button>
  );
}

/**
 * A row of `SuggestionTile`s with its caption (`ListHeading inset`), scrolling sideways to the card's
 * edges: "Zuletzt" under a diary meal and under the training card ("Zuletzt · <Name>" for the next meal
 * under "Mahlzeit hinzufügen"). Children are `li`.
 */
export function SuggestionRow({
  caption,
  label,
  children,
}: {
  caption: ReactNode;
  /** The accessible name of the list. */
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <ListHeading inset>{caption}</ListHeading>
      <ul
        role="list"
        className="-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 pb-0.5"
        aria-label={label}
      >
        {children}
      </ul>
    </div>
  );
}
