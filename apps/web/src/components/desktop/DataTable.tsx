import { flushSync } from 'react-dom';
import {
  Fragment,
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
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
  /** Orders rows of the same value, always upwards; without it they stay in the order of `rows`. */
  even?: (row: R) => string;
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

type Swipe = Omit<SwipeRowProps, 'children' | 'disabled' | 'className' | 'contentClassName'>;

const cellClass = <R,>(columns: readonly TableColumn<R>[], c: TableColumn<R>, at: number) =>
  cn(
    'truncate px-2 first:pl-4',
    c.align === 'right' && 'text-right',
    c.hideBelow && HIDE[c.hideBelow],
    endOf(columns, at),
  );

/** What a row calls when something happens to it: always the table's latest, so a row need not be drawn for it. */
interface RowActions<R> {
  click: (e: MouseEvent, row: R) => void;
  key: (e: KeyboardEvent<HTMLTableRowElement>, row: R) => void;
  press: (e: PointerEvent, key: string) => void;
  swipe: ((row: R) => Swipe) | undefined;
}

interface RowProps<R> {
  row: R;
  id: string;
  label: string;
  columns: readonly TableColumn<R>[];
  actions: RefObject<RowActions<R>>;
  lit: boolean;
  checked: boolean;
  /** `aria-selected`. */
  chosen: boolean | undefined;
  selectable: boolean;
  active: boolean;
  tab: number | undefined;
  /** The column widths of a row that can be pulled; null: a plain row. */
  tracks: string | null;
  /** What a pulled row shows, as values: the functions are asked for when they run. */
  copyLabel: string | undefined;
  deleteLabel: string | undefined;
  copies: boolean;
  deletes: boolean;
  pinned: boolean | undefined;
  pinLabel: string | undefined;
}

/** One row. Drawn again only when something it shows changes: a long table stays quick to click and search. */
function RowView<R>({
  row,
  id,
  label,
  columns,
  actions,
  lit,
  checked,
  chosen,
  selectable,
  active,
  tab,
  tracks,
  copyLabel,
  deleteLabel,
  copies,
  deletes,
  pinned,
  pinLabel,
}: RowProps<R>) {
  const now = () => actions.current.swipe!(row);
  return (
    <tr
      data-row=""
      data-pick={selectable ? id : undefined}
      onPointerDown={selectable ? (e) => actions.current.press(e, id) : undefined}
      tabIndex={tab}
      aria-label={label}
      {...pickState({ chosen: lit && !checked, marked: checked })}
      aria-selected={chosen}
      onClick={active ? (e) => actions.current.click(e, row) : undefined}
      onKeyDown={active ? (e) => e.target === e.currentTarget && actions.current.key(e, row) : undefined}
      className={cn(
        'group/row outline-none',
        active && choiceHoverClass,
        active &&
          'cursor-pointer focus-visible:bg-accent focus-visible:[&>td]:shadow-[inset_0_2px_0_var(--focus-ring),inset_0_-2px_0_var(--focus-ring)]',
      )}
    >
      {tracks !== null ? (
        <td colSpan={columns.length} className="max-w-0 border-b border-border/60 p-0">
          <SwipeRow
            onCopy={copies ? () => now().onCopy?.() : undefined}
            copyLabel={copyLabel}
            onDelete={deletes ? () => now().onDelete?.() : undefined}
            deleteLabel={deleteLabel}
            pin={
              pinLabel === undefined
                ? undefined
                : { pinned: !!pinned, label: pinLabel, onToggle: () => now().pin?.onToggle() }
            }
            contentClassName="grid min-h-11 items-center group-hover/row:bg-[color-mix(in_oklab,var(--accent)_50%,var(--card))] [contain-intrinsic-size:auto_var(--row-h,2.75rem)] [content-visibility:auto] will-change-auto"
          >
            <div className="grid items-center" style={{ gridTemplateColumns: tracks }}>
              {columns.map((c, at) => (
                <span key={c.key} className={cn('min-w-0', cellClass(columns, c, at))}>
                  {c.cell(row)}
                </span>
              ))}
            </div>
          </SwipeRow>
        </td>
      ) : (
        columns.map((c, at) => (
          <td key={c.key} className={cn('h-11 max-w-0 border-b border-border/60', cellClass(columns, c, at))}>
            {c.cell(row)}
          </td>
        ))
      )}
    </tr>
  );
}
const Row = memo(RowView) as typeof RowView;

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
  resetKey = '',
  maxAll,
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
   * near. End goes on with the last ones, what lies between them is drawn once one scrolls there. Ctrl A and a range with
   * Shift still mean all of them.
   */
  chunk?: number;
  /** With `chunk`: what search and filter are set to; another one starts again at the top with few rows. */
  resetKey?: string;
  /** Ctrl A and Shift mark nothing when it would be more rows than this at once. */
  maxAll?: number;
  empty?: string;
  className?: string;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const body = useRef<HTMLTableSectionElement>(null);
  const table = useRef<HTMLTableElement>(null);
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
    const by = col?.sort;
    if (!by && !first) return rows;
    // Each row is asked once, not at every comparison.
    const keyed = rows.map((row) => ({ row, top: Number(first?.(row) ?? 0), x: by ? by(row) : null }));
    const dir = sort?.dir === 'asc' ? 1 : -1;
    const german = new Intl.Collator('de');
    const even = (a: R, b: R) => (col?.even ? german.compare(col.even(a), col.even(b)) : 0);
    keyed.sort((a, b) => {
      if (a.top !== b.top) return b.top - a.top;
      const { x } = a;
      const y = b.x;
      if (x === null || y === null) return x === y ? even(a.row, b.row) : x === null ? 1 : -1;
      const by = typeof x === 'string' ? german.compare(x, String(y)) : x - Number(y);
      return dir * by || even(a.row, b.row);
    });
    return keyed.map((k) => k.row);
  }, [rows, columns, sort, first]);
  const picking = usePick({
    selected: selection?.keys ?? NONE,
    chosen: selected,
    onChange: (keys) => selection?.onChange(keys),
    order: chunk ? () => sorted.map(rowKey) : undefined,
    most: maxAll,
  });
  const [drawn, setDrawn] = useState(chunk ?? Infinity);
  /** So many rows at the top are only room of their height (after End). */
  const [skipped, setSkipped] = useState({ rows: 0, height: 0 });
  const [reset, setReset] = useState(resetKey);
  if (reset !== resetKey) {
    setReset(resetKey);
    setDrawn(chunk ?? Infinity);
    setSkipped({ rows: 0, height: 0 });
  }
  const box = useRef<HTMLDivElement>(null);
  const atReset = useRef(resetKey);
  useLayoutEffect(() => {
    if (!chunk || atReset.current === resetKey) return;
    atReset.current = resetKey;
    box.current!.scrollTop = 0;
  }, [chunk, resetKey]);
  const start = chunk ? Math.min(skipped.rows, Math.max(0, sorted.length - chunk)) : 0;
  const visible = chunk ? sorted.slice(start, drawn) : sorted;
  const more = (el: HTMLElement) => {
    if (start > 0) {
      const { height } = skipped;
      const above =
        body.current!.querySelector('tr[data-row]')!.getBoundingClientRect().top -
        el.getBoundingClientRect().top;
      // Far above what is drawn (the scrollbar): on from there. Else a few more on top.
      if (above > el.clientHeight) {
        const at = Math.floor(el.scrollTop / height);
        setSkipped({ rows: Math.max(0, at - chunk!), height });
        setDrawn(at + Math.ceil(el.clientHeight / height) + chunk!);
        return;
      }
      if (above > -2 * el.clientHeight) setSkipped({ rows: Math.max(0, start - chunk!), height });
    }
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
  const key = (e: KeyboardEvent<HTMLTableRowElement>, row: R) => {
    const all = () => [...(body.current?.querySelectorAll<HTMLElement>('tr[data-row]') ?? [])];
    const i = all().indexOf(e.currentTarget);
    // The first or last row may not be drawn. Never all at once: thousands of them stop the page.
    if (chunk && e.key === 'End' && drawn < sorted.length) {
      const height = e.currentTarget.offsetHeight || 44;
      flushSync(() => {
        setSkipped({ rows: Math.max(0, sorted.length - chunk), height });
        setDrawn(sorted.length);
      });
    }
    if (chunk && e.key === 'Home' && start > 0)
      flushSync(() => {
        setSkipped({ rows: 0, height: 0 });
        setDrawn(chunk);
      });
    const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all().length - 1 }[e.key];
    if (go !== undefined) all()[go]?.focus();
    else if (e.key === 'Enter') onOpen?.(row);
    else if (e.key === ' ' && selection) picking.toggle(rowKey(row));
    else if (e.key === 'a' && (e.ctrlKey || e.metaKey) && selection) {
      // Rows not drawn yet are meant as well; marks that search or a filter hide stay.
      if (maxAll !== undefined && sorted.length > maxAll) {
        e.preventDefault();
        return;
      }
      if (chunk) selection.onChange(new Set([...selection.keys, ...sorted.map(rowKey)]));
      else picking.all(e.currentTarget);
    } else return;
    e.preventDefault();
  };
  const actions = useRef<RowActions<R>>({ click, key, press: picking.press, swipe });
  useLayoutEffect(() => {
    actions.current = { click, key, press: picking.press, swipe };
  });
  const active = !!onOpen || !!selection;
  return (
    <div
      ref={box}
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
        <tbody ref={body} data-swipe-off={selection && selection.keys.size > 0 ? '' : undefined}>
          {start > 0 && (
            <tr aria-hidden>
              <td colSpan={columns.length} className="p-0">
                <div style={{ height: start * skipped.height }} />
              </td>
            </tr>
          )}
          {visible.map((row, i) => {
            const k = rowKey(row);
            const checked = selection?.keys.has(k) ?? false;
            // While rows are marked only they count, not the open row.
            const lit = selection?.keys.size ? checked : selected === k;
            const g = group && !sort ? group(row) : undefined;
            const head = g !== undefined && (i === 0 || g !== group!(visible[i - 1]!));
            const sw = swipe?.(row);
            // Keyed as a whole: rows drawn above keep the others, and with them the focus.
            return (
              <Fragment key={k}>
                {head && (
                  <tr>
                    <th
                      scope="colgroup"
                      colSpan={columns.length}
                      className="h-11 border-b border-border/60 bg-muted/50 px-4 text-left text-xs font-semibold"
                    >
                      {g}
                    </th>
                  </tr>
                )}
                <Row
                  row={row}
                  id={k}
                  label={rowLabel(row)}
                  columns={columns}
                  actions={actions}
                  lit={lit}
                  checked={checked}
                  chosen={selection ? lit : selected === k || undefined}
                  selectable={!!selection}
                  active={active}
                  tab={active ? (i === 0 ? 0 : -1) : undefined}
                  tracks={sw ? tracks : null}
                  copyLabel={sw?.copyLabel}
                  deleteLabel={sw?.deleteLabel}
                  copies={!!sw?.onCopy}
                  deletes={!!sw?.onDelete}
                  pinned={sw?.pin?.pinned}
                  pinLabel={sw?.pin?.label}
                />
              </Fragment>
            );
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
