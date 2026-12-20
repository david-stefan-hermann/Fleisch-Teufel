import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The title block of a record shown as the page's content (plan K17, the food page): the name as a
 * 20 px heading, under it one grey line with the brand, the source (a `Badge`) and the group.
 */
export function RecordTitle({
  name,
  brand,
  source,
  group,
  className,
}: {
  name: ReactNode;
  brand?: ReactNode;
  /** A `Badge` that names where the record comes from ("BLS 4.0", "Open Food Facts", "Eigenes"). */
  source?: ReactNode;
  group?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-4', className)}>
      <h2 className="text-title font-semibold text-balance break-words">{name}</h2>
      {(brand || source || group) && (
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {brand && <span>{brand}</span>}
          {source}
          {group && <span className="truncate">{group}</span>}
        </div>
      )}
    </div>
  );
}
