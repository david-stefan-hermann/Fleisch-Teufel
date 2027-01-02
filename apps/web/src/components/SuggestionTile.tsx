import { useEffect, useRef, type ReactNode } from 'react';
import { dragScroll } from '@/components/dragScroll';
import { IconCheck, IconHistory, IconPinned, IconSavedItem } from '@/components/icons';
import { ListHeading } from '@/components/Page';
import { choiceHoverClass } from '@/components/tappable';
import { cn } from '@/lib/utils';

/**
 * The sign before a tile's title, one rule for meals and trainings: the check of a chosen tile, the
 * history of "Wie gestern", the pin of a pinned thing, the bookmark of a saved one.
 */
export function suggestionIcon({
  pressed,
  history,
  pinned,
  saved,
}: {
  pressed?: boolean;
  history?: boolean;
  pinned?: boolean;
  saved?: boolean;
}): ReactNode {
  if (pressed) return <IconCheck className="size-4 shrink-0 text-exercise" aria-hidden />;
  const Icon = history ? IconHistory : pinned ? IconPinned : saved ? IconSavedItem : null;
  return Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />;
}

/**
 * A suggestion one tap logs (the "Zuletzt" rows of the diary meals and the training card): a small
 * framed tile, name on top, amount and kcal below, in a row that scrolls sideways. `pressed` makes it a
 * toggle that selects (the training page), tinted in the training colour. A `picture` stands at the start,
 * centred over both lines; the icon keeps its place before the title. The tile is then wider by what the
 * picture takes, so the title keeps its room, and as high as without one.
 */
export function SuggestionTile({
  title,
  detail,
  icon,
  picture,
  onClick,
  ariaLabel,
  disabled,
  pressed,
}: {
  title: string;
  detail: string;
  /** The 16 px sign before the title (`suggestionIcon`). */
  icon?: ReactNode;
  /** `SavedPicture size="tile" alt=""`, only for a thing with a photo (no placeholder in a tile). */
  picture?: ReactNode;
  onClick: () => void;
  ariaLabel?: string;
  disabled?: boolean;
  /** Only for a tile that selects: whether it is selected. */
  pressed?: boolean;
}) {
  const lines = (
    <>
      <span className="flex items-center gap-1 truncate text-sm font-medium">
        {icon}
        <span className="truncate">{title}</span>
      </span>
      <span className="tabular truncate text-micro text-muted-foreground">{detail}</span>
    </>
  );
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      {...(pressed !== undefined && { 'aria-pressed': pressed })}
      className={cn(
        'h-11 min-w-0 rounded-md border text-left transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset disabled:opacity-50',
        picture ? 'flex max-w-56 items-center gap-1.5 pr-3 pl-1.5' : 'grid max-w-48 content-center px-3',
        pressed ? 'border-exercise/60 bg-exercise/15' : cn('border-border bg-background', choiceHoverClass),
      )}
    >
      {picture ? (
        <>
          {picture}
          <span className="grid min-w-0">{lines}</span>
        </>
      ) : (
        lines
      )}
    </button>
  );
}

/**
 * A row of `SuggestionTile`s with its caption (`ListHeading inset`): "Zuletzt" under a diary meal and under
 * the training card ("Zuletzt · <Name>" for the next meal under "Mahlzeit hinzufügen", outside a card).
 * It keeps the side margin of its card or of the page and scrolls sideways inside it; an end where more
 * follows fades out (`data-fade-start`, `data-fade-end`: a mask in `index.css`, nothing over the tiles),
 * so a cut tile is soft, never hard at the margin. A mouse grabs the row and drags it (`dragScroll`).
 * Children are `li`.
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
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // Written on the element (no render): which ends have more beyond them.
    const ends = () => {
      const more = list.scrollWidth - list.clientWidth;
      list.toggleAttribute('data-fade-start', more > 1 && list.scrollLeft > 1);
      list.toggleAttribute('data-fade-end', more > 1 && list.scrollLeft < more - 1);
    };
    list.addEventListener('scroll', ends, { passive: true });
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(ends);
    sizes?.observe(list);
    for (const tile of list.children) sizes?.observe(tile);
    ends();
    return () => {
      list.removeEventListener('scroll', ends);
      sizes?.disconnect();
    };
  });
  useEffect(() => (listRef.current ? dragScroll(listRef.current) : undefined), []);
  return (
    <div>
      <ListHeading inset>{caption}</ListHeading>
      <ul
        ref={listRef}
        role="list"
        className="suggestion-row flex gap-2 overflow-x-auto overscroll-x-contain pb-0.5"
        aria-label={label}
      >
        {children}
      </ul>
    </div>
  );
}
