import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { IconAdd, IconCheck, IconPaste } from '@/components/icons';
import { NumberField } from '@/components/NumberField';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { IconType } from '@/components/icons';
import { cn } from '@/lib/utils';
import { pickState } from './pick';
import { PlanBar } from './PlanBar';

const line = 'border-b border-l border-border/70';
const todayClass = 'bg-accent/30';
const ITEM = '[data-grid-item]';

/** The card or plus button the arrow leads to: above or below in the day, else the nearest one in the next day. */
function neighbour(grid: HTMLElement, from: HTMLElement, key: string): HTMLElement | undefined {
  const items = (day: string) => [...grid.querySelectorAll<HTMLElement>(`[data-column="${day}"] ${ITEM}`)];
  const day = from.closest<HTMLElement>('[data-column]')?.dataset.column;
  if (day === undefined) return undefined;
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const own = items(day);
    return own[own.indexOf(from) + (key === 'ArrowDown' ? 1 : -1)];
  }
  const days = [
    ...new Set([...grid.querySelectorAll<HTMLElement>('[data-column]')].map((c) => c.dataset.column!)),
  ];
  const step = key === 'ArrowRight' ? 1 : -1;
  const y = from.getBoundingClientRect().top;
  for (let at = days.indexOf(day) + step; days[at] !== undefined; at += step) {
    const near = items(days[at]!)
      .map((el) => ({ el, far: Math.abs(el.getBoundingClientRect().top - y) }))
      .sort((a, b) => a.far - b.far)[0];
    if (near) return near.el;
  }
  return undefined;
}

/**
 * Seven days beside each other, a row per meal: `WeekGridHead` for each day, `WeekGridRow` with seven `WeekGridCell`, and
 * `WeekGridFoot` for each day. In a cell stand cards (`WeekGridCard`) and the free place (`WeekGridAdd`). The heads stay
 * below the page's head while the page scrolls (its `Section` needs `overflow-clip`). The arrows walk from card to card.
 */
export function WeekGrid({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="grid"
      aria-label={label}
      data-pick-list=""
      data-week-grid=""
      className="grid grid-cols-[6rem_repeat(7,minmax(0,1fr))] xl:grid-cols-[7rem_repeat(7,minmax(0,1fr))]"
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const at = e.target as HTMLElement;
        if (!/^Arrow/.test(e.key) || !at.matches(ITEM)) return;
        e.preventDefault();
        neighbour(e.currentTarget, at, e.key)?.focus();
      }}
    >
      {children}
    </div>
  );
}

/** A row across the grid that is none of a meal: the heads, the feet; `wide` one field over the whole width. */
export function WeekGridBand({
  name,
  head = false,
  wide = false,
  children,
}: {
  /** Above the names of the meals; missing it stays empty. */
  name?: ReactNode;
  head?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  if (wide)
    return (
      <div role="row" className="contents">
        <div role="gridcell" className="col-span-full border-b border-border/70 p-1">
          {children}
        </div>
      </div>
    );
  return (
    <div role="row" className="contents">
      <div
        role={name ? 'rowheader' : 'gridcell'}
        className={cn(
          'pr-2 pl-3 text-xs font-semibold text-muted-foreground',
          head
            ? 'sticky top-(--topbar-h) z-20 border-b border-border/70 bg-card'
            : 'grid content-start gap-y-1 pt-3',
        )}
      >
        {name}
      </div>
      {children}
    </div>
  );
}

/** The head of a day; `menu` is its `HeadMenu`. */
export function WeekGridHead({
  day,
  title,
  subtitle,
  today = false,
  menu,
}: {
  /** The date, for keys that mean the day under the pointer (`data-day`). */
  day: string;
  title: string;
  subtitle: string;
  today?: boolean;
  menu: ReactNode;
}) {
  return (
    <div role="columnheader" data-day={day} className={cn('sticky top-(--topbar-h) z-20 bg-card', line)}>
      <div className={cn('flex h-13 items-center gap-1 pr-0.5 pl-2', today && todayClass)}>
        <span className="min-w-0 flex-1 leading-tight">
          <span className={cn('block text-sm font-semibold', today && 'text-primary')}>{title}</span>
          <span className="tabular block text-xs text-muted-foreground">{subtitle}</span>
        </span>
        {menu}
      </div>
    </div>
  );
}

/** A meal: its name and its seven cells. */
export function WeekGridRow({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div role="row" className="contents">
      <div
        role="rowheader"
        className="border-b border-border/70 pt-3 pr-2 pb-2 pl-3 text-xs font-semibold text-muted-foreground"
      >
        <span className="line-clamp-2 break-words hyphens-auto">{name}</span>
      </div>
      {children}
    </div>
  );
}

/** A meal of a day: the target of everything dropped or pasted (`data-cell`). */
export function WeekGridCell({
  label,
  cell,
  day,
  today = false,
  low = false,
  children,
}: {
  /** “Mittagessen, Montag, 14. Dezember”. */
  label: string;
  cell: string;
  day: string;
  today?: boolean;
  /** A meal not every day has: as low as its content. */
  low?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="gridcell"
      aria-label={label}
      data-cell={cell}
      data-column={day}
      className={cn(
        'group/cell flex min-w-0 flex-col gap-1 p-1',
        line,
        low ? 'min-h-11' : 'min-h-[max(5.5rem,calc((100dvh-29.75rem)/4))]',
        today && todayClass,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The free place of a cell: plans something there; beside it, with something copied, pastes. In a cell with cards it shows
 * under the pointer and with the focus. `placing`: something is chosen and a click puts it here.
 */
export function WeekGridAdd({
  where,
  quiet,
  placing = false,
  onAdd,
  paste,
}: {
  where: string;
  /** The cell has cards already. */
  quiet: boolean;
  placing?: boolean;
  onAdd: () => void;
  paste?: { label: string; onPaste: () => void } | null;
}) {
  const free = 'h-auto min-h-9! min-w-0 flex-1 rounded-md px-0 text-muted-foreground';
  /** The second click of a double click means nothing more. */
  const once = (run: () => void) => (e: MouseEvent) => {
    if (e.detail < 2) run();
  };
  return (
    <div
      data-grid-free=""
      // A held key plans or pastes once: what it repeats would be a click without `detail`.
      onKeyDown={(e) => {
        if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
      }}
      className={cn(
        'flex min-h-9 flex-1 gap-1 transition-opacity',
        !placing &&
          quiet &&
          'opacity-0 group-hover/cell:opacity-100 focus-within:opacity-100 in-data-dragging:opacity-0',
      )}
    >
      <Button
        variant="ghost"
        data-grid-item=""
        aria-label={`${placing ? 'Hier planen' : 'Meal planen'}: ${where}`}
        onClick={once(onAdd)}
        className={cn(
          free,
          placing && 'border border-dashed border-primary/60 bg-primary/5 hover:bg-primary/12',
        )}
      >
        <IconAdd className="size-4" aria-hidden />
      </Button>
      {paste && !placing && (
        <Button
          variant="ghost"
          aria-label={`Einfügen: ${where}`}
          title={paste.label}
          onClick={once(paste.onPaste)}
          className={cn(free, 'opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100')}
        >
          <IconPaste className="size-4" aria-hidden />
        </Button>
      )}
    </div>
  );
}

/** An item of the menu of a card; `stays`: the menu stays open for the next step. */
export interface CardAction {
  label: string;
  icon: IconType;
  /** “Alt →”. */
  keys?: string;
  disabled?: boolean;
  destructive?: boolean;
  stays?: boolean;
  /** It opens a field in the card, which takes the focus. */
  toField?: boolean;
  onSelect: () => void;
}

const CARD = {
  planned: 'border-border bg-card shadow-card hover:border-input',
  eaten: 'border-good/25 bg-good/10 hover:border-good/60 dark:bg-good/15',
  note: 'border-dashed border-border bg-transparent hover:border-input',
  missed: 'border-transparent bg-transparent text-muted-foreground hover:border-border',
} as const;

/**
 * A dish in a cell. A click opens its menu, dragging moves it (`dragRows`, `onPress`), holding marks it (`usePick`). `kind`:
 * still planned, eaten, a note, or planned for a past day and not eaten. `field` stands in its place while something of it is
 * changed.
 */
export function WeekGridCard({
  id,
  kind,
  name,
  label,
  figures,
  amount,
  head,
  actions,
  chosen,
  marked,
  field,
  data,
  onPress,
  onClick,
  onKeyDown,
}: {
  /** The key of `usePick`. */
  id: string;
  kind: keyof typeof CARD;
  name: string;
  /** What a screen reader says. */
  label: string;
  /** “576 kcal”, “33 g P”: the first one always shows, the others only in wide days. */
  figures?: readonly string[];
  /** “250 g”, “1,5 Portionen”. */
  amount?: string | null;
  /** Above the menu: where it stands, and what it holds. */
  head: { overline: string; subtitle?: string };
  actions: readonly (CardAction | false | null | undefined)[];
  chosen: boolean;
  marked: boolean;
  field?: ReactNode;
  data?: Record<`data-${string}`, string>;
  onPress: (e: PointerEvent<HTMLButtonElement>) => void;
  /** True: the click was used, no menu opens. */
  onClick: (e: MouseEvent<HTMLButtonElement>) => boolean;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const toField = useRef(false);
  const box = cn(
    'relative block w-full rounded-md border px-1.5 py-1 text-left text-xs transition-colors select-none',
    CARD[kind],
  );
  const body = (
    <>
      <span
        className={cn('line-clamp-2 leading-4 break-words hyphens-auto', kind === 'planned' && 'font-medium')}
      >
        {kind === 'missed' ? `geplant: ${name}` : name}
      </span>
      {figures && (
        <span className="tabular mt-0.5 flex flex-wrap items-center gap-x-1.5 text-micro text-muted-foreground">
          {kind === 'eaten' && (
            <IconCheck className="-mr-0.5 size-3 shrink-0 text-good-text max-xl:hidden" aria-hidden />
          )}
          {figures.map((f, n) => (
            <span key={n} className={cn('whitespace-nowrap', n > 0 && 'max-xl:hidden')}>
              {f}
            </span>
          ))}
        </span>
      )}
      {amount && <span className="tabular block text-micro font-semibold">{amount}</span>}
    </>
  );
  if (field)
    return (
      <div {...data} data-grid-field="" className={box}>
        {kind !== 'note' && body}
        {field}
      </div>
    );
  const shown = actions.filter((a) => !!a);
  const item = (a: CardAction) => (
    <DropdownMenuItem
      key={a.label}
      variant={a.destructive ? 'destructive' : 'default'}
      disabled={a.disabled}
      onSelect={(e) => {
        if (a.stays) e.preventDefault();
        if (a.toField) toField.current = true;
        a.onSelect();
      }}
    >
      <a.icon aria-hidden />
      {a.label}
      {a.keys && <DropdownMenuShortcut>{a.keys}</DropdownMenuShortcut>}
    </DropdownMenuItem>
  );
  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        aria-pressed={marked || chosen}
        data-pick={id}
        data-pick-card=""
        data-grid-item=""
        {...pickState({ chosen, marked })}
        {...data}
        className={cn(
          box,
          'cursor-grab focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none',
        )}
        onPointerDown={onPress}
        onClick={(e) => {
          if (!onClick(e)) setOpen(true);
        }}
        onKeyDown={(e) => {
          // A held key does not open the menu again and again.
          if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
          else onKeyDown(e);
        }}
      >
        {body}
      </button>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <span aria-hidden tabIndex={-1} className="pointer-events-none absolute inset-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (!toField.current) button.current?.focus({ focusVisible: false } as FocusOptions);
            toField.current = false;
          }}
        >
          <DropdownMenuLabel overline={head.overline} subtitle={head.subtitle}>
            {name}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {shown.filter((a) => !a.destructive).map(item)}
          {shown.some((a) => a.destructive) && <DropdownMenuSeparator />}
          {shown.filter((a) => a.destructive).map(item)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/**
 * The amount of a card, changed in place (`field` of `WeekGridCard`): Enter, a click beside and a page that goes away take
 * it over, Esc and nought do not.
 */
export function WeekGridAmount({
  label,
  value,
  unit,
  onSave,
  onClose,
}: {
  label: string;
  value: number;
  unit: string;
  onSave: (value: number) => void;
  /** Always at the end; `byKey`: with Enter or Esc, the focus goes back to the card. */
  onClose: (byKey: boolean) => void;
}) {
  const typed = useRef<number | null>(null);
  const over = useRef(false);
  const byKey = useRef(false);
  const end = () => {
    if (over.current) return;
    over.current = true;
    const next = typed.current;
    if (next !== null && next > 0 && next !== value) onSave(next);
  };
  const latest = useRef(end);
  useEffect(() => {
    latest.current = end;
  });
  useEffect(() => {
    over.current = false;
    return () => {
      if (typed.current !== null) latest.current();
    };
  }, []);
  return (
    <NumberField
      size="compact"
      unit={unit}
      aria-label={label}
      autoFocus
      value={value}
      onValueChange={(v) => {
        typed.current = v;
      }}
      className="mt-1"
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') typed.current = null;
        byKey.current = true;
        e.currentTarget.blur();
      }}
      onBlur={() => {
        end();
        onClose(byKey.current);
      }}
    />
  );
}

/** One figure against its goal at the foot of a day. */
export interface FootFigure {
  label: string;
  unit: string;
  eaten: number;
  planned: number;
  /** What the drag that runs would add or take away. */
  preview?: number;
  goal: number;
  color: 'kcal' | 'protein';
}

/** The sums of a day: calories and protein, eaten and planned, against the goal; below them what is left. */
export function WeekGridFoot({
  day,
  today = false,
  figures,
  format,
  note,
}: {
  day: string;
  today?: boolean;
  figures: readonly FootFigure[];
  format: (n: number) => string;
  note?: string | null;
}) {
  return (
    <div
      role="gridcell"
      data-foot={day}
      className={cn(
        'grid min-w-0 content-start gap-y-1 border-l border-border/70 px-2 pt-3 pb-3',
        today && todayClass,
      )}
    >
      {figures.map(({ label, unit, eaten, planned, preview = 0, goal, color }) => {
        const sum = eaten + planned + preview;
        // Taken away: the bar gets shorter; added: the part that comes on top.
        const less = Math.min(0, preview);
        return (
          <div key={label} className="h-9 max-xl:h-12">
            <p className="tabular flex flex-wrap items-baseline gap-x-1 text-sm leading-tight">
              <span className={cn('font-semibold', preview !== 0 && 'text-primary')}>{format(sum)}</span>
              <span className="text-micro text-muted-foreground">
                / {format(goal)}
                {unit === 'g' && ' g'}
              </span>
            </p>
            <PlanBar
              className="mt-1"
              label={label}
              text={`${format(sum)} ${unit} von ${format(goal)} ${unit}`}
              eaten={eaten}
              planned={Math.max(0, planned + less)}
              preview={Math.max(0, preview)}
              goal={goal}
              color={color}
            />
          </div>
        );
      })}
      <p className="tabular min-h-4 text-micro text-muted-foreground">{note}</p>
    </div>
  );
}
