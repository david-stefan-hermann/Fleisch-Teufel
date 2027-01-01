import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';
import { spanClass, type Span } from './span';

/**
 * A card made of parts: the `Section`s in it stand below each other with a line between them, in one frame under one
 * head (`desktop.css`, `data-card-parts`). For what belongs together and is more than one `DashCard` can say. Its head stays
 * at the top while the card scrolls by.
 */
export function PartsCard({
  title,
  head,
  span,
  marked = false,
  className,
  children,
  ref,
  ...rest
}: {
  title: string;
  /** Instead of the title alone: the whole row of the head. */
  head?: ReactNode;
  /** Columns of the `DashGrid` it stands in. */
  span?: Span;
  /** The head is tinted: something in the card waits (unsaved changes). */
  marked?: boolean;
  className?: string;
  children: ReactNode;
  ref?: Ref<HTMLElement>;
  'data-phone-path'?: string;
}) {
  return (
    <section
      {...rest}
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      className={cn(
        'min-w-0 overflow-clip rounded-lg border border-border/70 bg-card shadow-card outline-none',
        span && spanClass(span),
        className,
      )}
    >
      <header
        data-section-head=""
        className={cn(
          'sticky top-[var(--topbar-h)] z-20 flex min-h-13 items-center gap-2 border-b border-border/70 py-2 pr-3 pl-4',
          marked ? 'bg-accent' : 'bg-card',
        )}
      >
        {head ?? <h2 className="text-base font-semibold">{title}</h2>}
      </header>
      {head ? children : <div data-card-parts="">{children}</div>}
    </section>
  );
}
