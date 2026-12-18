import { useRouter } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { PageFooter } from '@/components/PageFooter';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageTitle';
import { goBackOr } from '@/lib/history';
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
  return (
    // `relative` without a z-index: no stacking context, or everything in the page (also the diary's
    // DragOverlay) would sit under the tab bar.
    <div className="relative flex min-h-dvh flex-col">
      {pattern && <div ref={patternRef} aria-hidden className="page-pattern" />}
      <header
        ref={headerRef}
        className="sticky top-0 z-30 border-b border-border/60 bg-background/85 pt-[var(--safe-top)] backdrop-blur-md supports-[backdrop-filter]:bg-background/70"
      >
        <div className={cn('mx-auto flex h-14 w-full items-center gap-1 px-2', width)}>
          {back ? (
            <Button variant="ghost" size="icon" onClick={goBack} aria-label="Zurück">
              <ChevronLeft className="size-6" aria-hidden />
            </Button>
          ) : (
            <span className="w-2" />
          )}
          <h1 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight text-balance">
            {title}
          </h1>
          {actions && (
            // Header icons are 24 px (the button default is 16 px); an explicit size- class still wins.
            <div className="flex items-center gap-1 [&_:is(button,a)_svg:not([class*='size-'])]:size-6">
              {actions}
            </div>
          )}
        </div>
        {headerExtra && <div className={cn('mx-auto w-full px-4 pb-3', width)}>{headerExtra}</div>}
      </header>
      <main
        id="main"
        className={cn(
          'mx-auto w-full flex-1 px-4 pt-4',
          width,
          footer
            ? 'pb-4'
            : withTabBar
              ? 'pb-[calc(var(--tabbar-h)+var(--safe-bottom)+1.5rem)]'
              : 'pb-[calc(var(--safe-bottom)+1.5rem)]',
          className,
        )}
      >
        {children}
      </main>
      {footer && <PageFooter>{footer}</PageFooter>}
    </div>
  );
}

/** Card section with optional title row. */
export function Section({
  title,
  titleClassName,
  action,
  children,
  className,
  ref,
}: {
  title?: ReactNode;
  /** For a title that has to give way to the action next to it. */
  titleClassName?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLElement>;
}) {
  return (
    <section
      ref={ref}
      className={cn(
        // overflow-hidden: full-bleed rows (swipe actions, hover backgrounds) follow the rounded corners.
        'mb-4 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)]',
        className,
      )}
    >
      {(title || action) && (
        <div className="flex min-h-12 items-center justify-between gap-2 px-4 pt-2">
          {title && <h2 className={cn('text-base font-semibold', titleClassName)}>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      {icon && <div className="text-muted-foreground [&_svg]:size-10">{icon}</div>}
      <p className="font-medium text-pretty">{title}</p>
      {children && <div className="text-sm text-muted-foreground text-pretty">{children}</div>}
    </div>
  );
}
