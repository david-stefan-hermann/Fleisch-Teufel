import { Link, useRouter, type LinkProps } from '@tanstack/react-router';
import { IconBack, IconForward } from '@/components/icons';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from 'react';
import { MarqueeText } from '@/components/MarqueeText';
import { PageFooter } from '@/components/PageFooter';
import { PageShell } from '@/components/PageShell';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageTitle';
import { goBackOr } from '@/lib/history';
import { PageFrameContext, SaidTitleContext } from '@/lib/pageFrame';
import { cn } from '@/lib/utils';

interface PageProps {
  title: ReactNode;
  /** The page's name for the document title when `title` is more than plain text. */
  docTitle?: string;
  /** Show a back button (history back, or the given fallback path when there is no history). */
  back?: boolean | string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Pages inside the tab layout leave room for the tab bar. */
  withTabBar?: boolean;
  /** Content shown under the title inside the sticky header (e.g. tabs, search). */
  headerExtra?: ReactNode;
  /** The page's primary action in a sticky bottom bar (`PageFooter`); implies no tab bar. */
  footer?: ReactNode;
  /** Replaces the back navigation (e.g. leave a sub-state of the page instead of the page). */
  onBack?: () => void;
  /** The devil pattern behind the page (`.page-pattern`); off while a camera picture shows. */
  pattern?: boolean;
  /** A page for a wide screen (the history view on a computer): header and content up to `max-w-7xl`. */
  wide?: boolean;
  /**
   * A page with a text field in its `footer` (`EntryComposer`): it scrolls inside a box of its own (`PageShell`) that
   * ends at the iOS keyboard, so its head never moves, and the list ends directly at the footer.
   */
  followKeyboard?: boolean;
  /** With `followKeyboard`: the list gives way beyond its ends like a native one (`PageShell`), nothing else moves. */
  rubberBand?: boolean;
}

export function Page({
  title,
  docTitle,
  back,
  actions,
  children,
  className,
  withTabBar = true,
  headerExtra,
  footer,
  onBack,
  pattern = true,
  wide = false,
  followKeyboard = false,
  rubberBand = false,
}: PageProps) {
  const width = wide ? 'max-w-7xl' : 'max-w-xl';
  const router = useRouter();
  const headerRef = useRef<HTMLElement>(null);
  const patternRef = useRef<HTMLDivElement>(null);
  // The pattern's band starts below the sticky header, which is taller with `headerExtra` (week strip, tabs).
  useLayoutEffect(() => {
    const header = headerRef.current;
    const layer = patternRef.current;
    if (!header || !layer || typeof ResizeObserver === 'undefined') return;
    const follow = () => layer.style.setProperty('--band-from', `${header.offsetHeight}px`);
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(header);
    return () => observer.disconnect();
  }, [pattern]);
  usePageTitle(docTitle ?? (typeof title === 'string' ? title : undefined));
  const goBack = () => {
    if (onBack) return onBack();
    // Only this app's history counts: a deep link in a tab with other pages must not leave the app.
    goBackOr(router.history, 1, () => void router.navigate({ to: typeof back === 'string' ? back : '/' }));
  };
  // In a card of a computer the card draws the page's head and footer (`PageCard`).
  const frame = useContext(PageFrameContext);
  if (frame) return frame({ actions, headerExtra, footer, children });
  const behind = pattern && <div ref={patternRef} aria-hidden className="page-pattern" />;
  const head = (
    <header
      ref={headerRef}
      data-page-head=""
      className={cn(
        // Nothing in a head is selected: a press near it would open the text menu of iOS over it.
        'z-30 border-b bg-background pt-[var(--safe-top)] select-none [-webkit-touch-callout:none]',
        followKeyboard ? 'absolute inset-x-0 top-0' : 'sticky top-0',
      )}
    >
      <div className={cn('mx-auto flex min-h-14 w-full items-center gap-1 px-2', width)}>
        {back ? (
          // z-10: the title's marquee reaches 6 px to the left for its fade and, while it runs, paints above
          // the back button's hit area; the button stays on top so its 44 px still take the tap.
          <Button variant="ghost" size="icon" onClick={goBack} aria-label="Zurück" className="z-10">
            <IconBack className="size-6" aria-hidden />
          </Button>
        ) : (
          <span className="w-2" />
        )}
        <h1
          className={cn(
            'min-w-0 flex-1 text-lg font-semibold tracking-tight',
            // One line (plan 2026-12-koepfe-ein-menue, H5): a text title that does not fit runs in
            // `MarqueeText` (a tap runs it once more); a title that is a control (the diary's date) brings
            // its own cut (`truncate` inside) and its focus mark. The h1 clips only sideways
            // (`overflow-x-clip`; `overflow-hidden` would also cut the mark above and below the control) and
            // keeps room for the 3 px mark: 11 px to the left (the control's 8 px overhang plus the mark),
            // 3 px to the right (the control ends at the title's edge). The negative margins keep the
            // title's own box where it was. A record page names only its kind here ("Eintragen", "Meal");
            // the record's name stands in the content (`RecordTitle`).
            typeof title !== 'string' &&
              '-mr-0.75 -ml-2.75 overflow-x-clip pr-0.75 pl-2.75 whitespace-nowrap',
          )}
        >
          {typeof title === 'string' ? <MarqueeText text={title} /> : title}
        </h1>
        {actions && (
          // The head cluster (`head-icons` in index.css, H6): icon buttons one `--head-icon-pitch` wide,
          // their 44 px areas touching. Header icons are 24 px (the button default is 16 px); an explicit
          // size- class still wins. `data-head-cluster`: the head checks of `e2e/tapTargets.ts`.
          <div data-head-cluster="" className="head-icons [&_:is(button,a)_svg:not([class*='size-'])]:size-6">
            {actions}
          </div>
        )}
      </div>
      {headerExtra && <div className={cn('mx-auto w-full px-4 pb-3', width)}>{headerExtra}</div>}
    </header>
  );
  const content = (
    <main
      id="main"
      className={cn(
        'mx-auto w-full flex-1 px-4 pt-4',
        // A flush list (`ItemList onPage` with rows) as the first thing starts at the head's line: its first
        // row brings the same inner space as every other row, so the page's top space would double it.
        // `data-flush-host`: the one wrapper of a page with tab panels around the list.
        'has-[>[data-flush-list]:first-child]:pt-0 has-[>[data-flush-host]:first-child>[data-flush-list]:first-child]:pt-0',
        width,
        // The same for a list with groups, whatever its first block is: rows, a group's head, "Erledigt".
        followKeyboard && 'has-[[data-flush-list],[data-list-head]]:pt-0',
        footer
          ? !followKeyboard && 'pb-4'
          : withTabBar
            ? 'pb-[calc(var(--tabbar-h)+var(--safe-bottom)+1.5rem)]'
            : 'pb-[calc(var(--safe-bottom)+1.5rem)]',
        className,
      )}
    >
      {children}
    </main>
  );
  const foot = footer && <PageFooter followKeyboard={followKeyboard}>{footer}</PageFooter>;
  if (followKeyboard)
    return (
      <PageShell behind={behind} head={head} foot={foot} rubberBand={rubberBand}>
        {content}
      </PageShell>
    );
  return (
    // `relative` without a z-index: no stacking context, or everything in the page (also the diary's
    // DragOverlay) would sit under the tab bar. `--page-reserve`: the height a page coming back needs for its
    // scroll position until its data is there (`lib/scrollPlaces.ts`).
    <div className="relative flex min-h-[max(100dvh,var(--page-reserve,0px))] flex-col">
      {behind}
      {head}
      {content}
      {foot}
    </div>
  );
}

const SectionTitled = createContext(false);

const metaClass = 'tabular flex shrink-0 items-center gap-2 text-sm text-muted-foreground';

/**
 * A card (plan K5): optional title row with `subtitle` (grey, after the title, wraps below it), `meta`
 * next to the title ("N kcal", badges, a link to the record's page) and `action` at its end. Content
 * that is text or a form goes into `SectionBody`; lists (`ItemList`) stand edge to edge without it.
 *
 * The one card head: pages never build its boxes. The title
 * column takes the room the action leaves (`flex-1`), the title gives way inside it (one line: a plain
 * title runs in `MarqueeText`, plan 2026-12-koepfe-ein-menue H5), `meta` and the action keep their width, so
 * title, meta and icons never lie on each other. The action is the head cluster (`head-icons`, H6); pass
 * its icon buttons as a fragment. A head with an action is 44 px plus the top space, so
 * its icons keep their 44 px areas above the first row.
 *
 * `link`: the head row opens the card's page (a diary meal). `meta` and a forward arrow become the link,
 * whose area (`after:`) covers the whole head row; the title's controls (the name's menu button) and the
 * action stand above it, so a tap on them never reaches the link. The link carries `label` (what it
 * opens, for screen readers and the keyboard); the rows below are no part of it.
 */
export function Section({
  title,
  subtitle,
  meta,
  action,
  children,
  className,
  ref,
  link,
  'aria-label': ariaLabel,
}: {
  title?: ReactNode;
  /** A grey addition to the title ("3 Aktivitäten", "Nichts wird gesendet"). */
  subtitle?: ReactNode;
  /** Next to the title: grey figures and badges ("N kcal"); a link to the record's page goes into the title. */
  meta?: ReactNode;
  /** Icon buttons (`size="icon"`) or one `SectionTextAction`, as a fragment: the head draws their box. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLElement>;
  /** The head row opens this page (`to`); `label` names the link ("Frühstück, 420 kcal"). */
  link?: { to: LinkProps; label: string };
  /** Names a card without a title (a region for screen readers and tests). */
  'aria-label'?: string;
}) {
  const said = useContext(SaidTitleContext);
  const repeats =
    said !== null &&
    !action &&
    !meta &&
    !subtitle &&
    !link &&
    typeof title === 'string' &&
    (said === true || said === title);
  const head = !!(title || action) && !repeats;
  return (
    <section
      ref={ref}
      aria-label={ariaLabel}
      className={cn(
        // overflow-hidden: full-bleed rows (swipe actions, hover backgrounds) follow the rounded corners.
        'mb-4 overflow-hidden rounded-lg border border-border/70 bg-card shadow-card',
        className,
      )}
    >
      {head && (
        // The end line (`RowEnd` in `components/tappable.tsx`): a head icon (`size="icon"`, one
        // `--head-icon-pitch` of 36 px wide in the head cluster) ends 12 px from the edge, so its glyph
        // centre lies 30 px from it like the end signs of the rows below. Its 44 px area keeps 8 px.
        <div
          data-section-head=""
          className={cn(
            'flex items-center gap-2 pt-2 pl-4',
            action ? 'min-h-13 pr-3' : 'min-h-12 pr-4',
            link && 'relative',
          )}
        >
          {title && (
            // 12 px between title and `meta` (`meta` holds figures and badges, never a control).
            <div className="flex min-w-0 flex-1 items-center gap-x-3">
              {/* One line (H5): a plain title runs in `MarqueeText` when it does not fit, a title that is a
                  control (the meal card's head link, `min-w-0`) brings its own; the subtitle keeps its width
                  behind it. No `overflow-hidden` here: it would cut the hit area of a control. */}
              <h2
                className={cn(
                  'flex min-w-0 items-baseline gap-x-1 text-base font-semibold',
                  // Above the head link's area: a control in the title takes its own taps.
                  link && 'relative z-10',
                )}
              >
                {typeof title === 'string' ? <MarqueeText text={title} /> : title}
                {subtitle && (
                  <>
                    {' '}
                    <span className="tabular shrink-0 text-sm font-normal whitespace-nowrap text-muted-foreground">
                      {subtitle}
                    </span>
                  </>
                )}
              </h2>
              {link ? (
                // Its area: the head row below the head's top space (that space stays with what stands
                // above the card, the time of a diary meal, whose area reaches into it).
                <Link
                  {...link.to}
                  aria-label={link.label}
                  draggable={false}
                  data-section-meta=""
                  className={cn(
                    metaClass,
                    'select-none after:absolute after:inset-x-0 after:top-2 after:bottom-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-focus-ring focus-visible:after:ring-inset',
                  )}
                >
                  {meta}
                  <IconForward className="size-4 shrink-0" aria-hidden />
                </Link>
              ) : (
                meta && (
                  <div data-section-meta="" className={metaClass}>
                    {meta}
                  </div>
                )
              )}
            </div>
          )}
          {/* Marks the action for the end line check (`e2e/rowEnds.ts`) and the head checks (`tapTargets.ts`);
              `head-icons` is the one head cluster (H6). */}
          {action && (
            <div
              className={cn('head-icons ml-auto', link && 'relative z-10')}
              data-section-action=""
              data-head-cluster=""
            >
              {action}
            </div>
          )}
        </div>
      )}
      <SectionTitled.Provider value={head}>{children}</SectionTitled.Provider>
    </section>
  );
}

/**
 * A word as the action of a card head ("Alle löschen"): a ghost `Button` whose word, not its invisible
 * box, ends 8 px from the card edge, on the edge of the `RowAction` boxes below. The head keeps 12 px
 * for icon buttons (`Section`); this button cancels that with its margin, so its box (hover, hit
 * area) reaches exactly to the card edge and is never cut; its focus ring is an inset one (`ring-inset`),
 * since an outer ring would end under the card's `overflow-hidden`. Next to icon buttons put it last. A word
 * has no glyph: the end line check leaves it out.
 */
export function SectionTextAction({
  variant = 'ghost',
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'size' | 'variant'> & { variant?: 'ghost' | 'ghost-destructive' }) {
  return (
    <Button
      variant={variant}
      size="sm"
      className={cn('-mr-3 px-2 focus-visible:ring-inset', className)}
      {...props}
    />
  );
}

/**
 * The content of a card (plan K5, spacing convention): `px-4 pb-4` under a title, `p-4` in a card
 * without one (the card tells it), `gap-4` between fields and groups. Lists stand without it.
 */
export function SectionBody({
  divided = false,
  className,
  children,
  ...props
}: ComponentProps<'div'> & {
  /** After a list or another body in the same card: a line above and its own top space. */
  divided?: boolean;
  children: ReactNode;
}) {
  const titled = useContext(SectionTitled);
  return (
    <div
      {...props}
      className={cn(
        'grid gap-4 px-4 pb-4',
        (!titled || divided) && 'pt-4',
        divided && 'border-t border-border/70',
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * One grey line over a page's content (plan K4, design system Z5): the day a form is for, the state of
 * a page ("3 von 5 gesichert"), with `badges` after it ("Kopie von „Haferflocken“", "23× eingetragen").
 * `DayNote` renders through it.
 */
export function PageMeta({
  children,
  badges,
  live = false,
}: {
  children?: ReactNode;
  badges?: ReactNode;
  /** The line follows a running process (uploads): screen readers announce its changes. */
  live?: boolean;
}) {
  return (
    <p
      aria-live={live ? 'polite' : undefined}
      className="tabular mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
    >
      {children}
      {badges}
    </p>
  );
}

/**
 * A heading over a list outside a card ("Eigene Lebensmittel", "Zuletzt").
 * It starts on the page edge, where the text of an `ItemList onPage` row starts.
 */
export function ListHeading({
  children,
  inset = false,
  className,
}: {
  children: ReactNode;
  /**
   * Inside a card's content (which has its own padding): no top space of its own, and an `h3` under
   * the card's `h2` title (same look).
   */
  inset?: boolean;
  className?: string;
}) {
  const Heading = inset ? 'h3' : 'h2';
  return (
    <Heading
      className={cn(
        'flex items-center justify-between gap-2 pt-2 pb-2 text-sm font-semibold text-muted-foreground',
        inset && 'pt-0',
        className,
      )}
    >
      {children}
    </Heading>
  );
}

export function EmptyState({
  icon,
  title,
  compact = false,
  className,
  children,
}: {
  icon?: ReactNode;
  /** What is missing, without a period at the end. */
  title: string;
  /** Inside a card or under a heading: one grey line instead of the centred block. */
  compact?: boolean;
  className?: string;
  /** The next step (a button or a text link) where there is one. */
  children?: ReactNode;
}) {
  if (compact) {
    return (
      <div className={cn('grid gap-2 p-4 text-sm text-muted-foreground text-pretty', className)}>
        <p>{title}</p>
        {children}
      </div>
    );
  }
  return (
    // `data-empty-state`: the route run (`e2e/routes.spec.ts`) refuses this block with an icon inside a card.
    <div
      data-empty-state
      className={cn('flex flex-col items-center gap-2 px-6 py-10 text-center', className)}
    >
      {icon && <div className="text-muted-foreground [&_svg]:size-10">{icon}</div>}
      <p className="font-medium text-pretty">{title}</p>
      {/* The next step keeps its distance from the title (a button, a text link, a line). */}
      {children && <div className="pt-2 text-sm text-muted-foreground text-pretty">{children}</div>}
    </div>
  );
}
