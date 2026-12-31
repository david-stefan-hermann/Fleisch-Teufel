import { use, useRef, type ReactNode } from 'react';
import { IconSearch } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/utils';
import { Kbd, MOD } from './Kbd';
import { PageToolsContext } from './pageTools';
import { usePeriod } from './period';
import { PeriodControls } from './PeriodControls';
import { useSteadyScroll } from './steadyScroll';

/** Search and "Eintragen", the same at the right end of every page's head; nothing outside the desktop frame. */
export function DesktopPageTools() {
  const tools = use(PageToolsContext);
  if (!tools) return null;
  return (
    <>
      <Button
        variant="outline"
        aria-label="Suchen oder springen"
        className="text-muted-foreground"
        onClick={tools.openSearch}
      >
        <IconSearch aria-hidden />
        <span className="max-[1500px]:hidden">Suchen oder springen</span>
        <span className="flex gap-0.5 max-[1280px]:hidden">
          <Kbd>{MOD}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </Button>
      {tools.log}
    </>
  );
}

/**
 * The frame of every desktop page (model: `Page`): a head with title, period, search and "Eintragen", below it the content
 * over the whole width, with the same gap around and between the cards (`--page-gap`). No click changes the width or place
 * of the content: `panel` takes either a window (`DetailPanel` with `onClose`, `DayPanel`) or the fixed area on the right
 * (`panelStays`).
 */
export function DesktopPage({
  title,
  period = false,
  controls,
  actions,
  panel,
  panelStays = false,
  toolbar,
  children,
  className,
}: {
  title: string;
  /** The page evaluates a period: `PeriodControls` beside the title; `single` without "Vergleichen". */
  period?: boolean | 'single';
  /** Another choice beside the title (`DayNav`, paging by week) instead of `period`. */
  controls?: ReactNode;
  /** The page's actions on the right, before the search; from two on a `HeadMenu`. */
  actions?: ReactNode;
  /** A window (takes no room) or the fixed area on the right. */
  panel?: ReactNode;
  /** The area on the right is there from the first paint, beside the content at every width, never over it. */
  panelStays?: boolean;
  /** One row of filters under the head, for everything below. */
  toolbar?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  usePageTitle(title);
  const main = useRef<HTMLElement>(null);
  const { from, to, compare, grain } = usePeriod();
  useSteadyScroll(main, `${from} ${to} ${compare} ${grain}`);
  return (
    <div className="relative flex min-h-[max(100dvh,var(--page-reserve,0px))] min-w-0 flex-col">
      <div aria-hidden className="page-pattern" />
      <header
        data-topbar=""
        className="sticky top-0 z-30 flex h-[var(--topbar-h)] items-center gap-3 border-b border-border/60 bg-background px-[var(--page-gap)]"
      >
        <h1 className="shrink-0 text-lg font-semibold tracking-tight">{title}</h1>
        <div className="flex min-w-0 flex-1 items-center">
          {period ? <PeriodControls compare={period !== 'single'} /> : controls}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {actions}
          <DesktopPageTools />
        </div>
      </header>
      <div className="flex w-full flex-1 items-start gap-[var(--page-gap)] p-[var(--page-gap)]">
        <main id="main" ref={main} className={cn('min-w-0 flex-1', className)}>
          {toolbar && <div className="mb-[var(--page-gap)] flex flex-wrap items-center gap-2">{toolbar}</div>}
          {children}
        </main>
        {panel && (
          <div
            data-side-panel=""
            // A fixed area is full of buttons down to its end: the assistant puts itself aside there.
            data-ai-avoid={panelStays ? '' : undefined}
            className={cn(
              'pointer-events-none sticky top-[calc(var(--topbar-h)+var(--page-gap))] flex h-[var(--page-fill)] shrink-0 items-start empty:hidden [&>*]:pointer-events-auto',
              !panelStays && 'max-xl:fixed max-xl:right-[var(--page-gap)] max-xl:z-20',
            )}
          >
            {panel}
          </div>
        )}
      </div>
    </div>
  );
}
