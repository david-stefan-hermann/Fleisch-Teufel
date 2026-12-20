import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The opened parts of a diary row (the ingredients of a group, the activities of a training package):
 * a list on a muted ground under the row. Each part is a `SubRow`; the row element inside takes
 * `subRowClass` (48 px, indented under the row's title, 14 px).
 */
export function SubRows({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <ul role="list" id={id} className="border-t border-border/70 bg-muted/40" aria-label={label}>
      {children}
    </ul>
  );
}

/** One part in `SubRows`. */
export function SubRow({ className, ...props }: ComponentProps<'li'>) {
  return <li className={cn('border-b border-border/50 last:border-b-0', className)} {...props} />;
}

/** The row element of a part (`rowClass` link or `RowButton`): 48 px high, indented, 14 px. */
export const subRowClass = 'min-h-12 pl-10 text-sm';
