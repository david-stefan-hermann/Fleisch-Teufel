import { Link, type LinkProps } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { IconExpand } from '@/components/icons';
import { PinMark } from '@/components/PinMark';
import { SwipeRow, type SwipeRowProps } from '@/components/SwipeRow';
import { rowClass, rowWithLinkClass } from '@/components/tappable';
import { readExpanded, setGroupExpanded } from '@/lib/expandedGroups';
import { cn } from '@/lib/utils';

type Swipe = Omit<SwipeRowProps, 'children'>;

/**
 * A diary row for entries logged together (a meal group, a training package): the one assembly of a
 * group row. A tap on the row opens the group's page (`to`: the title is a stretched link); only the
 * parts line ("3 Zutaten ⌄") expands and collapses the parts below (`children`, each a `GroupPart`).
 * The open state is remembered per session (`lib/expandedGroups`), so it survives a visit to a part.
 *
 * The row is 76 px high with its content at the top: the toggle's tap area runs from the parts line to
 * the row's bottom (44 px), as wide as its words and at least 72 px, above the stretched link (a button
 * cannot sit inside a link). The rest of the row, the picture included, is the link. The head swipes
 * (`swipe`, `SwipeRow`); `wrapHead` wraps the head only (a diary drag that moves the group without its
 * opened parts).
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
  wrapHead,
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
  /** `PinMark` after the title. */
  pinned?: boolean;
  /** The toggle's visible words ("3 Zutaten", "2 Aktivitäten · 1 Std. 15 Min."). */
  partsText: string;
  /** What the parts are called ("Zutaten", "Aktivitäten"): the opened list is "<partsNoun> von <title>". */
  partsNoun: string;
  /** The right column: macros of a meal, the kcal of a training. */
  value: ReactNode;
  /** `SwipeRow` props of the head (delete and copy the group, pin, `disabled` while a drag runs). */
  swipe: Swipe;
  /** Wraps the head only (not the opened parts). */
  wrapHead?: (head: ReactNode) => ReactNode;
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
      <div className={cn(rowWithLinkClass, 'relative min-h-19 w-full items-start select-none')}>
        <GroupRowBody
          leading={leading}
          titleIcon={titleIcon}
          pinned={pinned}
          value={value}
          title={
            <Link
              {...to}
              draggable={false}
              className="truncate after:absolute after:inset-0 focus-visible:outline-none"
            >
              {title}
            </Link>
          }
          parts={
            // The line lets taps through to the link; only the toggle and its `before:` area take them.
            <span className="pointer-events-none relative block">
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
      {wrapHead ? wrapHead(head) : head}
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
 * image closed with the parts as plain text. Picture or sign, title, pin mark, parts line, value.
 */
export function GroupRowBody({
  leading,
  titleIcon,
  title,
  pinned = false,
  parts,
  value,
}: {
  leading?: ReactNode;
  /** Shown only without `leading`. */
  titleIcon?: ReactNode;
  title: ReactNode;
  pinned?: boolean;
  parts: ReactNode;
  value: ReactNode;
}) {
  return (
    <>
      {leading}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 font-medium">
          {leading ? null : titleIcon}
          {title}
          {pinned && <PinMark />}
        </div>
        {parts}
      </div>
      {value}
    </>
  );
}

/**
 * "N Zutaten ⌄": grey 12 px with a turning arrow. Its tap area (`before:`) runs from the parts line to
 * the row's bottom, as wide as its words and at least 72 px, above the stretched title link; the click
 * never reaches that link.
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
      className="pointer-events-auto relative flex items-center gap-1 rounded-md text-xs text-muted-foreground before:absolute before:top-0 before:right-0 before:-bottom-7 before:left-0 before:z-10 before:min-w-18 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none"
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
