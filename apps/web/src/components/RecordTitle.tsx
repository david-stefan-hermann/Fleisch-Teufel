import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The title of a record page, on the page ground above the first card (every record page: the food page,
 * an entry, "Meal eintragen", "Training eintragen", the sport page, the diary group, package and meal
 * pages, the three editors, the AI review). The name is a 20 px heading that wraps to as many lines as it
 * needs (never a marquee); under it one grey line with `detail` (a brand, the day of a diary meal), the
 * source (a `Badge`) and the group. The page head names only the kind of page ("Eintragen", "Meal").
 * A name that is renamed by a tap is `NameTitle`; another target in its place (the name picker of
 * `/diary-meal`) is an `InlineTarget inTitle` passed as `name`. `onList`: above a list on the page ground
 * (`ItemList lines="all"`) instead of a card: edge to edge, its own line below is the line above the first row.
 */
export function RecordTitle({
  name,
  detail,
  source,
  group,
  onList = false,
  className,
}: {
  name: ReactNode;
  /** The start of the grey line: the brand of a food, the day of a diary meal. */
  detail?: ReactNode;
  /** A `Badge` that names where the record comes from ("BLS 4.0", "Open Food Facts", "Eigenes"). */
  source?: ReactNode;
  group?: ReactNode;
  onList?: boolean;
  className?: string;
}) {
  return (
    <div
      data-record-title=""
      // As the first thing of a page it starts at the head's line, like a list (`Page` drops its top space).
      data-flush-list={onList ? '' : undefined}
      className={cn(onList ? '-mx-4 border-b border-border/70 px-4 py-3' : 'mb-4', className)}
    >
      <h2 className="text-title font-semibold text-balance break-words">{name}</h2>
      {(detail || source || group) && (
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {detail && <span>{detail}</span>}
          {source}
          {group && <span className="truncate">{group}</span>}
        </div>
      )}
    </div>
  );
}
