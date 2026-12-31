import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { IconCollapse, IconExpand, IconSort } from '@/components/icons';
import { SwipeRow, type SwipeRowProps } from '@/components/SwipeRow';
import { choiceHoverClass } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { pickState, usePick } from './pick';

export interface TableColumn<R> {
  key: string;
  label: string;
  /** Unit after the column name, small and grey (“kcal”): it is not in every cell. */
  unit?: string;
  cell: (row: R) => ReactNode;
  /** What the column sorts by; without `sort` it cannot be sorted. null always stands at the end. */
  sort?: (row: R) => number | string | null;
  align?: 'left' | 'right';
  /** Width of the column (`'7rem'`); without it the rest is shared. */
  width?: string;
  /** Content of the sum row. */
  foot?: ReactNode;
  /** Hidden below this window width. */
  hideBelow?: 'xl' | '2xl';
}

const HIDE = { xl: 'max-xl:hidden', '2xl': 'max-2xl:hidden' } as const;
/** The last visible column keeps 16 px to the card's edge, also when columns to its right are hidden. */
function endOf<R>(columns: readonly TableColumn<R>[], i: number) {
  const rest = columns.slice(i + 1);
  if (!rest.length) return 'pr-4';
  if (rest.every((c) => c.hideBelow === '2xl')) return 'max-2xl:pr-4';
  return rest.every((c) => c.hideBelow) && 'max-xl:pr-4';
}

/**
 * The data table: rows 44 px, numbers right aligned in figures of equal width, the head stays while
 * scrolling, column heads sort. A click on a row opens it (`onOpen`), `selected` frames it: it is chosen.
 * With `selection` press and hold marks, then every click, plus Ctrl, Shift and Ctrl A (`usePick`); what one
 * does with the marked rows is in `SelectionMenu`. With `swipe` a row can be pulled aside as on the phone
 * (`SwipeRow`: copy, pin, delete). Keyboard: arrows walk the rows, Enter opens, Space marks.
 */
const NONE: ReadonlySet<string> = new Set();

export function DataTable<R>({
  label,
  columns,
  rows,
  rowKey,
  rowLabel,
  initialSort,
  first,
  onOpen,
  selected = null,
  selection,
  swipe,
  group,
  maxHeight,
  steady = false,
  chunk,
  empty = 'Keine Einträge',
  className,
}: {
  label: string;
  columns: readonly TableColumn<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  /** The name of a row for screen readers and the check mark. */
  rowLabel: (row: R) => string;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  /** What always stands on top, whatever the sorting (pinned); the sorting counts below and within it. */
  first?: (row: R) => boolean;
  onOpen?: (row: R) => void;
  selected?: string | null;
  selection?: { keys: ReadonlySet<string>; onChange: (keys: Set<string>) => void };
  /** What a row can do when pulled aside (`onCopy` with `pin`, `onDelete`). */
  swipe?: (row: R) => Omit<SwipeRowProps, 'children' | 'disabled' | 'className' | 'contentClassName'>;
  /** Subheadings: equal values stand together (only without sorting by a click). */
  group?: (row: R) => ReactNode;
  /** The body scrolls inside (`'28rem'`), the head stays. */
  maxHeight?: string;
  /** With `maxHeight`: the table is always that high, also with few rows (another period changes nothing). */
  steady?: boolean;
  /**
   * For very long tables (with `maxHeight`): so many rows are drawn at first, after sorting, and more as the end comes
   * near. Ctrl A still marks all of them.
   */
  chunk?: number;
  empty?: string;
  className?: string;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const body = useRef<HTMLTableSectionElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const picking = usePick({
    selected: selection?.keys ?? NONE,
    chosen: selected,
    onChange: (keys) => selection?.onChange(keys),
  });
  // A row that can be pulled is one cell across all columns; inside it the values lie below their heads.
  const [tracks, setTracks] = useState('');
  const slides = !!swipe;
  useLayoutEffect(() => {
    if (!slides) return;
    const el = table.current!;
    const read = () =>
      setTracks(
        [...el.querySelectorAll('thead th')]
          .map((th) => th.getBoundingClientRect().width)
          .filter((w) => w > 0)
          .map((w) => `${w}px`)
          .join(' '),
      );
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [slides, columns]);
  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    const top = first && ((a: R, b: R) => Number(first(b)) - Number(first(a)));
    if (!col?.sort) return top ? [...rows].sort(top) : rows;
    const dir = sort!.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const pinned = top?.(a, b);
      if (pinned) return pinned;
      const x = col.sort!(a);
      const y = col.sort!(b);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return dir * (typeof x === 'string' ? x.localeCompare(String(y), 'de') : x - Number(y));
    });
  }, [rows, columns, sort, first]);
  const [drawn, setDrawn] = useState(chunk ?? Infinity);
  const visible = chunk ? sorted.slice(0, drawn) : sorted;
  const more = (el: HTMLElement) => {
    if (drawn < sorted.length && el.scrollHeight - el.scrollTop - el.clientHeight < 2 * el.clientHeight)
      setDrawn(drawn + chunk!);
  };
  const click = (e: MouseEvent, row: R) => {
    const key = rowKey(row);
    if (selection && picking.click(e, key)) return;
    picking.from(key);
    if (onOpen) onOpen(row);
    else if (selection) picking.toggle(key);
  };
  const key = (e: KeyboardEvent<HTMLTableRowElement>, row: R, i: number) => {
    const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: sorted.length - 1 }[e.key];
    if (go !== undefined) body.current?.querySelectorAll<HTMLElement>('tr[data-row]')[go]?.focus();
    else if (e.key === 'Enter') onOpen?.(row);
    else if (e.key === ' ' && selection) picking.toggle(rowKey(row));
    else if (e.key === 'a' && (e.ctrlKey || e.metaKey) && selection) {
      // Rows not drawn yet are meant as well.
      if (chunk) selection.onChange(new Set(sorted.map(rowKey)));
      else picking.all(e.currentTarget);
    } else return;
    e.preventDefault();
  };
  const active = !!onOpen || !!selection;
  const cellClass = (c: TableColumn<R>, at: number) =>
    cn(
      'truncate px-2 first:pl-4',
      c.align === 'right' && 'text-right',
      c.hideBelow && HIDE[c.hideBelow],
      endOf(columns, at),
    );
  const cells = (row: R, widths: string) => (
    <div className="grid items-center" style={{ gridTemplateColumns: widths }}>
      {columns.map((c, at) => (
        <span key={c.key} className={cn('min-w-0', cellClass(c, at))}>
          {c.cell(row)}
        </span>
      ))}
    </div>
  );
  return (
    <div
      data-keep-scroll={maxHeight ? label : undefined}
      onScroll={chunk ? (e) => more(e.currentTarget) : undefined}
      className={cn('min-w-0 overflow-auto', className)}
      style={{ maxHeight, minHeight: steady ? maxHeight : undefined }}
    >
      <table
        ref={table}
        data-pick-list={selection ? '' : undefined}
        aria-label={label}
        className="tabular w-full border-separate border-spacing-0 text-sm select-none"
      >
        <colgroup>
          {columns.map((c) => (
            <col key={c.key} style={{ width: c.width }} className={c.hideBelow && HIDE[c.hideBelow]} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((c, at) => {
              const on = sort?.key === c.key;
              const Arrow = !on ? IconSort : sort.dir === 'asc' ? IconCollapse : IconExpand;
              const text = (
                <>
                  {c.label}
                  {c.unit && <span className="font-normal text-muted-foreground/90"> {c.unit}</span>}
                </>
              );
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn(
                    'sticky top-0 z-10 h-11 border-b border-border bg-card px-2 text-xs font-semibold whitespace-nowrap text-muted-foreground first:pl-4',
                    c.align === 'right' ? 'text-right' : 'text-left',
                    c.hideBelow && HIDE[c.hideBelow],
                    endOf(columns, at),
                  )}
                >
                  {c.sort ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setSort(
                          on
                            ? { key: c.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
                            : { key: c.key, dir: c.align === 'right' ? 'desc' : 'asc' },
                        )
                      }
                      className={cn(
                        'group -mx-1 h-10 gap-1 px-1 text-xs font-semibold after:hidden has-[>svg]:px-1',
                        c.align === 'right' && 'flex-row-reverse',
                        on && 'text-foreground',
                      )}
                    >
                      <span>{text}</span>
                      <Arrow
                        aria-hidden
                        className={cn(
                          'size-3',
                          !on && 'opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60',
                        )}
                      />
                    </Button>
                  ) : (
                    text
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody ref={body}>
          {visible.map((row, i) => {
            const k = rowKey(row);
            const checked = selection?.keys.has(k) ?? false;
            // While rows are marked only they count, not the open row.
            const lit = selection?.keys.size ? checked : selected === k;
            const g = group && !sort ? group(row) : undefined;
            const head = g !== undefined && (i === 0 || g !== group!(visible[i - 1]!));
            return [
              head && (
                <tr key={`g-${k}`}>
                  <th
                    scope="colgroup"
                    colSpan={columns.length}
                    className="h-11 border-b border-border/60 bg-muted/50 px-4 text-left text-xs font-semibold"
                  >
                    {g}
                  </th>
                </tr>
              ),
              <tr
                key={k}
                data-row=""
                data-pick={selection ? k : undefined}
                onPointerDown={selection ? (e) => picking.press(e, k) : undefined}
                tabIndex={active ? (i === 0 ? 0 : -1) : undefined}
                aria-label={rowLabel(row)}
                {...pickState({ chosen: lit && !checked, marked: checked })}
                aria-selected={selection ? lit : selected === k || undefined}
                onClick={active ? (e) => click(e, row) : undefined}
                onKeyDown={active ? (e) => e.target === e.currentTarget && key(e, row, i) : undefined}
                className={cn(
                  'group/row outline-none',
                  active && choiceHoverClass,
                  active &&
                    'cursor-pointer focus-visible:bg-accent focus-visible:[&>td]:shadow-[inset_0_2px_0_var(--focus-ring),inset_0_-2px_0_var(--focus-ring)]',
                )}
              >
                {swipe ? (
                  <td colSpan={columns.length} className="max-w-0 border-b border-border/60 p-0">
                    <SwipeRow
                      {...swipe(row)}
                      disabled={!!selection && selection.keys.size > 0}
                      contentClassName={cn(
                        'grid min-h-11 items-center group-hover/row:bg-[color-mix(in_oklab,var(--accent)_50%,var(--card))]',
                      )}
                    >
                      {cells(row, tracks)}
                    </SwipeRow>
                  </td>
                ) : (
                  columns.map((c, at) => (
                    <td
                      key={c.key}
                      className={cn('h-11 max-w-0 border-b border-border/60', cellClass(c, at))}
                    >
                      {c.cell(row)}
                    </td>
                  ))
                )}
              </tr>,
            ];
          })}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="p-4 text-muted-foreground">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
        {columns.some((c) => c.foot !== undefined) && (
          <tfoot>
            <tr>
              {columns.map((c, at) => (
                <td
                  key={c.key}
                  className={cn(
                    'sticky bottom-0 h-11 border-t border-border bg-card px-2 font-semibold whitespace-nowrap first:pl-4',
                    c.align === 'right' && 'text-right',
                    c.hideBelow && HIDE[c.hideBelow],
                    endOf(columns, at),
                  )}
                >
                  {c.foot}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
