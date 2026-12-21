import { Link, type LinkProps } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { IconExpand } from '@/components/icons';
import { RowTitle } from '@/components/RowTitle';
import { SwipeRow, type SwipeRowProps } from '@/components/SwipeRow';
import { diaryRowClass, rowClass } from '@/components/tappable';
import { readExpanded, setGroupExpanded } from '@/lib/expandedGroups';
import { cn } from '@/lib/utils';

type Swipe = Omit<SwipeRowProps, 'children'>;

/**
 * A diary row for entries logged together (a meal group, a training package): the one assembly of a
 * group row. A tap on the row opens the group's page (`to`: the title is a stretched link); only the
 * parts line ("3 Zutaten ⌄") expands and collapses the parts below (`children`, each a `GroupPart`).
 * The open state is remembered per session (`lib/expandedGroups`), so it survives a visit to a part.
 *
 * The row is the one diary row (`diaryRowClass`: 64 px, content centred, 8 px above and below). The
 * toggle's box reaches 4 px above its words and its tap area 12 px beyond the box, so it ends on the row's
 * bottom and takes 21 px around the box's middle; as wide as its words and at least 72 px, above the
 * stretched link (a button cannot sit inside a link). The rest of the row, the picture included, is the link. The head swipes
 * (`swipe`, `SwipeRow`). A drag that sorts the row takes the whole row with its opened parts (the
 * diary's `SortableRow` around it).
 */
export function GroupRow({
  id,
  to,
  title,
  leading,
  titleIcon,
  pinned = false,
  partsText,
  partsNoun,
  value,
  swipe,
  children,
}: {
  /** The group's id: the list id and the remembered open state. */
  id: string;
  /** The group's page: the title, and the row outside the toggle, is this link. */
  to: LinkProps;
  title: string;
  /** Picture before the title, 48 px (`MealPhoto` with `PhotoCount`, `SavedPicture size="row"`). */
  leading?: ReactNode;
  /** A 16 px sign before the title, shown when there is no `leading` picture. */
  titleIcon?: ReactNode;
  /** `PinMark` fixed before the title (`RowTitle`). */
  pinned?: boolean;
  /** The toggle's visible words ("3 Zutaten", "2 Aktivitäten · 1 Std. 15 Min."). */
  partsText: string;
  /** What the parts are called ("Zutaten", "Aktivitäten"): the opened list is "<partsNoun> von <title>". */
  partsNoun: string;
  /** The right column: macros of a meal, the kcal of a training. */
  value: ReactNode;
  /** `SwipeRow` props of the head (delete and copy the group, pin, `disabled` while a drag runs). */
  swipe: Swipe;
  /** The parts, each a `GroupPart`. */
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(() => readExpanded().has(id));
  function toggle() {
    setExpanded(!expanded);
    setGroupExpanded(id, !expanded);
  }
  const listId = `group-items-${id}`;
  const head = (
    <SwipeRow {...swipe}>
      <div className={cn(diaryRowClass, 'relative w-full select-none')}>
        <GroupRowBody
          leading={leading}
          titleIcon={titleIcon}
          pinned={pinned}
          value={value}
          title={title}
          // The name runs inside the stretched link; the link's `after:` area stays the row.
          wrapTitle={(name) => (
            <Link
              {...to}
              draggable={false}
              className="block min-w-0 after:absolute after:inset-0 focus-visible:outline-none"
            >
              {name}
            </Link>
          )}
          parts={
            // The line lets taps through to the link; only the toggle and its `before:` area take them. 24 px
            // high under the 24 px title, so title and line fill the row between its 8 px paddings.
            <span className="pointer-events-none relative flex h-6 items-start">
              <PartsToggle
                expanded={expanded}
                onToggle={toggle}
                controls={listId}
                label={`${partsText} von ${title}`}
              >
                {partsText}
              </PartsToggle>
            </span>
          }
        />
      </div>
    </SwipeRow>
  );
  return (
    <>
      {head}
      {expanded && (
        <PartsList id={listId} label={`${partsNoun} von ${title}`}>
          {children}
        </PartsList>
      )}
    </>
  );
}

/** One opened part of a `GroupRow`: a link to the part's page (48 px, indented, 14 px) that swipes. */
export function GroupPart({ to, swipe, children }: { to: LinkProps; swipe: Swipe; children: ReactNode }) {
  return (
    <li className="border-b border-border/50 last:border-b-0">
      <SwipeRow {...swipe}>
        <Link {...to} className={cn(rowClass, 'select-none', partRowClass)} draggable={false}>
          {children}
        </Link>
      </SwipeRow>
    </li>
  );
}

/**
 * What a group row shows, without link and toggle: `GroupRow` renders it with them, the shared day
 * image closed with the parts as plain text (`still`). Picture or sign, then the `RowTitle` (pin mark
 * before the name), parts line, value.
 */
export function GroupRowBody({
  leading,
  titleIcon,
  title,
  wrapTitle,
  still = false,
  pinned = false,
  parts,
  value,
}: {
  leading?: ReactNode;
  /** Shown only without `leading`. */
  titleIcon?: ReactNode;
  title: string;
  /** Puts the name into the row's link (`RowTitle wrap`). */
  wrapTitle?: (name: ReactNode) => ReactNode;
  /** The name never runs (the shared day image). */
  still?: boolean;
  pinned?: boolean;
  parts: ReactNode;
  value: ReactNode;
}) {
  return (
    <>
      {leading}
      <div className="min-w-0 flex-1">
        <RowTitle
          text={title}
          pinned={pinned}
          icon={leading ? null : titleIcon}
          still={still}
          wrap={wrapTitle}
          className="font-medium"
        />
        {parts}
      </div>
      {value}
    </>
  );
}

/**
 * "N Zutaten ⌄": grey 12 px with a turning arrow, its box the upper 20 px of the 24 px parts line. Its tap
 * area (`before:`) reaches 11 px above the box (it ends 1 px under the middle of the title, so a tap on the
 * name still opens the row) and 12 px below it, to the row's bottom: 21 px around the words' middle hit it
 * in both states. As wide as its words and at least 72 px, above the stretched title link; the click never reaches
 * that link.
 */
function PartsToggle({
  expanded,
  onToggle,
  controls,
  label,
  children,
}: {
  expanded: boolean;
  onToggle: () => void;
  /** The id of the list it opens. */
  controls: string;
  /** The accessible name ("3 Zutaten von Bowl"). */
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={label}
      draggable={false}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="pointer-events-auto relative flex h-5 w-fit items-center gap-1 rounded-md text-xs text-muted-foreground before:absolute before:-top-2.75 before:right-0 before:-bottom-3 before:left-0 before:z-10 before:min-w-18 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none"
    >
      {children}
      <IconExpand
        className={cn(
          'size-3.5 transition-transform motion-reduce:transition-none',
          expanded && 'rotate-180',
        )}
        aria-hidden
      />
    </button>
  );
}

/**
 * The opened parts on a muted ground under the row. `role="list"`: Safari drops the list role of a
 * `ul` without bullets.
 */
function PartsList({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <ul role="list" id={id} className="border-t border-border/70 bg-muted/40" aria-label={label}>
      {children}
    </ul>
  );
}

/** The link of an opened part: 48 px high, indented under the row's title, 14 px. */
const partRowClass = 'min-h-12 pl-10 text-sm';
