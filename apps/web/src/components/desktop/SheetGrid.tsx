import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  IconArrowSlightDown,
  IconArrowUp,
  IconBack,
  IconCheck,
  IconExpand,
  IconForward,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

/**
 * A sheet like a spreadsheet: the leading columns and today stay where they are (a red frame around today), the earlier
 * days roll to the right under them. Every column of values is as wide as its longest content. The cells are
 * `SheetCell` and `SheetTick`; the grid tells each cell its place, so the arrow keys walk from one to the next.
 */

export interface SheetLead {
  title: string;
  width: number;
}
/** An earlier day: two columns, load and repetitions. */
export interface SheetDay {
  id: string;
  /** The date, usually a `SheetDate`. */
  head: ReactNode;
  /** Its ⋯, at the right of the date: shown on hover and focus. */
  menu?: ReactNode;
  foot?: ReactNode;
  onContextMenu?: () => void;
}
export interface SheetLine {
  id: string;
  /** What stands in the last leading column (the number of the set). */
  mark: ReactNode;
  /** A warm-up set, paler. */
  warm?: boolean;
  /** Load, repetitions and tick of today; an empty place has no grey ground. */
  today?: [ReactNode, ReactNode, ReactNode];
  /** Load and repetitions by day id. */
  past?: Record<string, [ReactNode, ReactNode]>;
}
export interface SheetBlock {
  id: string;
  name: string;
  /** The leading columns but the last, over all lines. */
  lead: ReactNode[];
  /** Belongs to the block above: a thin line between the two. */
  joined?: boolean;
  /** The bracket of a superset beside the first column: its upper or its lower end. */
  bracket?: 'top' | 'bottom';
  lines: SheetLine[];
  /** One text over all lines of today instead of the cells. */
  today?: ReactNode;
  /** The same for a day, by its id. */
  past?: Record<string, ReactNode>;
  /** A right click anywhere in the block but in a field. */
  onContextMenu?: () => void;
}

/** How many earlier days are drawn at once; more follow as the sheet is rolled towards them. */
const DAYS_AT_ONCE = 12;

/** Smallest widths of the value columns, in px; load and repetitions of a day are equally wide. */
const MIN = { today: 90, past: 60 };
/** The tick stands as far from the red frame as from the number before it (5 + 8 px). */
const TICK = { width: 40, before: 5 };
/** The dot of a band: today as far from the red frame (2 px) as the tick, in an earlier day as far from the edge as the number. */
const DOT = { today: 15, past: 8 };
/** The dot and the space up to the name. */
const DOT_ROOM = 14;

interface Place {
  row: number;
  col: number;
  /** The column whose width follows this field. */
  width: string;
  past: boolean;
}
const Spot = createContext<Place>({ row: 0, col: 0, width: '', past: false });

/**
 * How wide the value columns have to be for their longest content, by `data-w` of the fields, only those wider than the
 * smallest width. Measured with the `ruler`, the heaviest type of a cell.
 */
function columnWidths(box: HTMLElement, ruler: HTMLElement, measured: Map<string, number>): string {
  const next: Record<string, number> = {};
  for (const el of box.querySelectorAll<HTMLInputElement>('input[data-w]')) {
    let text = measured.get(el.value);
    if (text === undefined) {
      ruler.textContent = el.value;
      text = ruler.getBoundingClientRect().width;
      measured.set(el.value, text);
    }
    const key = el.dataset.w!;
    const need = Math.ceil(text + 8 + Number(el.dataset.beside));
    const min = key === 't' ? MIN.today : MIN.past;
    if (need > Math.max(min, next[key] ?? 0)) next[key] = need;
  }
  return JSON.stringify(next);
}

/** The small quiet corner at something changed by hand; what it was stands in the title. */
const corner = (
  <span
    aria-hidden
    data-changed=""
    className="pointer-events-none absolute top-0 right-0 border-t-[7px] border-l-[7px] border-t-muted-foreground/70 border-l-transparent"
  />
);

/** A value of a whole earlier day as a button: its date in the head, its duration at the foot. `was`: before its change. */
export function SheetDate({
  className,
  was,
  children,
  ...props
}: ComponentProps<typeof Button> & { was?: string }) {
  return (
    <Button
      variant="ghost"
      title={was === undefined ? undefined : `vorher ${was}`}
      {...props}
      className={cn('tabular relative h-6 px-2 py-0 text-xs font-semibold', className)}
    >
      {children}
      {was !== undefined && corner}
    </Button>
  );
}

/**
 * One text over all sets of an earlier day ("weggelassen", "ersetzt", an exercise of that day only): a tap opens what can
 * be done with it (`items`), or its window (`onOpen`).
 */
export function SheetNote({
  label,
  items,
  onOpen,
  children,
}: {
  label: string;
  children: ReactNode;
} & (
  | { items: { label: string; onSelect: () => void }[]; onOpen?: undefined }
  | { items?: undefined; onOpen: () => void }
)) {
  const look =
    'grid h-auto min-h-0 w-full justify-items-center gap-0 px-0 py-0.5 text-xs leading-4 font-normal break-words whitespace-normal text-muted-foreground';
  if (onOpen)
    return (
      <Button variant="ghost" aria-label={label} aria-haspopup="dialog" className={look} onClick={onOpen}>
        {children}
      </Button>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" aria-label={label} className={look}>
          {children}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center">
        {items.map((item) => (
          <DropdownMenuItem key={item.label} onSelect={item.onSelect}>
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The cells of one exercise outside a sheet (a window): a line per set, load and repetitions as in the sheet. */
export function SheetValues({
  label,
  units,
  lines,
}: {
  label: string;
  units: [string, string];
  lines: { id: string; mark: ReactNode; cells: [ReactNode, ReactNode] }[];
}) {
  return (
    <table aria-label={label} className="text-sm">
      <thead>
        <tr className="text-micro text-muted-foreground">
          <th />
          {units.map((u) => (
            <th key={u} className="px-2 text-right font-normal">
              {u}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.map((line, row) => (
          <tr key={line.id}>
            <td className="pr-3 text-muted-foreground">{line.mark}</td>
            {line.cells.map((cell, col) => (
              <td
                key={col}
                className="w-28 border-b border-border/40 p-0 focus-within:bg-muted hover:bg-muted"
              >
                <Spot value={{ row, col, width: '', past: true }}>{cell}</Spot>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The colour of a rubber band, no meaning of the app. */
export function BandDot({
  band,
  className,
  style,
}: {
  band: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden
      data-band={band.toLowerCase()}
      className={cn('size-2.5 shrink-0 rounded-full ring-1 ring-muted-foreground', className)}
      style={style}
    />
  );
}

/** The next cell in a direction; merged and locked places are passed over. */
function step(from: HTMLInputElement, dRow: number, dCol: number): boolean {
  const at = (el: HTMLElement) => el.dataset.cell!.split('-').map(Number) as [number, number];
  const [row, col] = at(from);
  const next = [...from.closest('table')!.querySelectorAll<HTMLInputElement>('input[data-cell]')]
    .map((el) => ({ el, at: at(el) }))
    .filter(({ at: [r, c] }) =>
      dRow ? c === col && (r - row) * dRow > 0 : r === row && (c - col) * dCol > 0,
    )
    .sort((a, b) => (dRow ? (a.at[0] - b.at[0]) * dRow : (a.at[1] - b.at[1]) * dCol))[0];
  next?.el.focus();
  return !!next;
}

/** Earlier cells roll under the fixed columns: roll back far enough. */
function reveal(el: HTMLElement) {
  requestAnimationFrame(() => {
    const box = el.closest<HTMLElement>('[data-sheet]');
    const fixed = box?.querySelector('th[data-today-head]');
    if (!box || !fixed) return;
    const over = fixed.getBoundingClientRect().right - el.getBoundingClientRect().left;
    if (over > 0) box.scrollLeft -= over + 8;
  });
}

/**
 * A cell as in a spreadsheet: reached, the cursor stands behind the value and the first digit replaces it; backspace
 * changes it, a second click sets the cursor, the arrows walk while nothing is typed. Enter and leaving save, Esc takes
 * the typing back. In an earlier day it is quiet like text and not in the tab order of today.
 */
export function SheetCell({
  value,
  label,
  numeric,
  clean,
  format,
  bands,
  trend,
  was,
  pale = false,
  done = false,
  readOnly = false,
  suffix,
  onCommit,
  onEnter,
}: {
  value: string;
  label: string;
  numeric?: boolean;
  /** What is typed as it is saved; null when it is no value, then the old one stays. */
  clean: (typed: string) => string | null;
  /** How a value shows. */
  format?: (value: string) => string;
  /** Names that complete while typed and get their dot (`BandDot`). */
  bands?: readonly string[];
  /** More or less than the time before. */
  trend?: -1 | 0 | 1;
  /** What stood here before the first change: a corner, and in the title. */
  was?: string;
  /** Filled from the last time and not touched yet. */
  pale?: boolean;
  done?: boolean;
  /** Only shows: the same place and width, nothing to type. */
  readOnly?: boolean;
  /** The unit behind the value ("min"): the field is as narrow as a few digits and stands in the middle. */
  suffix?: string;
  onCommit: (value: string) => void;
  /** With what was typed, null when nothing was. Without it Enter only saves. */
  onEnter?: (value: string | null) => void;
}) {
  const { row, col, width, past } = useContext(Spot);
  const [text, setTextState] = useState<string | null>(null);
  // The focus moves after Enter before the next frame: the state stands in the ref too.
  const typing = useRef<string | null>(null);
  const setText = (v: string | null) => {
    typing.current = v;
    setTextState(v);
  };
  // Reached, the first typed digit replaces the value.
  const armed = useRef(false);
  // Only a second click sets the cursor, also after Enter or an arrow led here.
  const clicked = useRef(false);
  const arm = (el: HTMLInputElement) => {
    armed.current = true;
    el.setSelectionRange(el.value.length, el.value.length);
  };
  const shown = text ?? (format ? format(value) : value);
  const typed = () => (typing.current === null || readOnly ? null : clean(typing.current));
  const commit = () => {
    const v = typed();
    setText(null);
    if (v !== null) onCommit(v);
  };
  // An element that is removed says nothing about losing the focus.
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(
    () => () => {
      if (typing.current !== null) latest.current();
    },
    [],
  );
  // Nor does a window that closes: what is typed is saved as it goes. Listens only while something is typed: a sheet
  // has thousands of cells.
  const unsaved = text !== null;
  useEffect(() => {
    if (!unsaved) return;
    const gone = () => {
      if (typing.current !== null) latest.current();
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') gone();
    };
    window.addEventListener('pagehide', gone);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', gone);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [unsaved]);
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const fresh = armed.current;
    const typedChar = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (fresh && (typedChar || e.key === 'Delete')) el.select();
    if (typedChar || ['Backspace', 'Delete', 'Home', 'End'].includes(e.key)) armed.current = false;
    if (e.key === 'Enter') {
      e.preventDefault();
      const v = typed();
      setText(null);
      if (onEnter) onEnter(v);
      else if (v !== null) onCommit(v);
      if (!step(el, 1, 0)) requestAnimationFrame(() => arm(el));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      step(el, e.key === 'ArrowDown' ? 1 : -1, 0);
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && fresh) {
      e.preventDefault();
      step(el, 0, e.key === 'ArrowLeft' ? -1 : 1);
    } else if (e.key === 'Tab' && past) {
      if (step(el, 0, e.shiftKey ? -1 : 1)) e.preventDefault();
    } else if (e.key === 'Escape' && typing.current !== null) {
      e.preventDefault();
      setText(null);
      armed.current = true;
      requestAnimationFrame(() => arm(el));
    }
  };
  const band = bands?.includes(shown.toLowerCase()) ? shown : null;
  /** Right before the value. */
  const before = { right: `calc(${shown.length}ch + 0.75rem)` };
  return (
    <span
      className={cn('relative block', suffix && 'flex items-center justify-center gap-0.5')}
      title={was === undefined ? undefined : `vorher ${was}`}
    >
      {!!trend &&
        (trend > 0 ? (
          <IconArrowUp
            role="img"
            aria-label="mehr als davor"
            className="pointer-events-none absolute top-1/2 size-3 -translate-y-1/2 text-good-text"
            style={before}
            strokeWidth={3}
          />
        ) : (
          <IconArrowSlightDown
            role="img"
            aria-label="weniger als davor"
            className="pointer-events-none absolute top-1/2 size-3 -translate-y-1/2 text-muted-foreground/60"
            style={before}
          />
        ))}
      {band && (
        <BandDot
          band={band}
          className="pointer-events-none absolute top-1/2 -translate-y-1/2"
          style={{ left: past ? DOT.past : DOT.today }}
        />
      )}
      <input
        data-cell={`${row}-${col}`}
        data-w={width || undefined}
        // What stands left of the number: the arrow or the dot.
        data-beside={trend ? 14 : band ? (past ? DOT.past : DOT.today) + DOT_ROOM : 8}
        aria-label={label}
        value={shown}
        readOnly={readOnly}
        tabIndex={past ? -1 : undefined}
        autoComplete="off"
        inputMode={numeric ? 'numeric' : 'text'}
        spellCheck={false}
        onFocus={(e) => {
          arm(e.currentTarget);
          clicked.current = false;
          if (past) reveal(e.currentTarget);
        }}
        onMouseDown={(e) => {
          // The first click reaches the cell, the second sets the cursor.
          if (e.button !== 0) return;
          if (clicked.current && document.activeElement === e.currentTarget) armed.current = false;
          else {
            e.preventDefault();
            e.currentTarget.focus();
            arm(e.currentTarget);
            clicked.current = true;
          }
        }}
        onPaste={(e) => {
          if (armed.current) e.currentTarget.select();
          armed.current = false;
        }}
        onChange={(e) => {
          const el = e.currentTarget;
          const v = el.value;
          // A band name completes while typed, the rest stays marked.
          const inserting = (e.nativeEvent as InputEvent).inputType?.startsWith('insert');
          const hit = inserting && v && bands?.find((b) => b.startsWith(v.toLowerCase()) && b !== v);
          // At once, not in the next frame: the next key has to land in the marked rest.
          if (hit) {
            el.value = hit;
            el.setSelectionRange(v.length, hit.length);
          }
          setText(hit || v);
        }}
        onBlur={commit}
        onKeyDown={key}
        className={cn(
          'tabular block h-[27px] w-full rounded-none border-0 bg-transparent px-2 text-right text-sm outline-none focus-visible:ring-0 focus-visible:outline-none',
          past && shown === 'x' && text === null && 'text-muted-foreground/60',
          // Slanted as a whole: italic type is cut off by the field at the last digit.
          pale && text === null && '-skew-x-9 text-muted-foreground/80',
          done && 'font-semibold text-foreground',
          suffix && 'w-12 px-1 font-semibold',
        )}
      />
      {suffix && <span aria-hidden>{shown ? suffix : ''}</span>}
      {was !== undefined && corner}
    </span>
  );
}

/** The tick of a set: a round checkbox, not in the tab order (Enter in the cells ticks). */
export function SheetTick({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  // Marked at once: saving and reading it back takes a while in a long history.
  const [tapped, setTapped] = useState<boolean | null>(null);
  if (tapped === checked) setTapped(null);
  const marked = tapped ?? checked;
  // What was not saved goes back.
  useEffect(() => {
    if (tapped === null) return;
    const id = setTimeout(() => setTapped(null), 2000);
    return () => clearTimeout(id);
  }, [tapped]);
  return (
    <Button
      variant="ghost"
      tabIndex={-1}
      role="checkbox"
      aria-checked={marked}
      aria-label={label}
      onClick={() => {
        setTapped(!marked);
        onChange(!marked);
      }}
      style={{ marginLeft: TICK.before }}
      className={cn(
        'flex size-5 min-h-0 min-w-0 rounded-full border p-0 has-[>svg]:px-0',
        marked
          ? 'border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground dark:hover:bg-primary'
          : 'border-muted-foreground/40 text-transparent hover:border-primary hover:bg-transparent hover:text-muted-foreground',
      )}
    >
      <IconCheck className="size-3.5" strokeWidth={3} aria-hidden />
    </Button>
  );
}

const head = 'sticky top-0 bg-card border-b border-border font-semibold text-xs text-muted-foreground';
const ground = 'border-b border-border/40';
const hover = 'focus-within:bg-muted hover:bg-muted';
const arrow =
  'pointer-events-auto absolute top-px h-[53px] w-6 rounded-none border-border bg-card px-0 has-[>svg]:px-0';

export function SheetGrid({
  label,
  lead,
  today,
  days: every,
  units,
  blocks,
  add,
  fold,
  foot,
  resetKey,
  className,
}: {
  /** The name of the table for screen readers. */
  label: string;
  /** The columns that stay at the left; the last one is the line's `mark`. */
  lead: SheetLead[];
  today: { head: ReactNode; foot?: ReactNode };
  /** Earlier days, the newest first. */
  days: SheetDay[];
  /** Captions of the two value columns, as `['kg', 'Wdh.']`. */
  units: [string, string];
  blocks: SheetBlock[];
  /** A last line over the leading columns but the first ("add"). */
  add?: ReactNode;
  /** Blocks put away below, behind a line with their title and number; closed until it is tapped. */
  fold?: { title: string; blocks: SheetBlock[] };
  /** The name of the line at the foot (`today.foot`, `SheetDay.foot`). */
  foot?: string;
  /** Another one rolls back to the newest day. */
  resetKey?: string;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLSpanElement>(null);
  const measured = useRef(new Map<string, number>());
  // Which sheet (`resetKey`) has its fold open: another one starts closed.
  const [unfolded, setUnfolded] = useState<string | null>(null);
  const isOpen = unfolded === (resetKey ?? '');
  // Drawing hundreds of days takes seconds: only the newest, then more as the end comes near.
  const [drawn, setDrawn] = useState({ key: resetKey, count: DAYS_AT_ONCE });
  if (drawn.key !== resetKey) setDrawn({ key: resetKey, count: DAYS_AT_ONCE });
  const count = drawn.key === resetKey ? drawn.count : DAYS_AT_ONCE;
  const days = useMemo(() => every.slice(0, count), [every, count]);
  const more = () => {
    const el = box.current;
    if (el && count < every.length && el.scrollWidth - el.scrollLeft - el.clientWidth < el.clientWidth) {
      setDrawn({ key: resetKey, count: count + DAYS_AT_ONCE });
    }
  };
  // To which sides there is something to roll to, and how wide the bar at the right is.
  const [ends, setEnds] = useState({ newer: false, older: false, bar: 0 });
  const look = () => {
    more();
    const el = box.current!;
    const next = {
      newer: el.scrollLeft > 1,
      older: el.scrollWidth - el.clientWidth - el.scrollLeft > 1,
      bar: el.offsetWidth - el.clientWidth - 2,
    };
    setEnds((was) =>
      was.newer === next.newer && was.older === next.older && was.bar === next.bar ? was : next,
    );
  };
  // A window wider than what is drawn gets no scroll to ask with.
  const latestLook = useRef(look);
  useEffect(() => {
    latestLook.current = look;
    look();
  });
  useEffect(() => {
    const sizes =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => latestLook.current());
    sizes?.observe(box.current!);
    return () => sizes?.disconnect();
  }, []);
  const [widths, setWide] = useState('{}');
  const wide = JSON.parse(widths) as Record<string, number>;
  const [typed, setTyped] = useState(0);
  useEffect(() => {
    void document.fonts?.ready.then(() => {
      measured.current.clear();
      setTyped((n) => n + 1);
    });
  }, []);
  // A string, so the same widths change nothing. Blur and keys count too: Esc brings an old value back.
  const measure = () => setTyped((n) => n + 1);
  useLayoutEffect(() => {
    setWide(columnWidths(box.current!, ruler.current!, measured.current));
  }, [blocks, days, typed, fold, isOpen]);
  const newest = every[0]?.id;
  useLayoutEffect(() => {
    if (box.current) box.current.scrollLeft = 0;
  }, [resetKey, newest]);

  const widthOf = (id: string) => wide[id] ?? MIN.past;
  const now = wide.t ?? MIN.today;
  const lefts = lead.map((_, i) => lead.slice(0, i).reduce((n, c) => n + c.width, 0));
  const todayLeft = lead.reduce((n, c) => n + c.width, 0);
  const todayWidth = now * 2 + TICK.width;
  const minWidth = todayLeft + todayWidth + days.reduce((n, d) => n + widthOf(d.id) * 2, 0);
  const todayAt = [todayLeft, todayLeft + now, todayLeft + now * 2];
  /** Rolls so that the next day to the right, or the one before, stands first beside today. */
  const turn = (by: 1 | -1) => {
    const el = box.current!;
    let at = 0;
    const starts = days.map((d) => (at += widthOf(d.id) * 2) - widthOf(d.id) * 2);
    const next =
      by > 0 ? starts.find((x) => x > el.scrollLeft + 1) : starts.findLast((x) => x < el.scrollLeft - 1);
    if (next !== undefined) el.scrollLeft = next;
  };
  const stick = (i: number): CSSProperties => ({ position: 'sticky', left: lefts[i] });
  const captions = (width: number, tick?: boolean) => (
    <span className="mt-2 flex text-micro leading-3 font-normal text-muted-foreground" aria-hidden>
      {units.map((u) => (
        <span key={u} className="pr-2 text-right" style={{ width }}>
          {u}
        </span>
      ))}
      {tick && <span style={{ width: TICK.width }} />}
    </span>
  );
  const edge = (i: number) => i > 0 && 'border-l border-l-border/60';

  let line = 0;
  const block = (b: SheetBlock) => {
    const span = b.lines.length;
    return b.lines.map((l, li) => {
      const first = li === 0;
      const row = line++;
      const top = first ? (b.joined ? 'border-t border-t-border/50' : 'border-t-2 border-t-border') : '';
      const cell = (place: Omit<Place, 'row'>, node: ReactNode) => (
        <Spot value={{ row, ...place }}>{node}</Spot>
      );
      return (
        <tr
          key={`${b.id}-${l.id}`}
          data-block={b.name}
          data-line={l.id}
          style={{ height: 29 }}
          onContextMenu={
            b.onContextMenu &&
            ((e) => {
              const at = e.target as HTMLElement;
              if (!e.currentTarget.contains(at) || at.closest('input')) return;
              e.preventDefault();
              b.onContextMenu!();
            })
          }
        >
          {first &&
            b.lead.map((node, i) => (
              <td
                key={i}
                rowSpan={span}
                className={cn(
                  'z-10 border-b border-b-border/40 bg-card px-2 py-1 align-top text-muted-foreground',
                  i === 1 && 'py-0.5 pr-1 text-foreground',
                  top,
                )}
                style={stick(i)}
              >
                {i === 0 && b.bracket && (
                  <span
                    aria-hidden
                    data-bracket={b.bracket}
                    className={cn(
                      'absolute left-0.5 w-1.5 border-l-2 border-primary/60',
                      b.bracket === 'top'
                        ? 'top-1 bottom-0 rounded-tl-md border-t-2'
                        : 'top-0 bottom-1 rounded-bl-md border-b-2',
                    )}
                  />
                )}
                {node}
              </td>
            ))}
          <td
            className={cn(
              'tabular z-10 bg-card px-2 text-center',
              ground,
              l.warm ? 'text-muted-foreground/70' : 'text-muted-foreground',
              first && top,
            )}
            style={stick(lead.length - 1)}
          >
            {l.mark}
          </td>
          {b.today !== undefined
            ? first && (
                <td
                  colSpan={3}
                  rowSpan={span}
                  data-today=""
                  className={cn(
                    'sticky z-10 bg-card px-2 text-center text-xs text-muted-foreground',
                    ground,
                    top,
                  )}
                  style={{ left: todayLeft }}
                >
                  {b.today}
                </td>
              )
            : [0, 1, 2].map((c) => {
                const node = l.today?.[c];
                return (
                  <td
                    key={c}
                    data-today=""
                    className={cn('sticky z-10 bg-card p-0', ground, c < 2 && !!node && hover, first && top)}
                    style={{ left: todayAt[c] }}
                  >
                    {node && cell({ col: c, width: c < 2 ? 't' : '', past: false }, node)}
                  </td>
                );
              })}
          {days.map((d, i) => {
            const merged = b.past?.[d.id];
            if (merged !== undefined)
              return first ? (
                <td
                  key={d.id}
                  colSpan={2}
                  rowSpan={span}
                  data-merged={d.id}
                  className={cn(
                    'border-b border-border/60 px-1.5 text-center align-middle text-xs text-muted-foreground',
                    edge(i),
                    top,
                  )}
                >
                  {merged}
                </td>
              ) : null;
            return (
              <Fragment key={d.id}>
                {[0, 1].map((c) => {
                  const node = l.past?.[d.id]?.[c];
                  return (
                    <td
                      key={c}
                      data-day={d.id}
                      data-col={c}
                      className={cn(
                        'relative p-0',
                        ground,
                        !!node && hover,
                        l.warm && 'text-muted-foreground',
                        c === 0 && edge(i),
                        first && top,
                      )}
                    >
                      {node && cell({ col: 2 + i * 2 + c, width: d.id, past: true }, node)}
                    </td>
                  );
                })}
              </Fragment>
            );
          })}
          <td className={cn(ground, first && top)} />
        </tr>
      );
    });
  };
  return (
    <div className={cn('relative isolate flex min-h-0 flex-col', className)}>
      <span
        ref={ruler}
        aria-hidden
        className="tabular pointer-events-none invisible absolute top-0 left-0 text-sm font-semibold whitespace-pre"
      />
      <div
        ref={box}
        onInput={measure}
        onBlur={measure}
        onKeyUp={measure}
        onScroll={look}
        data-sheet=""
        className="min-h-0 overflow-auto rounded-lg border border-border bg-card shadow-card"
      >
        <table
          aria-label={label}
          className="table-fixed border-separate border-spacing-0 text-sm"
          style={{ width: `max(100%, ${minWidth}px)` }}
        >
          <colgroup>
            {lead.map((c, i) => (
              <col key={i} style={{ width: c.width }} />
            ))}
            <col style={{ width: now }} />
            <col style={{ width: now }} />
            <col style={{ width: TICK.width }} />
            {days.map((d) => (
              <Fragment key={d.id}>
                <col style={{ width: widthOf(d.id) }} />
                <col style={{ width: widthOf(d.id) }} />
              </Fragment>
            ))}
            <col />
          </colgroup>
          <thead>
            <tr className="h-[54px]">
              {lead.map((c, i) => (
                <th key={c.title} className={cn(head, 'z-30 px-2 text-left')} style={stick(i)}>
                  {c.title}
                </th>
              ))}
              <th
                colSpan={3}
                data-today-head=""
                className={cn(head, 'z-30 px-0 text-center text-sm text-primary')}
                style={{ left: todayLeft }}
              >
                {today.head}
                {captions(now, true)}
              </th>
              {days.map((d, i) => (
                <th
                  key={d.id}
                  colSpan={2}
                  data-day={d.id}
                  className={cn(head, 'tabular group/day z-20 px-0 text-center', i > 0 && 'border-l')}
                >
                  <div
                    onContextMenu={
                      d.onContextMenu &&
                      ((e) => {
                        // A window opened from the head is no part of it.
                        if (!e.currentTarget.contains(e.target as Node)) return;
                        const open = d.onContextMenu!;
                        e.preventDefault();
                        // With the button still down, letting go would choose the first item.
                        if (e.buttons & 2)
                          window.addEventListener('pointerup', () => window.setTimeout(open), {
                            once: true,
                          });
                        else open();
                      })
                    }
                  >
                    <span className="relative flex h-5 items-center justify-center">
                      {d.head}
                      {d.menu && (
                        <span
                          data-day-menu=""
                          className="absolute top-1/2 right-0.5 flex -translate-y-1/2 opacity-0 group-hover/day:opacity-100 focus-within:opacity-100 has-[[data-state=open]]:opacity-100"
                        >
                          {d.menu}
                        </span>
                      )}
                    </span>
                    {captions(widthOf(d.id))}
                  </div>
                </th>
              ))}
              <th className={cn(head, 'z-20')} />
            </tr>
          </thead>
          <tbody style={{ '--row-h': '29px' } as CSSProperties}>
            {blocks.map(block)}
            {add && (
              <tr>
                <td className="sticky left-0 z-10 border-t-2 border-border bg-card" />
                <td
                  colSpan={lead.length - 1}
                  className="sticky z-10 border-t-2 border-border bg-card py-0.5"
                  style={{ left: lefts[1] }}
                >
                  {add}
                </td>
                <td
                  colSpan={3}
                  className="sticky z-10 border-t-2 border-border bg-card"
                  style={{ left: todayLeft }}
                />
                <td className="border-t-2 border-border" colSpan={1 + days.length * 2} />
              </tr>
            )}
            {!!fold?.blocks.length && (
              <tr>
                <td className="sticky left-0 z-10 border-t-2 border-border bg-card" />
                <td
                  colSpan={lead.length - 1}
                  className="sticky z-10 border-t-2 border-border bg-card py-0.5"
                  style={{ left: lefts[1] }}
                >
                  <Button
                    variant="ghost"
                    size="field"
                    className="w-fit max-w-full justify-start"
                    aria-expanded={isOpen}
                    onClick={() => setUnfolded(isOpen ? null : (resetKey ?? ''))}
                  >
                    <IconExpand aria-hidden className={cn(!isOpen && '-rotate-90')} />
                    {fold.title}
                    <span className="tabular font-normal text-muted-foreground">{fold.blocks.length}</span>
                  </Button>
                </td>
                <td
                  colSpan={3}
                  className="sticky z-10 border-t-2 border-border bg-card"
                  style={{ left: todayLeft }}
                />
                <td className="border-t-2 border-border" colSpan={1 + days.length * 2} />
              </tr>
            )}
            {isOpen && fold?.blocks.map(block)}
          </tbody>
          {foot && (
            <tfoot>
              <tr className="h-8">
                <th className="sticky bottom-0 left-0 z-30 border-t border-border bg-card" />
                <th
                  colSpan={lead.length - 1}
                  className="sticky bottom-0 z-30 border-t border-border bg-card px-2 text-left text-xs font-semibold text-muted-foreground"
                  style={{ left: lefts[1] }}
                >
                  {foot}
                </th>
                <td
                  colSpan={3}
                  className="tabular sticky bottom-0 z-30 border-t border-border bg-card text-center text-xs font-semibold"
                  style={{ left: todayLeft }}
                >
                  {today.foot}
                </td>
                {days.map((d, i) => (
                  <td
                    key={d.id}
                    colSpan={2}
                    data-foot={d.id}
                    className={cn(
                      'tabular sticky bottom-0 z-20 border-t border-border bg-card text-center text-xs',
                      i > 0 && 'border-l',
                    )}
                  >
                    {/* Below the lines of its day: the arrow keys walk up into them. */}
                    <Spot value={{ row: 1e6, col: 2 + i * 2, width: '', past: true }}>{d.foot}</Spot>
                  </td>
                ))}
                <td className="sticky bottom-0 z-20 border-t border-border bg-card" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {/* One day on, for a mouse that only rolls up and down: at the two ends of the head of the earlier days. */}
      <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden rounded-lg">
        {ends.newer && (
          <Button
            variant="ghost"
            aria-label="Ein Tag neuer"
            title="Ein Tag neuer"
            className={cn(arrow, 'border-r')}
            style={{ left: todayLeft + todayWidth + 1 }}
            onClick={() => turn(-1)}
          >
            <IconBack aria-hidden />
          </Button>
        )}
        {ends.older && (
          <Button
            variant="ghost"
            aria-label="Ein Tag älter"
            title="Ein Tag älter"
            className={cn(arrow, 'border-l')}
            style={{ right: ends.bar + 1 }}
            onClick={() => turn(1)}
          >
            <IconForward aria-hidden />
          </Button>
        )}
      </div>
      {/* Clipped with the sheet when that is narrower than today. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
        <div
          data-today-frame=""
          className="absolute top-px bottom-px border-2 border-primary"
          style={{ left: todayLeft + 1, width: todayWidth }}
        />
      </div>
    </div>
  );
}
