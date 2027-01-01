import { Link, type LinkProps } from '@tanstack/react-router';
import { Children, type ComponentProps, type MouseEvent, type ReactNode, type Ref } from 'react';
import { IconError, IconWarning } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { RowTitle } from '@/components/RowTitle';
import { SortableRow, useRowDrag } from '@/components/Sortable';
import { SwipeRow, type SwipePin } from '@/components/SwipeRow';
import { editingClass, FooterRow, rowClass, RowButton, RowEnd } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

/** The figure at the end of a row: number 16 px, the unit small right behind it, `sub` under it. */
export interface ItemValue {
  value: ReactNode;
  unit?: string;
  /** A change on the line of the value, small and grey behind the unit ("+0,2" in the weight list). */
  delta?: string;
  sub?: ReactNode;
  tone?: 'exercise' | 'over' | 'good';
}

const VALUE_TONE = {
  exercise: 'text-exercise-text',
  over: 'text-over',
  good: 'text-good-text',
} as const;

function RowValue({ value, unit, delta, sub, tone }: ItemValue) {
  return (
    <span className="shrink-0 text-right">
      <span className="block whitespace-nowrap">
        <span className={cn('tabular text-base font-semibold', tone && VALUE_TONE[tone])}>{value}</span>
        {unit && <span className="text-xs text-muted-foreground"> {unit}</span>}
        {delta && <span className="tabular ml-2 text-xs text-muted-foreground">{delta}</span>}
      </span>
      {sub && <span className="block text-xs whitespace-nowrap text-muted-foreground">{sub}</span>}
    </span>
  );
}

/**
 * The one row of a list of records (plan K1, design system Z1): a record in a card or on the page
 * ground, at least 56 px high, 16 px in from the left, 16 px from the right (8 px before an action at
 * its end). The row either opens a page (`to`, the row up to the action is the link), opens a dialog
 * or expands (`onOpen`, a `RowButton`), or does nothing by itself. One action at its end goes into
 * `trailing` (`RowAction` for a word, an icon `Button size="icon-lg"` for trash or X); the figure
 * goes into `value`. `onDelete` lets the row be swiped away (always with an undo toast, and a visible
 * second way), `onCopy` and `pin` add the right swipe (`SwipeRow`); `pinned` shows `PinMark` before the
 * title. The title is a `RowTitle` (one line, a long name runs; `multiline` wraps). Put rows into an
 * `ItemList`.
 *
 * The end line (`RowEnd` in `components/tappable.tsx`): every sign at the end of a row has its glyph
 * centre 30 px from the row's right edge, whatever made it: the `openIcon` (wrapped in the 28 px
 * `RowEnd` on the 16 px padding), a 44 px icon button in `trailing` (ending 8 px before the edge), the
 * arrow of a `FooterRow` or `DisclosureRow` under the list. A word button (`RowAction`) ends where the
 * icon buttons end, 8 px before the edge (box on box); a `value` ends on the 16 px padding (text on
 * text), before the `openIcon` or 8 px before a `trailing` action. The e2e helper `rowEnds.ts` checks the
 * line in the gallery and on every route.
 *
 * Rows of one list where only some have a `trailing` icon button (deletable names beside standard ones):
 * the others take `trailingSign` (the lock of a name that cannot be deleted), so their `openIcon` stands
 * in the same column, left of the end line, as the `openIcon` of the rows with the button. The sign is
 * passive: its 44 px place lies inside the link or button (a tap there opens too), its glyph centred on
 * the end line, and is marked `data-row-end-reserved`, which `rowEnds.ts` reads as a reserved end.
 *
 * `select` turns the row into one of a selection: a checkbox before `leading`, a click anywhere on the
 * row toggles it, a checked row is `bg-accent`. The link or button stays the same element (resting,
 * out of the tab order), so a long press that starts the selection keeps its finger on it.
 *
 * `leadingAction` is a control of its own before the link or button (the photo of an entry that unfolds): never
 * a button inside the button; while selecting it rests, a tap on it toggles the row too. `editing` marks the row whose text is being changed elsewhere on the page.
 *
 * `resting`: the row neither opens nor swipes while something else on the page is being chosen (the photos of entries).
 *
 * `sortKey` lets a long press drag the row (inside a `SortableList`, its key there); what hangs on the finger is the row
 * without its `details`.
 */
export function ItemRow({
  title,
  subtitle,
  lines,
  multiline = false,
  struck = false,
  badges,
  leading,
  leadingAction,
  value,
  to,
  onOpen,
  openIcon,
  openLabel,
  expanded,
  controls,
  details,
  trailing,
  trailingSign,
  below,
  onDelete,
  deleteLabel,
  leftKind,
  onCopy,
  copyLabel,
  pin,
  pinned = false,
  onPage = false,
  select,
  editing = false,
  resting: rests = false,
  sortKey,
  tabIndex,
  className,
  ...data
}: {
  title: ReactNode;
  /** One grey line under the title (truncated unless `multiline`). */
  subtitle?: ReactNode;
  /** Further lines with an icon each (a log line that failed or warned). */
  lines?: { text: ReactNode; tone: 'error' | 'warn' }[];
  /** Title and subtitle wrap, the subtitle in 14 px with its line breaks (error log, assistant turns). */
  multiline?: boolean;
  /** The title is crossed out (a ticked entry). */
  struck?: boolean;
  /** `Badge`s right after the title. */
  badges?: ReactNode;
  /** An icon (`size-5` in a 28 px place), a `MealPhoto` `size-12` (keeps the row at 56 px), a progress photo 48 x 64. */
  leading?: ReactNode;
  /** A control before the link or button (48 px at most), instead of `leading`. */
  leadingAction?: ReactNode;
  value?: ItemValue;
  /** Opens a page: the row up to `trailing` is the link. */
  to?: LinkProps;
  /** Opens a dialog or expands: the row up to `trailing` is a `RowButton`. */
  onOpen?: () => void;
  /**
   * At the right end of the link or button (`RowArrow`, a pencil `size-5`), on the row's end line
   * (`RowEnd`); not shown without `to` or `onOpen`.
   */
  openIcon?: ReactNode;
  /** The accessible name of the open button or link (its text otherwise). */
  openLabel?: string;
  /** `onOpen` opens and closes `details`: the button reports `aria-expanded` (a `RowArrow icon="down"` turns). */
  expanded?: boolean;
  /** The id of what `onOpen` opens. */
  controls?: string;
  /** Shown under the row, inside its swipe (the opened nutrients of an ingredient). */
  details?: ReactNode;
  /** One action at the end. */
  trailing?: ReactNode;
  /**
   * A passive sign (`IconLocked size-5`, with its words for screen readers in `sr-only`) in the place of
   * a 44 px icon button in `trailing`, inside the link or button, its glyph on the end line (no effect
   * with `trailing` or on a row that opens nothing): the `openIcon` stands where it stands on the rows
   * with the button.
   */
  trailingSign?: ReactNode;
  /** Actions under the text (`TextLink`s of an assistant turn). */
  below?: ReactNode;
  /** The row can be swiped away to the left (`SwipeRow`). */
  onDelete?: () => void;
  /** The name of the swipe's left button; default „<title>“ löschen (or weglassen) for a text title. */
  deleteLabel?: string;
  /** The left side deletes (default) or leaves the part out of this logging (X). */
  leftKind?: 'delete' | 'leaveOut';
  /** Swipe right copies (`SwipeRow onCopy`). */
  onCopy?: () => void;
  /** The hidden copy button's name; default „<title>“ kopieren for a text title. */
  copyLabel?: string;
  /** Swipe right with a rest pins (`SwipeRow pin`, only with `onCopy`; from `usePinAction`). */
  pin?: SwipePin;
  /** `PinMark` fixed before the title (`RowTitle`). */
  pinned?: boolean;
  /** A row on the page ground (`SwipeRow onPage`). */
  onPage?: boolean;
  /** A selection mode: while `active` the row toggles `checked` instead of opening. */
  select?: { active: boolean; checked: boolean; onCheck: (on: boolean) => void; label: string };
  /** The row's text is being changed in the field of the page (`EntryComposer`). */
  editing?: boolean;
  /** The row does nothing for now: no opening, no swipe. */
  resting?: boolean;
  /** The row's key in the `SortableList` around it: a long press drags it. */
  sortKey?: string;
  /** The row itself takes the focus (a desktop list that has keys of its own). */
  tabIndex?: number;
  className?: string;
} & { [key: `data-${string}`]: string | undefined }) {
  const { dragging } = useRowDrag();
  const interactive = Boolean(to || onOpen);
  const reserved = Boolean(trailingSign) && interactive && !trailing;
  const sel = select?.active ? select : undefined;
  const selecting = sel !== undefined;
  const marked = sel?.checked === true;
  // While selecting the whole row toggles; the checkbox toggles itself.
  const onRowClick = sel
    ? (e: MouseEvent) => {
        // The checkbox toggles itself; a `trailing` action does its own thing.
        if (!(e.target as Element).closest('[role="checkbox"], [data-row-trailing]'))
          sel.onCheck(!sel.checked);
      }
    : undefined;
  const check = sel && (
    <Checkbox checked={sel.checked} onCheckedChange={(v) => sel.onCheck(v === true)} aria-label={sel.label} />
  );
  // The link or button rests while selecting (same element, so a running press keeps it).
  const still = selecting || rests;
  const resting = still && 'pointer-events-none';
  const text = (
    <span className="min-w-0 flex-1">
      {/* Badges wrap under a long title instead of squeezing it to a few letters. */}
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        {/* The name through the one row title: pin first, a long name runs (`MarqueeText`). */}
        <RowTitle
          text={title}
          pinned={pinned}
          lines={multiline}
          className={cn('text-base font-medium', struck && 'line-through')}
        />
        {badges && <span className="flex max-w-full min-w-0 items-center gap-1">{badges}</span>}
      </span>
      {subtitle && (
        <span
          className={cn(
            'block text-muted-foreground',
            multiline ? 'text-sm break-words whitespace-pre-line' : 'truncate text-xs',
          )}
        >
          {subtitle}
        </span>
      )}
      {lines?.map((line, i) => (
        <span
          key={i}
          className={cn(
            'mt-0.5 flex items-start gap-1.5 text-xs',
            line.tone === 'error' ? 'text-destructive' : 'text-warn-text',
          )}
        >
          {line.tone === 'error' ? (
            <IconError className="mt-px size-3.5 shrink-0" aria-hidden />
          ) : (
            <IconWarning className="mt-px size-3.5 shrink-0" aria-hidden />
          )}
          <span className="min-w-0 break-words">{line.text}</span>
        </span>
      ))}
      {below && !interactive && <span className="mt-1 flex flex-wrap items-center gap-x-4">{below}</span>}
    </span>
  );
  const body = (
    <>
      {/* A 48 px picture (`SavedPicture`, `MealPhoto size-12`) hangs 4 px into the row's 8 px padding, so a
          row with one is 56 px like a row of text only (own foods, meals and trainings alike); a progress
          photo (48 x 64) keeps its taller row. */}
      {leading && <span className="flex shrink-0 items-center has-[>.size-12]:-my-1">{leading}</span>}
      {text}
      {value && <RowValue {...value} />}
      {/* Only on a row that opens something: a pencil on a plain row promises an action it lacks. */}
      {interactive && !selecting && openIcon && <RowEnd>{openIcon}</RowEnd>}
      {/* The 44 px place of the missing button, ending 8 px before the edge like it: the gap of 12 px
          less 4 px gives the 8 px a button keeps from the link or button before it; the sign centred in
          it stands where that button's glyph stands. */}
      {reserved && (
        <span
          data-row-end-reserved=""
          className="-ml-1 flex w-11 shrink-0 items-center justify-center self-stretch"
        >
          {trailingSign}
        </span>
      )}
    </>
  );
  const end = trailing && (
    <span data-row-trailing="" className="flex shrink-0 items-center">
      {trailing}
    </span>
  );
  // Before an action the link or button keeps 8 px, like a plain row (`pr-2`): the title gets the room.
  const openClass = cn(
    'min-w-0 flex-1',
    (trailing || reserved) && 'pr-2',
    (check || leadingAction) && 'pl-3',
  );
  const lead = (check || leadingAction) && (
    <span className="flex shrink-0 items-center gap-3 pl-4">
      {check}
      {leadingAction && (
        <span data-row-leading="" inert={selecting}>
          {leadingAction}
        </span>
      )}
    </span>
  );
  const wrapClass = cn(
    'flex items-stretch',
    trailing && 'pr-2',
    selecting && 'cursor-pointer',
    marked && 'bg-accent',
    editing && editingClass,
    className,
  );
  let row: ReactNode;
  if (to) {
    row = (
      <div className={wrapClass} onClick={onRowClick}>
        {lead}
        <Link
          {...to}
          aria-label={openLabel}
          tabIndex={still ? -1 : undefined}
          // A row that can be selected by a long press (or dragged): no native drag of the link under the finger.
          draggable={select || sortKey ? false : undefined}
          className={cn(rowClass, openClass, resting)}
        >
          {body}
        </Link>
        {end}
      </div>
    );
  } else if (onOpen) {
    row = (
      <div className={wrapClass} onClick={onRowClick}>
        {lead}
        <RowButton
          className={cn(openClass, expanded !== undefined && 'group', resting)}
          onClick={still ? undefined : onOpen}
          tabIndex={still ? -1 : undefined}
          aria-label={openLabel}
          aria-disabled={rests || undefined}
          aria-expanded={expanded}
          aria-controls={controls}
        >
          {body}
        </RowButton>
        {end}
      </div>
    );
  } else {
    row = (
      <div
        className={cn(
          'flex min-h-14 items-center gap-3 py-2 pl-4',
          trailing ? 'pr-2' : 'pr-4',
          selecting && 'cursor-pointer',
          marked && 'bg-accent',
          editing && editingClass,
          className,
        )}
        onClick={onRowClick}
      >
        {check}
        {/* A 48 px control (a photo) hangs into the padding like `leading`: the row keeps its 56 px. */}
        {leadingAction && (
          <span data-row-leading="" inert={selecting} className="-my-1 flex shrink-0 items-center">
            {leadingAction}
          </span>
        )}
        {body}
        {/* The action hangs into the row's 8 px padding, as it does beside a link or button (where it
            stands outside the padded element): a 44 px button keeps both kinds of rows at 56 px. */}
        {trailing && (
          <span data-row-trailing="" className="-my-2 flex shrink-0 items-center">
            {trailing}
          </span>
        )}
      </div>
    );
  }
  if (below && interactive) {
    row = (
      <>
        {row}
        {/* 12 px above and below and 24 px between wrapped lines: the 44 px areas of the `TextLink`s
            stay off the row above and the next row. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-6 px-4 py-3">{below}</div>
      </>
    );
  }
  const lifted = row;
  if (details) {
    row = (
      <>
        {row}
        {details}
      </>
    );
  }
  if (onDelete || onCopy) {
    const leftWord = leftKind === 'leaveOut' ? 'weglassen' : 'löschen';
    row = (
      <SwipeRow
        onDelete={onDelete}
        deleteLabel={
          deleteLabel ??
          (typeof title === 'string'
            ? `„${title}“ ${leftWord}`
            : leftKind === 'leaveOut'
              ? 'Weglassen'
              : 'Löschen')
        }
        leftKind={leftKind}
        onCopy={onCopy}
        copyLabel={copyLabel ?? (typeof title === 'string' ? `„${title}“ kopieren` : undefined)}
        pin={pin}
        onPage={onPage}
        disabled={still || dragging}
      >
        {row}
      </SwipeRow>
    );
  }
  if (sortKey !== undefined)
    return (
      <SortableRow
        id={sortKey}
        data={{ name: typeof title === 'string' ? title : (openLabel ?? 'Eintrag') }}
        lifted={lifted}
        {...data}
      >
        {row}
      </SortableRow>
    );
  return (
    <li
      {...data}
      tabIndex={tabIndex}
      className={
        tabIndex === undefined
          ? undefined
          : 'outline-none focus-visible:inset-ring-2 focus-visible:inset-ring-focus-ring'
      }
    >
      {row}
    </li>
  );
}

/**
 * The list around `ItemRow`s: borderless, a hairline between rows. `onPage` for a list on the page
 * ground (edge to edge; as the first thing of the page it starts at the head's line, `Page` drops its top
 * space for it), `lines="all"` a hairline under every row, the last one too, for lists that follow each other on
 * the page ground: what stands before the list (`RecordTitle onList`, `SectionToggle onPage`, the page head) brings the
 * line above its first row, so no two lines ever stand side by side. `empty` the grey line
 * while there are no rows, `more` a footer row that loads or shows more ("Ältere laden").
 */
export function ItemList({
  label,
  onPage = false,
  lines = 'between',
  empty,
  more,
  className,
  listRef,
  children,
  ...data
}: {
  /** The accessible name of the list. */
  label?: string;
  onPage?: boolean;
  lines?: 'between' | 'all';
  /** Shown (`EmptyState compact`) while there are no rows. */
  empty?: string;
  more?: { label: string; onClick: () => void };
  className?: string;
  /** The `ul` (a page that measures or scrolls its rows, the food search). */
  listRef?: Ref<HTMLUListElement>;
  children?: ReactNode;
} & { [key: `data-${string}`]: string | undefined }) {
  const hasRows = Children.toArray(children).length > 0;
  if (!hasRows && !empty && !more) return null;
  return (
    <div className={cn(onPage && '-mx-4', className)} data-flush-list={onPage && hasRows ? '' : undefined}>
      {hasRows ? (
        <ul
          ref={listRef}
          role="list"
          className={lines === 'all' ? '*:border-b *:border-border/70' : 'divide-y divide-border/70'}
          aria-label={label}
          {...data}
        >
          {children}
        </ul>
      ) : (
        empty && <EmptyState compact title={empty} />
      )}
      {more && (
        <FooterRow icon="down" onClick={more.onClick}>
          {more.label}
        </FooterRow>
      )}
    </div>
  );
}

/** A word as the action at the end of a row ("Wiederherstellen", "Abmelden"): 40 px to see, 44 px to hit. */
export function RowAction({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button variant="outline" size="default" className={cn('shrink-0', className)} {...props} />;
}
