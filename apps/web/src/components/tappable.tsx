import { IconAdd, IconExpand, IconForward } from '@/components/icons';
import { Slot } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { CollapsibleTrigger } from '@/components/ui/collapsible';
import { Switch } from '@/components/ui/switch';
import { MarqueeText } from '@/components/MarqueeText';
import { Spinner } from '@/components/Spinner';
import { cn } from '@/lib/utils';

/*
 * The one design language for everything tappable that is not a Button
 * (docs/design-system.md). Highlights outside components/ui come only from here; a lint
 * rule refuses `hover:bg-accent` and `underline` anywhere else.
 */

/**
 * Row of a list that opens a page or logs: borderless, 56 px, pointer `bg-accent/60`. Keyboard focus is
 * `bg-accent` plus a 2 px inset ring in `--focus-ring` (3:1), so it never looks like a chosen row (`ChoiceList`).
 */
export const rowClass =
  'flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-accent/60 focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset';

/** `rowClass` for a row whose stretched link is the focus target. */
export const rowWithLinkClass =
  'flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-accent/60 has-[a:focus-visible]:bg-accent has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-focus-ring has-[a:focus-visible]:ring-inset';

/**
 * The one row of the diary cards: a food entry, a meal group, a single training, a training package, the
 * steps (also a waiting analysis, the drag preview and the day image). Content centred, 8 px above and
 * below it, 64 px high: the tallest kinds (a 48 px picture, a food entry with kcal, macro line and bar)
 * fit with those 8 px, so every row of a card is one height. The focus mark works both for a row that is
 * the link itself and for a row with a stretched link inside. Rows of the lists under "Mehr" keep
 * `rowClass` (56 px).
 */
export const diaryRowClass =
  'flex min-h-16 items-center gap-3 px-4 py-2 transition-colors hover:bg-accent/60 focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset has-[a:focus-visible]:bg-accent has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-focus-ring has-[a:focus-visible]:ring-inset';

/** A row lifted by a long press while it is dragged into another order (training card): over the others. */
export const liftedRowClass = 'relative z-10 bg-card shadow-lg select-none [-webkit-touch-callout:none]';

/** What is being changed in the field of the page (an entry, the name of a group or list): marked like a chosen row. */
export const editingClass = 'bg-accent';

/**
 * What takes the thing being dragged when it is let go (an entry for a photo, a closed group for an entry): a tint and a
 * 2 px inset frame in `primary`.
 */
export const dropTargetClass =
  'relative bg-primary/12 after:pointer-events-none after:absolute after:inset-0 after:inset-ring-2 after:inset-ring-primary';

/**
 * A setting that is on or off and takes effect at once: the whole row is the tap target (design
 * system E11). Never a hand-built row around a `Switch`.
 */
export function SwitchRow({
  label,
  icon,
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  label: ReactNode;
  /** A 20 px icon before the label. */
  icon?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        rowClass,
        'py-3 has-[button:focus-visible]:bg-accent has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-focus-ring has-[button:focus-visible]:ring-inset',
        // Disabled: the whole row looks it and takes no pointer, not only the small switch.
        'has-[button:disabled]:pointer-events-none has-[button:disabled]:opacity-50 has-[button:disabled]:[&_button]:opacity-100',
        className,
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 font-medium">{label}</span>
      <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
    </label>
  );
}

/**
 * A row that does something on the page itself (opens a dialog, logs, picks): `rowClass` as a button.
 * A row that opens a page is a link with `rowWithLinkClass`. `suggested`: the row the app thinks fits now (the bolus
 * rows, `bg-bolus/15`), before anything is chosen; the row says so in its label as well.
 */
export function RowButton({
  suggested = false,
  className,
  ...props
}: ComponentProps<'button'> & { suggested?: boolean }) {
  return (
    <button
      type="button"
      data-suggested={suggested || undefined}
      className={cn(rowClass, 'w-full text-left', suggested && 'bg-bolus/15 hover:bg-bolus/20', className)}
      {...props}
    />
  );
}

/** The dashed "hinzufügen" areas (only through `DashedAddButton`). */
const dashedAddClass =
  'flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-input text-sm font-medium text-muted-foreground transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none';

/**
 * "… hinzufügen" / "… anlegen" inside an editor or a list (an ingredient, an activity, a pose, an own
 * food, a meal of the diary): the dashed area, 44 px high (`size="lg"` 64 px: the drop area of the
 * diary), a plus unless `icon` says otherwise. `asChild` for a `Link` (it stays a link). `busy` (an action
 * running, `useSubmitting().busy`): disabled, the `Spinner` in place of the icon, the word stays.
 */
export function DashedAddButton({
  icon,
  size = 'default',
  asChild,
  busy = false,
  disabled,
  className,
  children,
  ...props
}: ComponentProps<'button'> & {
  icon?: ReactNode;
  size?: 'default' | 'lg';
  asChild?: boolean;
  busy?: boolean;
}) {
  const Comp = asChild ? Slot.Root : 'button';
  const spinning = busy && !asChild;
  return (
    <Comp
      {...(asChild ? {} : { type: 'button' as const })}
      disabled={disabled || spinning}
      aria-busy={spinning || undefined}
      className={cn(
        dashedAddClass,
        size === 'lg' ? 'h-16' : 'h-11',
        'disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {spinning ? (
        <Spinner />
      ) : icon === null ? null : (
        (icon ?? <IconAdd className="size-4 shrink-0" aria-hidden />)
      )}
      <Slot.Slottable>{children}</Slot.Slottable>
    </Comp>
  );
}

/** Pointer highlight of chips, choice cards, tiles and the week strip (each its own kind of control). */
export const choiceHoverClass = 'hover:bg-accent';

/**
 * The end line of a row (design system "A row in a card"): every sign at the end of a row has its glyph
 * centre 30 px from the row's right edge, so the signs of rows below each other stand on one vertical
 * line. `RowEnd` is the place for a glyph that is part of the row's link or button (`ItemRow openIcon`,
 * `RowArrow`, the arrow of `FooterRow`, `DisclosureRow`, `SectionToggle`): 28 px wide, it stands on the
 * row's 16 px padding and centres its glyph 14 px further in. A 44 px icon button at the end
 * (`ItemRow trailing`, `Button size="icon-lg"`) ends 8 px before the edge: its glyph centre lies on the
 * same line. The place gives back 6 px on its left (`-ml-1.5`): the text before it keeps the room a
 * 16 px arrow leaves free and stays at least 10 px off a 20 px pencil. Never nest it.
 */
export const rowEndClass = '-ml-1.5 flex w-7 shrink-0 items-center justify-center';

/** The 28 px end place of a row for one glyph (see `rowEndClass`). */
export function RowEnd({ children }: { children: ReactNode }) {
  return (
    <span className={rowEndClass} data-row-end="">
      {children}
    </span>
  );
}

function Glyph({ icon }: { icon: 'right' | 'down' }) {
  return icon === 'right' ? (
    <IconForward className="size-4 shrink-0 text-muted-foreground" aria-hidden />
  ) : (
    <IconExpand
      className="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded:rotate-180 group-data-[state=open]:rotate-180 motion-reduce:transition-none"
      aria-hidden
    />
  );
}

/** The arrow of a foot row or a section head, on the end line (`RowEnd`). */
function Arrow({ icon }: { icon: 'right' | 'down' }) {
  return (
    <RowEnd>
      <Glyph icon={icon} />
    </RowEnd>
  );
}

/**
 * The grey arrow at the right end of a row: right opens a page, down opens the row in place and turns
 * while the row (a `group`) is `aria-expanded`. As `ItemRow openIcon` it stands on the end line by
 * itself (`ItemRow` puts it into `RowEnd`); at the end of a row of its own make put it into `RowEnd`.
 */
export function RowArrow({ icon = 'right' }: { icon?: 'right' | 'down' }) {
  return <Glyph icon={icon} />;
}

const footerRowClass =
  'group flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset';

/**
 * The row at the foot of a card (design system "Foot of a card"): a hairline above, 16 px in, it goes
 * on. No background ever; the arrow sits on the end line of the rows above (`RowEnd`; right = a page,
 * down = opens and turns).
 * A disclosure inside content is `DisclosureRow`.
 */
export function FooterRow({
  children,
  icon,
  className,
  asChild,
  ...props
}: ComponentProps<'button'> & { icon: 'right' | 'down'; asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      {...(asChild ? {} : { type: 'button' as const })}
      data-row-foot=""
      className={cn(footerRowClass, 'border-t border-border/70 px-4', className)}
      {...props}
    >
      <Slot.Slottable>{children}</Slot.Slottable>
      <Arrow icon={icon} />
    </Comp>
  );
}

/** `FooterRow` as the trigger of a `Collapsible`. */
export function DisclosureRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <CollapsibleTrigger data-row-foot="" className={cn(footerRowClass, className)}>
      <span>{children}</span>
      <Arrow icon="down" />
    </CollapsibleTrigger>
  );
}

/**
 * Head of a collapsible section: the card title is the switch, the whole head row is tappable. The
 * heading holds the button (a heading inside a button is invalid and missing from the headings list).
 *
 * `onPage`: the head of a group of a list on the page ground (`ItemList lines="all"`), edge to edge, on a red that
 * comes in towards its line (`--group-head`); `plain` grey and without it, for what is no group of the person's ("Erledigt").
 * Its `action` (a `HeadMenu`, "Alle") stands on the end line; the switch is a stretched area under it, from the line above the head to its own line, so a
 * press darkens the whole row. The room above the name is part of the head, never a margin. `count` stands behind the
 * arrow.
 */
export function SectionToggle(props: SectionHeadProps | ListHeadProps) {
  if (props.onPage) return <ListHead {...props} />;
  const { children, className } = props;
  return (
    <h2 className="text-base font-semibold">
      <CollapsibleTrigger
        data-row-foot=""
        className={cn(
          'group flex min-h-12 w-full items-center justify-between gap-2 px-4 text-left focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset',
          className,
        )}
      >
        <span>{children}</span>
        <Arrow icon="down" />
      </CollapsibleTrigger>
    </h2>
  );
}

interface SectionHeadProps {
  children: ReactNode;
  className?: string;
  onPage?: false;
}

type ListHeadProps = {
  /** The group's name. */
  children: string;
  onPage: true;
  className?: string;
  count?: number;
  /** Without the red ground of a group. */
  plain?: boolean;
  action?: ReactNode;
  /** The name is being changed in the field of the page. */
  editing?: boolean;
} & { [key: `data-${string}`]: string | undefined };

function ListHead({
  children: name,
  onPage: _,
  className,
  count,
  plain = false,
  action,
  editing = false,
  ...data
}: ListHeadProps) {
  return (
    <div
      data-row-foot=""
      data-list-head=""
      className={cn(
        'relative -mx-4 flex min-h-13 items-center gap-2 border-b border-border/70 pt-2 pr-3 pl-4 text-sm',
        // Grey is too weak on the red with the pattern behind it.
        plain ? 'text-muted-foreground' : 'text-foreground',
        editing ? editingClass : !plain && 'bg-linear-to-b from-transparent to-group-head',
        className,
      )}
      {...data}
    >
      <CollapsibleTrigger
        aria-label={count === undefined ? name : `${name}, ${count}`}
        className="peer absolute inset-0 transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset active:bg-accent"
      />
      {/* What stands on the switch lets taps through to it, except the action. */}
      <h2 className="pointer-events-none relative flex min-w-0 font-semibold">
        <MarqueeText text={name} replay={false} />
      </h2>
      <span className="pointer-events-none relative ml-1 transition-transform peer-data-[state=open]:rotate-180 motion-reduce:transition-none">
        <IconExpand className="size-4" aria-hidden />
      </span>
      {count !== undefined && <span className="tabular pointer-events-none relative">{count}</span>}
      {action && (
        <div
          // A short word ("Alle") is 44 px wide to hit: beside it lies the switch.
          className={cn(
            'head-icons relative ml-auto [&>button:not([data-size])]:min-w-11 [&>button:not([data-size])]:text-right',
            !plain && '[&>button:not([data-size])]:text-foreground',
          )}
          data-head-cluster=""
        >
          {action}
        </div>
      )}
    </div>
  );
}

/**
 * A word or value in a header that is tappable: a 32 px box, tap area 44 px, a press darkens it
 * (`active:`, a finger has no hover): that is its one sign of being tappable, no arrow after it.
 */
export const inlineTargetClass =
  'relative inline-flex h-8 items-center gap-1 rounded-md px-2 -mx-2 transition-colors hover:bg-accent/60 active:bg-accent aria-expanded:bg-accent data-[state=open]:bg-accent focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 after:absolute after:-inset-y-1.5 after:inset-x-0';

/**
 * `inlineTargetClass` as a button (`asChild` for a link or a menu trigger). `twoLine`: a value with a second
 * line under it (the meal a page logs into: name, time), a 44 px box that keeps its place in a header row
 * (no negative margin). `inTitle`: the name of a record as the title in the page's content (`RecordTitle`,
 * through `NameTitle` and the name of `/diary-meal`): a block as wide as its words that wraps, its press
 * mark 8 px around the words on every side (negative margins), so the words start where a plain title
 * starts. `small`: a line of small text under a name (the note of an exercise), as high as that line. `onPhoto` on the dark big photo view (the photo's day and time).
 */
export function InlineTarget({
  className,
  asChild,
  twoLine,
  inTitle,
  small,
  onPhoto,
  children,
  ...props
}: ComponentProps<'button'> & {
  asChild?: boolean;
  twoLine?: boolean;
  inTitle?: boolean;
  small?: boolean;
  onPhoto?: boolean;
}) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      {...(asChild ? {} : { type: 'button' as const })}
      className={cn(
        inlineTargetClass,
        twoLine && 'mx-0 h-11 leading-tight after:inset-y-0',
        // A record's title in the content: wraps (plain, not balanced, so the box ends close to its longest
        // line), 8 px of press mark on each side and above and below the words (`-m-2 p-2`: the words keep
        // the place of a plain title), at least 44 px high.
        inTitle && '-my-2 flex h-auto min-h-11 w-fit py-2 text-left text-wrap after:inset-y-0',
        small && 'h-5 after:inset-y-0',
        // On the dark big photo view: the hover of its surfaces, a light focus ring.
        onPhoto &&
          'hover:bg-photo-surface-2 active:bg-photo-surface-2 focus-visible:ring-focus-ring-on-photo',
        className,
      )}
      {...props}
    >
      {children}
    </Comp>
  );
}

/** Text that does something: underlined, red or grey; `inline` inherits the size of its sentence. */
function textLinkClass({ tone = 'primary', inline }: { tone?: 'primary' | 'quiet'; inline?: boolean } = {}) {
  return cn(
    'font-medium underline underline-offset-2 focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none rounded-md',
    // On its own a link is 44 px to hit (the `after:` area); inside a sentence it keeps the line
    // (WCAG 2.5.8 exception, `data-tap-exempt` for the tap target test).
    // inline-block: a link (`asChild` with an `<a>`) is inline and would carry its area only on its line box.
    !inline &&
      "relative inline-block text-sm after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']",
    tone === 'primary' ? 'text-primary' : 'text-muted-foreground transition-colors hover:text-foreground',
  );
}

export function TextLink({
  tone,
  inline,
  className,
  asChild,
  ...props
}: ComponentProps<'button'> & { tone?: 'primary' | 'quiet'; inline?: boolean; asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      {...(asChild ? {} : { type: 'button' as const })}
      {...(inline && { 'data-tap-exempt': 'inline' })}
      className={cn(textLinkClass({ tone, inline }), className)}
      {...props}
    />
  );
}
