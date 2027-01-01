import { HeadMenu, type HeadMenuGroup, type HeadMenuItem } from '@/components/HeadMenu';
import { SelectionClose } from '@/components/SelectionClose';
import { cn } from '@/lib/utils';
import { useEscape } from './escape';

type Items = readonly (HeadMenuItem | false | null | undefined)[];

/**
 * The menu in the head of a tile with the selection in it. With marked entries the count stands instead of
 * the title and the X left of the menu, whose place is always free; the menu gains what one does with the
 * selection. With only one chosen (`single`) there are the same items without count and X. Nothing moves. Esc
 * clears the selection (the block registers that itself). Belongs in the `action` of a `Section` or in a head
 * with `data-tile-head` whose first child is the title.
 */
export function SelectionMenu({
  count,
  hidden = 0,
  single = false,
  items,
  group,
  onClear,
  tile,
  label = 'Aktionen für die Auswahl',
  className,
}: {
  /** How many are marked. */
  count: number;
  /** So many of them the list does not show right now (search, filters): said beside the count. */
  hidden?: number;
  /** Nothing is marked, but one entry is chosen: the menu acts on it. */
  single?: boolean;
  /** What one does with the selection; there only while something is chosen or marked. */
  items: Items;
  /** A named group in addition (“Planen für”, seven days). */
  group?: HeadMenuGroup | null;
  onClear: () => void;
  /** The tile's menu that is always there. */
  /** `working`: something long it started is running (the ⋯ is the spinner). */
  tile?: { label: string; items: Items; group?: HeadMenuGroup | null; working?: boolean };
  label?: string;
  className?: string;
}) {
  const on = count > 0;
  useEscape(on, onClear);
  const acts = on || single;
  const has = !!group || items.some(Boolean);
  return (
    <div
      data-selection-menu=""
      data-on={on || undefined}
      className={cn('flex shrink-0 items-center', className)}
    >
      {on && (
        <span
          data-selection-title=""
          className="tabular flex items-center text-base font-semibold whitespace-nowrap"
          aria-live="polite"
        >
          {count} ausgewählt
          {hidden > 0 && (
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              davon {hidden} ausgeblendet
            </span>
          )}
        </span>
      )}
      <span inert={!on} className={cn(!on && 'invisible')}>
        <SelectionClose onClose={onClear} />
      </span>
      {(tile || has) && (
        <span inert={!tile && !acts} className={cn(!tile && !acts && 'invisible')}>
          <HeadMenu
            label={tile?.label ?? label}
            working={tile?.working}
            items={[...(acts ? items : []), ...(tile?.items ?? (acts ? [] : items))]}
            group={(acts && group) || tile?.group || null}
          />
        </span>
      )}
    </div>
  );
}
