import { addDays, type ISODate } from '@ft/shared';
import { useCallback, useId, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { IconAdd, IconClose, IconFilter, IconSelect } from '@/components/icons';
import type { HeadMenuGroup, HeadMenuItem } from '@/components/HeadMenu';
import { NumberField } from '@/components/NumberField';
import { Section } from '@/components/Page';
import { RowTitle } from '@/components/RowTitle';
import { SearchField } from '@/components/SearchField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fmt0, fmtDayDotYear, NO_VALUE } from '@/lib/format';
import { DataTable, type TableColumn } from './DataTable';
import {
  fittingColumns,
  LIST_LIMITS,
  numberColumn,
  withinLimits,
  type ListColumn,
  type ListLimits,
} from './listColumns';
import { SelectionMenu } from './SelectionMenu';
import { useListKeys, type ListKeyActions } from './useListKeys';

/** The width the name keeps at least. */
const NAME_REM = 16;
/** So many rows are drawn at first; more follow while scrolling. */
const CHUNK = 60;

/** The element and its width, live. */
function useWidth(initial: number) {
  const [width, setWidth] = useState(initial);
  const ref = useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      const watch = new ResizeObserver(() => setWidth(el.clientWidth || initial));
      watch.observe(el);
      return () => watch.disconnect();
    },
    [initial],
  );
  return [ref, width] as const;
}

/**
 * The card of a collection (meals, foods): the count and its ⋯ on top, below them search, a choice of the group, the
 * folded filters and the plus, then the table, which scrolls in itself and fills the window. Pinned rows always stand
 * first. Holding marks, pulling a row aside copies, pins or deletes. Which columns show follows from the card's width.
 * The limits of the filters are the card's own; search and every other filter belong to the page, which hands over the
 * rows they leave. What “all” means only the card knows: the rows that are left after all of it (`kept`), also those not
 * drawn yet. A chosen row it does not show counts as none.
 */
export function ListTile<R>({
  label,
  one = label,
  total,
  rows,
  rowKey,
  rowName,
  rowDetail,
  pinned,
  columns,
  usage,
  today,
  nutrient,
  search,
  group,
  chips,
  filters = 0,
  onReset,
  add,
  menu = [],
  selection,
  keys,
  actions,
  actionGroup,
  onOpen,
  selected,
  swipe,
  resetKey = '',
  maxAll,
  empty,
}: {
  /** “Meals”; stands behind the count. */
  label: string;
  one?: string;
  /** How many there are without search and filters. */
  total: number;
  rows: readonly R[];
  rowKey: (row: R) => string;
  rowName: (row: R) => string;
  /** Small and grey after the name: what tells two rows of the same name apart (a brand). */
  rowDetail?: (row: R) => string | null | undefined;
  pinned: (row: R) => boolean;
  /** Everything between the name and “Gegessen”. */
  columns: readonly ListColumn<R>[];
  /** “Gegessen” and “Zuletzt”: how often a row was logged and on which day last. */
  usage: (row: R) => { count: number; last: ISODate | null };
  today: ISODate;
  /** The value a limit of the filters compares with. */
  nutrient: (row: R, code: string) => number | null;
  search: { label: string; placeholder: string; value: string; onChange: (value: string) => void };
  /** A choice of the group, between search and filter. */
  group?: ReactNode;
  /** Filters of this list, above the limits. */
  chips?: ReactNode;
  /** How many of them are set. */
  filters?: number;
  onReset?: () => void;
  /** Something new in this collection: the plus. */
  add: { label: string; onAdd: () => void };
  /** Items of the card's ⋯ beside “Alle auswählen” (paste). */
  menu?: readonly (HeadMenuItem | false | null | undefined)[];
  selection: { keys: ReadonlySet<string>; onChange: (keys: Set<string>) => void };
  /** The keys Ctrl C, Ctrl V and Delete; Ctrl A comes with them. */
  keys?: ListKeyActions;
  /** What one does with the marked rows, without them with the selected one (`SelectionMenu`). */
  actions: readonly (HeadMenuItem | false | null | undefined)[];
  actionGroup?: HeadMenuGroup;
  onOpen: (row: R) => void;
  /** The row whose details show. */
  selected: string | null;
  swipe?: ComponentProps<typeof DataTable<R>>['swipe'];
  /** What the page's own filters are set to (`group`, `chips`): another choice starts the table at its top. */
  resetKey?: string;
  /** More rows are not marked at once (“Alle auswählen”, Ctrl A). */
  maxAll?: number;
  /** What the table says while the collection is empty. */
  empty: string;
}) {
  const [open, setOpen] = useState(false);
  const [limits, setLimits] = useState<ListLimits>({});
  const panel = useId();
  const [box, width] = useWidth(800);
  const active = filters + Object.values(limits).filter((v) => v != null).length;
  const kept = useMemo(
    () => rows.filter((r) => withinLimits(limits, (code) => nutrient(r, code))),
    [rows, limits, nutrient],
  );
  const here = useMemo(() => new Set(kept.map(rowKey)), [kept, rowKey]);
  const chosen = selected !== null && here.has(selected) ? selected : null;
  const hidden = [...selection.keys].filter((k) => !here.has(k)).length;
  const tooMany = kept.length > (maxAll ?? Infinity);
  /** Marks that search or a filter hide stay: the head counts them. */
  const markAll = () => selection.onChange(new Set([...selection.keys, ...here]));
  useListKeys(
    keys
      ? {
          ...keys,
          copy: (row) => keys.copy(row ?? chosen),
          all: () => {
            if (kept.length > 0 && !tooMany) markAll();
            return true;
          },
        }
      : null,
  );
  const shown = useMemo((): TableColumn<R>[] => {
    const all: ListColumn<R>[] = [
      ...columns,
      numberColumn('count', 'Gegessen', undefined, 6, (r) => usage(r).count, {
        format: (n) => (n ? `${fmt0(n)}×` : NO_VALUE),
      }),
      {
        key: 'last',
        label: 'Zuletzt',
        align: 'right',
        rem: 6.5,
        rank: 2,
        sort: (r) => usage(r).last,
        cell: (r) => {
          const d = usage(r).last;
          if (!d) return NO_VALUE;
          if (d === today) return 'heute';
          return d === addDays(today, -1) ? 'gestern' : fmtDayDotYear(d, today);
        },
      },
    ];
    return [
      {
        key: 'name',
        label: 'Name',
        sort: rowName,
        // `still`: hundreds of names do not run.
        cell: (r) => (
          <span title={rowName(r)} className="flex items-baseline gap-2">
            <RowTitle text={rowName(r)} pinned={pinned(r)} still className="font-medium" />
            {rowDetail?.(r) && (
              <span className="max-w-2/5 shrink-0 truncate text-xs text-muted-foreground">
                {rowDetail(r)}
              </span>
            )}
          </span>
        ),
      },
      ...fittingColumns(all, width / 16 - NAME_REM).map(({ rem, ...c }) => ({ ...c, width: `${rem}rem` })),
    ];
  }, [columns, usage, today, pinned, rowName, rowDetail, width]);
  const word = total === 1 ? one : label;
  return (
    <Section aria-label={label} className="mb-0 flex h-[var(--page-fill)] min-h-120 flex-col">
      <div
        data-tile-head=""
        className="flex min-h-13 shrink-0 items-center gap-3 border-b border-border/70 py-1 pr-1.5 pl-4"
      >
        <h2 className="tabular min-w-0 flex-1 text-base font-semibold" aria-live="polite">
          <RowTitle
            still
            text={
              kept.length === total
                ? `${fmt0(total)} ${word}`
                : `${fmt0(kept.length)} von ${fmt0(total)} ${word}`
            }
          />
        </h2>
        <SelectionMenu
          count={selection.keys.size}
          hidden={hidden}
          single={selection.keys.size === 0 && chosen !== null}
          onClear={() => selection.onChange(new Set())}
          items={actions}
          group={actionGroup}
          tile={{
            label: `Aktionen für ${label}`,
            items: [
              {
                kind: 'view',
                icon: IconSelect,
                label: 'Alle auswählen',
                disabled: kept.length === 0 || tooMany,
                note: tooMany ? `höchstens ${fmt0(maxAll!)}` : undefined,
                onSelect: markAll,
              },
              ...menu,
            ],
          }}
        />
      </div>
      <div ref={box} className="flex shrink-0 items-center gap-3 px-4 py-3">
        <SearchField {...search} className="max-w-80 min-w-0 flex-1" />
        {group}
        <Button
          variant="outline"
          aria-expanded={open}
          aria-controls={panel}
          aria-label={active ? `Filter, ${active} aktiv` : 'Filter'}
          className="w-28 justify-start aria-expanded:bg-accent"
          onClick={() => setOpen(!open)}
        >
          <IconFilter aria-hidden />
          Filter
          {active > 0 && <Badge className="ml-auto bg-primary text-primary-foreground">{active}</Badge>}
        </Button>
        <Button variant="outline" size="icon" aria-label={add.label} title={add.label} onClick={add.onAdd}>
          <IconAdd aria-hidden />
        </Button>
      </div>
      <div id={panel} hidden={!open} className="shrink-0">
        <div className="grid gap-3 px-4 pb-4">
          {chips}
          <div className="flex flex-wrap items-end gap-3">
            {LIST_LIMITS.map((l) => (
              <NumberField
                key={l.key}
                label={l.label}
                unit={l.unit}
                value={limits[l.key] ?? null}
                onValueChange={(v) => setLimits((now) => ({ ...now, [l.key]: v }))}
                className="w-28"
              />
            ))}
            <Button
              variant="ghost"
              size="field"
              className={active ? undefined : 'invisible'}
              onClick={() => {
                setLimits({});
                onReset?.();
              }}
            >
              <IconClose aria-hidden /> Zurücksetzen
            </Button>
          </div>
        </div>
      </div>
      <DataTable
        label={label}
        columns={shown}
        rows={kept}
        rowKey={rowKey}
        rowLabel={rowName}
        initialSort={{ key: 'count', dir: 'desc' }}
        first={pinned}
        onOpen={onOpen}
        selected={chosen}
        selection={selection}
        swipe={swipe}
        maxHeight="100%"
        chunk={CHUNK}
        resetKey={JSON.stringify([search.value, limits, resetKey])}
        maxAll={maxAll}
        className="min-h-0 flex-1 overscroll-contain border-t border-border/70"
        empty={total === 0 ? empty : 'Nichts gefunden'}
      />
    </Section>
  );
}
