import type { ReactNode } from 'react';
import { EmptyState } from '@/components/Page';
import { cn } from '@/lib/utils';

/**
 * What a period or a choice can leave without content (a chart, an overview, a suggestion that was just
 * answered), in a place that keeps its height: with a `note` the children stay in the layout unseen (no
 * focus, nothing for screen readers) and the note stands in the middle of their place, so the page below does
 * not move. The children stay mounted, what is open or switched off in them stays so. They must have
 * their full height without content too: give a chart values to lay out its legend with.
 */
export function EmptyPlace({
  note,
  className,
  children,
}: {
  /** What is missing, without a period at the end; null shows the children. */
  note: string | null;
  className?: string;
  children: ReactNode;
}) {
  const empty = note !== null;
  return (
    <div className={cn('grid', className)}>
      <div
        className={cn('col-start-1 row-start-1 min-w-0', empty && 'invisible')}
        inert={empty}
        aria-hidden={empty || undefined}
      >
        {children}
      </div>
      {empty && (
        <EmptyState
          compact
          title={note}
          className="col-start-1 row-start-1 place-content-center text-center"
        />
      )}
    </div>
  );
}
