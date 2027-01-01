import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode, Ref } from 'react';
import { IconAdd, IconExpand, IconForward } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useDragging } from './drag';
import { pickState } from './pick';

/**
 * The frame of a table with a layout of its own (heads between the rows, rows that unfold, places to drop on), which
 * fills its card and scrolls in itself: name, figures and an unnamed last column for actions. Its rows are `PickRow`,
 * `WideRow` and `SumRow` in `tbody` and `tfoot`; plain data is `DataTable`.
 */
export function PickTable({
  ref,
  label,
  place,
  columns,
  children,
}: {
  ref?: Ref<HTMLTableElement>;
  label: string;
  /** Under this name the scroll place is kept (`keepScroll.ts`). */
  place: string;
  /** Name and width (`w-20`) of every column but the last; the first takes the rest. */
  columns: readonly { label: string; width?: string }[];
  children: ReactNode;
}) {
  return (
    <div data-keep-scroll={place} className="min-h-0 flex-1 overflow-auto overscroll-contain">
      <table
        ref={ref}
        aria-label={label}
        aria-multiselectable
        data-pick-list=""
        className="tabular w-full min-w-[28rem] table-fixed border-separate border-spacing-0 text-sm"
      >
        <colgroup>
          {columns.map((c) => (
            <col key={c.label} className={c.width} />
          ))}
          <col className="w-11" />
        </colgroup>
        <thead className="text-xs text-muted-foreground">
          <tr className="[&>th]:sticky [&>th]:top-0 [&>th]:z-10 [&>th]:h-11 [&>th]:border-b [&>th]:border-border [&>th]:bg-card [&>th]:font-semibold">
            {columns.map((c, i) => (
              <th
                key={c.label}
                scope="col"
                className={i === 0 ? 'pl-4 text-left' : cn('text-right', i === 1 ? 'pr-3' : 'px-1.5')}
              >
                {c.label}
              </th>
            ))}
            <th>
              <span className="sr-only">Aktionen</span>
            </th>
          </tr>
        </thead>
        {children}
      </table>
    </div>
  );
}

/** A row over all columns of a `PickTable`: something with a layout of its own. `inset`: with the space of a card. */
export function WideRow({
  row,
  columns,
  inset = false,
  children,
}: {
  /** `data-row`, when it stands for a record. */
  row?: string;
  columns: number;
  inset?: boolean;
  children: ReactNode;
}) {
  return (
    <tr data-row={row}>
      <td
        colSpan={columns}
        className={cn('max-w-0 overflow-hidden', inset ? 'px-4 pb-3' : 'border-b border-border/60 p-0')}
      >
        {children}
      </td>
    </tr>
  );
}

/**
 * The last body of a `PickTable`: a button that begins the next block, and while rows are dragged (`drag.ts`) the place
 * that takes them for a new one (`data-new-meal`). Both are equally high, nothing moves.
 */
export function AddRow({
  columns,
  label,
  drop,
  onAdd,
  children,
}: {
  columns: number;
  label: string;
  /** What the place says: “Neue Mahlzeit” and the name it will have. */
  drop: { label: string; name: string };
  onAdd: () => void;
  /** At the right: pasting as a new one. */
  children?: ReactNode;
}) {
  const dragging = useDragging();
  return (
    <tbody data-new-meal="">
      <tr>
        <td colSpan={columns} className="h-11 p-0">
          {dragging ? (
            <div className="mx-1 flex h-9 items-center gap-2 rounded-md px-3 font-medium outline-2 -outline-offset-2 outline-primary/60 outline-dashed in-data-drop:outline-none">
              <IconAdd className="size-4 shrink-0" aria-hidden />
              <span className="truncate">
                {drop.label} <span className="font-normal">{drop.name}</span>
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between pr-1.5 pl-1">
              <Button variant="ghost" size="field" className="w-fit" onClick={onAdd}>
                <IconAdd aria-hidden />
                {label}
              </Button>
              {children}
            </div>
          )}
        </td>
      </tr>
    </tbody>
  );
}

/** A row of sums at the foot of a `PickTable`; `strong` the first, the others are lower and grey. */
export function SumRow({
  label,
  values,
  strong = false,
}: {
  label: string;
  /** The figures as text, one per column after name and amount. */
  values: readonly string[];
  strong?: boolean;
}) {
  return (
    <tr
      className={cn(
        strong
          ? 'font-semibold [&>*]:h-11 [&>*]:border-t [&>*]:border-border'
          : 'text-muted-foreground [&>*]:h-7',
        'last:[&>*]:h-9 last:[&>*]:pb-2',
      )}
    >
      <th scope="row" colSpan={2} className={cn('pr-2 pl-4 text-left', !strong && 'font-normal')}>
        {label}
      </th>
      {values.map((v, i) => (
        <td key={i} className="px-1.5 text-right">
          {v}
        </td>
      ))}
      <td />
    </tr>
  );
}

/** Folds the ingredients below a `PickRow` out and in; with the keyboard the row itself does (right, left). */
export function FoldButton({ label, open, onFold }: { label: string; open: boolean; onFold: () => void }) {
  const Icon = open ? IconExpand : IconForward;
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      tabIndex={-1}
      aria-label={label}
      className="-ml-1.5 size-6 shrink-0 text-muted-foreground"
      onClick={onFold}
    >
      <Icon aria-hidden />
    </Button>
  );
}

/**
 * A row of a table with a layout of its own that is chosen, marked (`usePick`), dragged (`dragRows`) and walked through
 * with the keyboard; rows of plain data are `DataTable`. Its one cell holds a `SwipeRow` whose content is a grid with the
 * columns of the table. `parts`: the ids of the records it stands for (`data-row`), `part`: it belongs to the row above.
 */
export function PickRow({
  pick,
  parts,
  part = false,
  label,
  chosen,
  marked,
  expanded,
  tabbable,
  columns,
  onPointerDown,
  onClick,
  onKeyDown,
  children,
}: {
  /** Its key among the rows of the list (`data-pick`). */
  pick: string;
  parts: readonly string[];
  part?: boolean;
  label: string;
  chosen: boolean;
  marked: boolean;
  /** Only for a row that unfolds. */
  expanded?: boolean;
  /** The row the Tab key reaches: the first. */
  tabbable: boolean;
  /** How many columns the table has. */
  columns: number;
  onPointerDown: (e: PointerEvent<HTMLTableRowElement>) => void;
  onClick: (e: MouseEvent<HTMLTableRowElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTableRowElement>) => void;
  children: ReactNode;
}) {
  return (
    <tr
      data-row={parts.join(' ')}
      data-pick={pick}
      data-part={part ? '' : undefined}
      {...pickState({ chosen, marked })}
      tabIndex={tabbable ? 0 : -1}
      aria-label={label}
      aria-selected={marked || chosen}
      aria-expanded={expanded}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onKeyDown={(e) => {
        // Fields and buttons in the row have their own keys.
        if (e.target === e.currentTarget) onKeyDown(e);
      }}
      className="group/row scroll-mt-11 cursor-pointer outline-none"
    >
      <td colSpan={columns} className="border-b border-border/60 p-0">
        {children}
      </td>
    </tr>
  );
}

/** For `SwipeRow contentClassName` inside a `PickRow`: hover and focus of the row. */
export const pickRowContent = cn(
  'min-h-11 items-center group-hover/row:bg-[color-mix(in_oklab,var(--accent)_50%,var(--card))]',
  'group-focus-visible/row:bg-accent group-focus-visible/row:shadow-[inset_0_2px_0_var(--focus-ring),inset_0_-2px_0_var(--focus-ring)]',
);
