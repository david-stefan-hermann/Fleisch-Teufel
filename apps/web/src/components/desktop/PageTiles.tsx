import { useCallback, type ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { PageFrameContext, type PageParts } from '@/lib/pageFrame';
import { cn } from '@/lib/utils';
import type { PageCard } from './PageCard';

/**
 * A page of the app whose sections are cards of their own below each other, with heads like every other card
 * (`desktop.css`, `data-page-tiles`): for a page of several things that belong together but not into one card (an access, its
 * last calls, its setup). `PageCard` with the same props puts them into one.
 */
export function PageTiles({
  title,
  path,
  dirty,
  onDiscard,
  className,
  children,
  ref,
  box,
  over,
}: ComponentProps<typeof PageCard>) {
  const frame = useCallback(
    (page: PageParts) => (
      <div data-page-tiles="" className="grid grid-cols-1 gap-[var(--page-gap)]">
        {page.headerExtra}
        {page.children}
        {(page.actions || page.footer || dirty) && (
          <div data-card-end="" className="flex items-center gap-2">
            {page.actions}
            {page.footer}
            {dirty && (
              <Button variant="outline" onClick={onDiscard}>
                Verwerfen
              </Button>
            )}
            <span role="status" className="text-sm font-medium text-primary">
              {dirty && 'Nicht gespeichert'}
            </span>
          </div>
        )}
      </div>
    ),
    [dirty, onDiscard],
  );
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      data-phone-path={path}
      className={cn('relative min-w-0 outline-none', className)}
    >
      <div ref={box}>
        <PageFrameContext value={frame}>{children}</PageFrameContext>
      </div>
      <div ref={over} inert aria-hidden className="absolute inset-x-0 top-0 empty:hidden" />
    </section>
  );
}
