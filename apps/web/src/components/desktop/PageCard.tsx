import { useCallback, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { IconBack } from '@/components/icons';
import { RowTitle } from '@/components/RowTitle';
import { Button } from '@/components/ui/button';
import { PageFrameContext, type PageParts } from '@/lib/pageFrame';
import { cn } from '@/lib/utils';
import { PartsCard } from './PartsCard';
import type { Span } from './span';

/**
 * A page of the app fixed in a card: the `Page` in `children` gives its head and footer to the card's head, its cards are
 * the parts of this one (`PartsCard`). With unsaved changes (`dirty`) the head says so and offers "Verwerfen" beside the
 * page's own "Speichern". A page further in (`home` false) shows its name and the way back in the same head.
 */
export function PageCard({
  title,
  path,
  home,
  dirty,
  onDiscard,
  span,
  layout,
  className,
  children,
  ref,
  box,
  over,
}: {
  title: string;
  /** The address of the page, for the rules of single pages. */
  path: string;
  /** The page the card is for shows, not one further in. */
  home: boolean;
  dirty: boolean;
  onDiscard: () => void;
  span?: Span;
  /** How the parts stand in a wide card (`@min-[…]:` classes for a grid); without it below each other. */
  layout?: string;
  className?: string;
  children: ReactNode;
  ref?: Ref<HTMLElement>;
  /** The box of the page and the place for its picture while it is built anew (`holdStill`). */
  box?: Ref<HTMLDivElement>;
  over?: Ref<HTMLDivElement>;
}) {
  const [name, setName] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const frame = useCallback(
    (page: PageParts) => (
      <>
        {name &&
          !home &&
          createPortal(
            <>
              {page.onBack && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Zurück"
                  onClick={page.onBack}
                  className="-ml-2"
                >
                  <IconBack className="size-5" aria-hidden />
                </Button>
              )}
              <h2 className="min-w-0 text-base font-semibold">
                <RowTitle text={page.title} />
              </h2>
            </>,
            name,
          )}
        {end &&
          createPortal(
            <>
              {page.actions}
              {page.footer}
            </>,
            end,
          )}
        {page.headerExtra && <div className="border-b border-border/70 px-4 py-3">{page.headerExtra}</div>}
        <div data-card-parts="" className={home ? layout : 'max-w-xl'}>
          {page.children}
        </div>
      </>
    ),
    [name, end, home, layout],
  );
  return (
    <PartsCard
      ref={ref}
      title={title}
      span={span}
      marked={dirty}
      className={className}
      data-phone-path={path}
      head={
        <>
          {home && (
            <h2 className="min-w-0 flex-1 text-base font-semibold">
              <RowTitle text={title} />
            </h2>
          )}
          <div ref={setName} className={cn('flex min-w-0 flex-1 items-center gap-1', home && 'hidden')} />
          <span role="status" className="text-sm font-medium text-primary">
            {dirty && 'Nicht gespeichert'}
          </span>
          {dirty && (
            <Button variant="outline" onClick={onDiscard}>
              Verwerfen
            </Button>
          )}
          <div ref={setEnd} data-card-end="" className="flex items-center gap-2 empty:hidden" />
        </>
      }
    >
      <div className="@container relative">
        <div ref={box}>
          <PageFrameContext value={frame}>{children}</PageFrameContext>
        </div>
        <div ref={over} inert aria-hidden className="absolute inset-x-0 top-0 bg-card empty:hidden" />
      </div>
    </PartsCard>
  );
}
