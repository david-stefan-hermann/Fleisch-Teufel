import { useCallback, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { RowTitle } from '@/components/RowTitle';
import { Button } from '@/components/ui/button';
import { PageFrameContext, SaidTitleContext, type PageParts } from '@/lib/pageFrame';
import { PartsCard } from './PartsCard';
import type { Span } from './span';

/**
 * A page of the app fixed in a card: the `Page` in `children` gives its head and footer to the card's head, its cards are
 * the parts of this one (`PartsCard`). With unsaved changes (`dirty`) the head says so and offers "Verwerfen" beside the
 * page's own "Speichern". It shows one page; one further in opens in a window (`PhoneCard`).
 */
export function PageCard({
  title,
  path,
  dirty,
  onDiscard,
  bare = false,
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
  dirty: boolean;
  onDiscard: () => void;
  /** The page is one section whose title only says the card's in other words: it is left out. */
  bare?: boolean;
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
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const frame = useCallback(
    (page: PageParts) => (
      <>
        {end &&
          createPortal(
            <>
              {page.actions}
              {page.footer}
            </>,
            end,
          )}
        {page.headerExtra && <div className="border-b border-border/70 px-4 py-3">{page.headerExtra}</div>}
        <div data-card-parts="" className={layout}>
          <SaidTitleContext value={bare || title}>{page.children}</SaidTitleContext>
        </div>
      </>
    ),
    [end, layout, bare, title],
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
          <h2 className="min-w-0 flex-1 text-base font-semibold">
            <RowTitle text={title} />
          </h2>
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
