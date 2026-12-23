/**
 * Rows dragged with a long press (dnd-kit), one implementation for the diary and for lists with groups.
 *
 * Gestures on a row, decided within the first 300 ms (`SortableList`: 250 ms): a swipe right away stays a swipe, a
 * vertical move right away scrolls, a resting finger lifts the row. While a row is dragged the `SwipeRow`s are disabled (`useRowDrag`).
 *
 * - `SortableRows` is one list (its keys, the order shown until the data follows, the write with the toast "Reihenfolge
 *   geändert" and undo); it lives inside a `DndContext`: the diary's `DiaryDnd` for the meal cards (the same drag also
 *   moves a row to another meal; the lifted row is its overlay), or `SortableDndContext` for a list alone (the training
 *   card, the meal's page; the row itself lifts). It knows nothing about trainings or food (`reorder(keys)`).
 * - `SortableList` is a list with groups: a row into, out of and between groups, a group with its rows, several chosen
 *   rows, a photo onto an entry, and a press that rests (`onHold`: it selects, moving on drags). Its arithmetic is `sortOrder.ts`.
 */
import {
  closestCenter,
  defaultDropAnimation,
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDndMonitor,
  useDroppable,
  useSensor,
  useSensors,
  type Active,
  type Announcements,
  type CollisionDetection,
  type DragCancelEvent,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
  type Over,
} from '@dnd-kit/core';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  type SortingStrategy,
} from '@dnd-kit/sortable';
import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api';
import { clearTextSelection } from '@/lib/keyboard';
import { cn } from '@/lib/utils';
import { HOLD_SLOP_PX, swallowClick } from '@/components/hold';
import { namesHeld } from '@/components/MarqueeText';
import { MealPhoto, PhotoCount } from '@/components/MealPhoto';
import type { StripPhoto } from '@/components/PhotoStrip';
import {
  dropHead,
  dropRows,
  headShift,
  headTarget,
  intoKey,
  rowsAlong,
  rowTarget,
  sectionsAfter,
  shownKeys,
  type SortBox,
  type SortSection,
} from '@/components/sortOrder';
import { dropTargetClass, liftedRowClass } from '@/components/tappable';
import { Collapsible } from '@/components/ui/collapsible';

/** Long press before a row lifts, and how far the finger may wander meanwhile. */
const DRAG_ACTIVATION = { delay: 300, tolerance: HOLD_SLOP_PX } as const;
/** In a `SortableList`, where the press selects first: sooner, but longer than a finger rests before it scrolls. */
const HOLD_ACTIVATION = { ...DRAG_ACTIVATION, delay: 250 } as const;

/** What the rows know of a running drag. */
interface DragState {
  dragging: boolean;
  /** The lifted row is drawn in an overlay (`DiaryDnd`, `SortableList`), the row itself stays as its place. */
  overlay: boolean;
  /** The keys that move along (`SortableList`: several chosen rows, the rows of a group, photos). */
  along?: ReadonlySet<string>;
  /**
   * The rows stand where they belong once a drop is drawn (`SortableList`): dnd-kit, which knows only one row that
   * changes places, would let the rows of a group glide in from where they were.
   */
  settled?: boolean;
  /** The finger rests on the row and has not moved yet (`SortableList onHold`): the rows look as if nothing were dragged. */
  resting?: boolean;
}
const RowDrag = createContext<DragState>({ dragging: false, overlay: false });

/** Provides the drag state to the rows of an own `DndContext` (`DiaryDnd`). */
export const DragStateProvider = RowDrag.Provider;

/** Whether a row is being dragged right now (false outside a sortable list). */
export function useRowDrag() {
  return useContext(RowDrag);
}

/** Mouse and touch sensors with the long press (see the top of this file). */
export function useDragSensors(
  activation: typeof DRAG_ACTIVATION | typeof HOLD_ACTIVATION = DRAG_ACTIVATION,
) {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: activation }),
    useSensor(TouchSensor, { activationConstraint: activation }),
  );
}

/** How long a dropped order is shown at most while the list does not change (a drop that wrote nothing). */
const PENDING_MS = 3000;

/** The toast of a new order (with "Rückgängig"). */
export const REORDERED = 'Reihenfolge geändert';

/** What a sortable row carries: at least its name for screen readers. */
export interface SortableRowData {
  name: string;
}

/**
 * The rows (`SortableRow`s, by their `id`) in the order of `keys`, given directly or inside one list
 * element (the card's `ul`); anything else stays at the end. React keeps each row by its key, so the rows
 * move, they are not mounted again.
 */
function inOrder(children: ReactNode, keys: readonly string[]): ReactNode {
  const idOf = (c: ReactNode) =>
    isValidElement(c) ? String((c as ReactElement<{ id?: unknown }>).props.id) : undefined;
  const sorted = (list: ReactNode[]) => {
    const at = (c: ReactNode) => {
      const i = keys.indexOf(idOf(c) ?? '');
      return i < 0 ? keys.length : i;
    };
    return [...list].sort((a, b) => at(a) - at(b));
  };
  const list = Children.toArray(children);
  if (list.some((c) => keys.includes(idOf(c) ?? ''))) return sorted(list);
  return list.map((c) => {
    if (!isValidElement(c)) return c;
    const inner = Children.toArray((c as ReactElement<{ children?: ReactNode }>).props.children);
    return inner.some((k) => keys.includes(idOf(k) ?? '')) ? cloneElement(c, undefined, sorted(inner)) : c;
  });
}

const nameOf = (item: Active | Over | null | undefined) =>
  (item?.data.current as Partial<SortableRowData> | undefined)?.name ?? 'Eintrag';

/** The place of `over` in the list of `active`, or null when it is no row of that list. */
function placeIn(active: Active, over: Over | null): { index: number; count: number } | null {
  const from = active.data.current?.sortable as { containerId: unknown } | undefined;
  const to = over?.data.current?.sortable as
    { containerId: unknown; index: number; items: unknown[] } | undefined;
  if (!from || !to || from.containerId !== to.containerId) return null;
  return { index: to.index, count: to.items.length };
}

/**
 * Screen reader texts in German (dnd-kit's defaults are English) for a drag over the rows of one list;
 * null when `over` is no row of the dragged row's list (`DiaryDnd` then names the meal).
 */
export const sortAnnouncements = {
  over(active: Active, over: Over | null): string | null {
    const place = placeIn(active, over);
    return place ? `${nameOf(active)} an Position ${place.index + 1} von ${place.count}.` : null;
  },
  end(active: Active, over: Over | null): string | null {
    const place = placeIn(active, over);
    if (!place) return null;
    return over!.id === active.id
      ? `${nameOf(active)} nicht verschoben.`
      : `${nameOf(active)} an Position ${place.index + 1} verschoben.`;
  },
};

/**
 * What a drop shows until the list follows: dnd-kit lets go of the rows at once, and the written order comes back
 * from the device database a moment later, so without it the rows jumped back to the old order and then to the new
 * one. It goes as soon as the list changes (`shown`: written, or changed elsewhere), and after a while in any case (a
 * drop that wrote nothing).
 */
function useDropped<T>(shown: string): [T | null, (dropped: T | null) => void] {
  const [pending, setPending] = useState<{ dropped: T; from: string } | null>(null);
  if (pending && pending.from !== shown) setPending(null);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setPending(null), PENDING_MS);
    return () => clearTimeout(timer);
  }, [pending]);
  return [
    pending && pending.from === shown ? pending.dropped : null,
    (dropped) => setPending(dropped === null ? null : { dropped, from: shown }),
  ];
}

/**
 * One sortable list inside a `DndContext`. A drop on another row of the same list calls `reorder` with
 * all keys in the new order (it returns the previous order), shows that order at once until the data
 * follows, and says "Reihenfolge geändert" with "Rückgängig" (which calls `reorder` with the previous
 * order). One change at a time: a second drop while the first is written is ignored.
 */
export function SortableRows({
  keys,
  reorder,
  children,
}: {
  /** The rows' keys in their current order (`SortableRow id`). */
  keys: readonly string[];
  /** Writes the new order; returns the previous one. */
  reorder: (keys: string[]) => Promise<string[]>;
  children: ReactNode;
}) {
  const [pending, setPending] = useDropped<string[]>(keys.join('\n'));
  const items = pending ?? [...keys];
  const writing = useRef(false);

  async function write(next: string[]) {
    if (writing.current) return;
    writing.current = true;
    try {
      const previous = await reorder(next);
      notify.undo(REORDERED, () => void reorder(previous));
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      writing.current = false;
    }
  }

  function onDragEnd(e: DragEndEvent) {
    // The click of the release is the end of the drag, not a tap on the row's link or button.
    swallowClick();
    const from = items.indexOf(String(e.active.id));
    const to = e.over ? items.indexOf(String(e.over.id)) : -1;
    if (from < 0 || to < 0 || from === to) return;
    const next = arrayMove(items, from, to);
    setPending(next);
    void write(next);
  }
  useDndMonitor({ onDragEnd });

  return (
    <SortableContext items={items} strategy={verticalListSortingStrategy}>
      {/* Always through `inOrder`, so the rows keep the same keys with and without a dropped order. */}
      {inOrder(children, items)}
    </SortableContext>
  );
}

/**
 * The `DndContext` of a sortable list alone (the training card, the rows on a meal's page): the diary's
 * sensors, the row moves only up and down inside its list, German announcements.
 */
export function SortableDndContext({ children }: { children: ReactNode }) {
  const sensors = useDragSensors();
  const [dragging, setDragging] = useState(false);
  const announcements: Announcements = {
    onDragStart: ({ active }) => `${nameOf(active)} aufgenommen.`,
    onDragOver: ({ active, over }) => sortAnnouncements.over(active, over) ?? undefined,
    onDragEnd: ({ active, over }) =>
      sortAnnouncements.end(active, over) ?? `${nameOf(active)} nicht verschoben.`,
    onDragCancel: ({ active }) => `Verschieben von ${nameOf(active)} abgebrochen.`,
  };
  const state = useMemo(() => ({ dragging, overlay: false }), [dragging]);
  return (
    <DragStateProvider value={state}>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        accessibility={{ announcements }}
        onDragStart={() => {
          setDragging(true);
          navigator.vibrate?.(20);
        }}
        onDragEnd={() => setDragging(false)}
        onDragCancel={() => setDragging(false)}
      >
        {children}
      </DndContext>
    </DragStateProvider>
  );
}

/** Marks what must not start a drag inside a sortable row (the menu of a group's head). */
const NO_DRAG = '[data-head-cluster]';

/**
 * A row of `SortableRows` or `SortableList` (an `<li>`; a group or package with its opened parts moves as one). Only
 * the listeners are attached (no role/tabIndex): the row content keeps its own link or button semantics.
 * Lifted it is opaque with a shadow (`liftedRowClass`); where the drag draws the lifted row in an overlay
 * (`DiaryDnd`, `SortableList`) the row stays as the pale place it will drop into. `lifted` is what `SortableList`
 * draws there when it is not the whole row.
 */
export function SortableRow<D extends SortableRowData>({
  id,
  data,
  as: Element = 'li',
  lifted,
  className,
  children,
  ...rest
}: {
  id: string;
  data: D;
  as?: 'li' | 'div';
  lifted?: ReactNode;
  className?: string;
  children: ReactNode;
} & Record<`data-${string}`, string | undefined>) {
  const { overlay, along, settled, resting = false } = useRowDrag();
  const { setNodeRef, listeners, transform, transition, isDragging, isOver, active } = useSortable({
    id,
    animateLayoutChanges: settled ? () => false : undefined,
    data: { ...data, lifted: lifted ?? children },
  });
  const place = !resting && (isDragging || along?.has(id) === true);
  return (
    <Element
      ref={setNodeRef}
      {...rest}
      {...withoutMenus(listeners)}
      data-dragging={(isDragging && !resting) || undefined}
      // The pale place of a row whose lifted copy is the overlay.
      data-drag-place={(place && overlay) || undefined}
      style={{
        transform: transform && !resting ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined,
        transition,
      }}
      // No iOS link preview / text selection on the long press.
      className={cn(
        '[-webkit-touch-callout:none] select-none',
        place && (overlay ? 'opacity-40' : liftedRowClass),
        isOver && photoOf(active) && dropTargetClass,
        className,
      )}
    >
      {/* The dragged row's names stand still (and rest after the drop): no running copy shows. */}
      <namesHeld.Provider value={place}>{children}</namesHeld.Provider>
    </Element>
  );
}

function withoutMenus(listeners: ReturnType<typeof useSortable>['listeners']) {
  if (!listeners) return undefined;
  return Object.fromEntries(
    Object.entries(listeners).map(([name, start]) => [
      name,
      (e: SyntheticEvent) => {
        if (!(e.target as globalThis.Element).closest(NO_DRAG)) (start as (e: SyntheticEvent) => void)(e);
      },
    ]),
  );
}

/**
 * The head of a group in a `SortableList`, around its `SectionToggle onPage`: dragged it takes its rows along. While the
 * group is `closed` it is the target "into this group" and gets the frame.
 */
export function SortableHead({
  id,
  name,
  closed = false,
  children,
}: {
  id: string;
  name: string;
  closed?: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: intoKey(id),
    data: { name, into: true },
    disabled: !closed,
  });
  return (
    <SortableRow
      id={id}
      as="div"
      data={{ name }}
      // Its switch works only inside a `Collapsible`, which the overlay is not.
      lifted={<Collapsible open={!closed}>{children}</Collapsible>}
      // As wide as the row it holds, which reaches over the page's side margin.
      className={cn('-mx-4 px-4', isOver && dropTargetClass)}
    >
      <div ref={setNodeRef}>{children}</div>
    </SortableRow>
  );
}

/** What a dragged photo carries (`PhotoThumbs`). */
export interface DragPhotoData extends SortableRowData {
  photo: StripPhoto;
}
/** The drag id of a photo, apart from the keys of the rows. */
export const photoDragId = (key: string) => `photo:${key}`;

const photoOf = (active: Active | null | undefined) =>
  (active?.data.current as Partial<DragPhotoData> | undefined)?.photo;

/** Where a drag ended. */
export interface SortDrop {
  /** The keys on the screen after the drop, group heads among them; what stands behind a head belongs to its group. */
  order: string[];
  /** The rows that moved, or the one head (its rows go along by themselves). */
  moved: string[];
  /** The head of the group the rows landed in, null without a group and for a moved group. */
  head: string | null;
}

/** The dragged photos of a `SortableList` (`PhotoThumbs draggable`): only an entry takes them. */
export interface SortPhotos {
  /** A chosen photo takes all chosen ones along. */
  chosen?: ReadonlySet<string>;
  /** The key of the entry a photo stands in: it is no target for its own photos. */
  entryOf: (photo: string) => string | undefined;
  onDrop: (photos: string[], entry: string) => unknown;
  /** As `SortableList onHold`, for a photo. */
  onHold?: (photo: string) => (() => void) | void;
}

interface Lift {
  kind: 'row' | 'head' | 'photo';
  id: string;
  /** The rows, the head or the photos that move. */
  moved: string[];
  along: ReadonlySet<string>;
  lifted: ReactNode;
  photo?: StripPhoto;
  /** Where the finger or the mouse went down, read at once: iOS may use a touch object again. */
  start: { x: number; y: number } | null;
  finger: boolean;
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** Where the finger or the mouse went down. */
function startOf(e: Event | null): { x: number; y: number } | null {
  if (!e) return null;
  const at = 'touches' in e ? ((e as TouchEvent).touches[0] ?? null) : (e as MouseEvent);
  return at && { x: at.clientX, y: at.clientY };
}

/** The lifted photo floats above the finger, so the entry under it stays visible. */
const aboveFinger: Modifier = ({ activatorEvent, activeNodeRect, transform }) => {
  const start = startOf(activatorEvent);
  if (!start || !activeNodeRect) return transform;
  const x = start.x - activeNodeRect.left + transform.x - 32;
  const right = window.innerWidth - 72 - activeNodeRect.left;
  return {
    ...transform,
    x: Math.max(8 - activeNodeRect.left, Math.min(right, x)),
    y: start.y - activeNodeRect.top + transform.y - 84,
  };
};

/**
 * A list with groups whose rows are dragged: `ItemRow sortKey` (or `CheckItemRow`) for the entries, `SortableHead` for
 * the heads of its groups, `PhotoThumbs draggable` for their photos. `children` draws the sections it is given: the
 * page's own ones, after a drop at once the new ones until the data follows. A list without groups is one section
 * with `head: null`.
 *
 * - A row drops between rows, into another group, onto a closed group (its head gets the frame) or out of its group.
 *   One of the `chosen` rows takes all of them along; their number stands on the lifted row.
 * - A head takes its rows along and changes places with other groups.
 * - A photo drops only onto another entry, which gets the frame; no place shows for it, and anywhere else it
 *   returns.
 * - `onHold`: the finger rests on a row; the page selects it, still under the finger. Nothing is lifted yet: that comes
 *   with the first move, and then the function `onHold` returned takes the selection back (a selection this very press
 *   began). A row pressed while others are chosen goes with them. Without `onHold` a row lifts at once, a head always.
 *
 * A drop that changes nothing calls nothing. `onMove` and `photos.onDrop` write (and say so with "Rückgängig"); one at a
 * time, a failure is an error toast.
 */
export function SortableList({
  sections,
  chosen,
  onMove,
  onHold,
  photos,
  disabled = false,
  children,
}: {
  sections: readonly SortSection[];
  chosen?: ReadonlySet<string>;
  onMove: (drop: SortDrop) => unknown;
  onHold?: (key: string) => (() => void) | void;
  photos?: SortPhotos;
  /** No row lifts (photos are being chosen). */
  disabled?: boolean;
  children: (sections: readonly SortSection[]) => ReactNode;
}) {
  const sensors = useDragSensors(HOLD_ACTIVATION);
  const [dropped, setDropped] = useDropped<SortSection[]>(JSON.stringify(sections));
  const shown = dropped ?? sections;
  const order = useMemo(() => shownKeys(shown), [shown]);
  const heads = useMemo(() => new Set(shown.flatMap((s) => s.head ?? [])), [shown]);
  const closed = useMemo(() => new Set(shown.flatMap((s) => (s.closed ? (s.head ?? []) : []))), [shown]);
  const [lift, setLift] = useState<Lift | null>(null);
  const [flyBack, setFlyBack] = useState(false);
  /** Over a closed group, whose head and frame the lifted row would hide. */
  const [into, setInto] = useState(false);
  /** The finger left its place: letting go drops. */
  const travelled = useRef(false);
  /** The lifted thing hangs on the finger; before that it only rests on it (`onHold`). */
  const [moving, setMoving] = useState(false);
  /** Takes back what the hold began, once the finger drags instead. */
  const takeBack = useRef<(() => void) | void>(undefined);
  /** What of the page is visible between its head and its foot: a photo drops onto nothing behind them. */
  const view = useRef({ top: 0, bottom: Infinity });
  const writing = useRef(false);

  const collide: CollisionDetection = ({ active, droppableRects, pointerCoordinates }) => {
    if (!pointerCoordinates || !lift || !moving) return [];
    const { y } = pointerCoordinates;
    const boxes = order.flatMap((key): SortBox[] => {
      const r = droppableRects.get(key);
      return r ? [{ key, top: r.top, bottom: r.bottom }] : [];
    });
    if (lift.kind === 'photo') {
      if (y < view.current.top || y > view.current.bottom) return [];
      const entry = boxes.find((b) => y >= b.top && y < b.bottom && !heads.has(b.key))?.key;
      const takes = entry !== undefined && lift.moved.some((p) => photos?.entryOf(p) !== entry);
      return takes ? [{ id: entry }] : [];
    }
    const lead = String(active.id);
    const over =
      lift.kind === 'head'
        ? headTarget(boxes, heads, lead, y)
        : rowTarget(boxes, closed, lead, lift.moved, y);
    return over === null ? [] : [{ id: over }];
  };

  // A group moves with all its rows, so the groups it passes make room for its whole height.
  const strategy: SortingStrategy = (args) => {
    if (lift?.kind !== 'head') return verticalListSortingStrategy(args);
    const y = headShift(order, heads, args.rects, {
      active: args.activeIndex,
      over: args.overIndex,
      index: args.index,
    });
    return { x: 0, y, scaleX: 1, scaleY: 1 };
  };

  function onDragStart({ active, activatorEvent }: DragStartEvent) {
    const id = String(active.id);
    const { lifted, photo } = (active.data.current ?? {}) as Partial<DragPhotoData> & { lifted?: ReactNode };
    const press = { start: startOf(activatorEvent), finger: 'touches' in activatorEvent };
    travelled.current = false;
    clearTextSelection();
    const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
    view.current = {
      top: rect('[data-page-head]')?.bottom ?? 0,
      bottom: rect('[data-page-footer]')?.top ?? Infinity,
    };
    let next: Lift;
    if (photo) {
      const moved = [...new Set(photos?.chosen).add(photo.key)];
      next = {
        kind: 'photo',
        id,
        moved,
        along: new Set(moved.map(photoDragId)),
        lifted: null,
        photo,
        ...press,
      };
    } else if (heads.has(id)) {
      const own = shown.find((s) => s.head === id)!;
      next = {
        kind: 'head',
        id,
        moved: [id],
        along: new Set([id, ...own.rows]),
        lifted,
        ...press,
      };
    } else {
      const moved = rowsAlong(shown, new Set(chosen).add(id), id);
      next = { kind: 'row', id, moved, along: new Set(moved), lifted, ...press };
    }
    const hold = next.kind === 'photo' ? photos?.onHold : next.kind === 'row' ? onHold : undefined;
    setLift(next);
    setMoving(!hold);
    setFlyBack(false);
    setInto(false);
    takeBack.current = hold?.(photo ? photo.key : id);
    navigator.vibrate?.(20);
  }

  // The finger itself counts, not dnd-kit's `delta`: that also grows when the list scrolls under a resting finger (the
  // keyboard goes as the page begins to select).
  useEffect(() => {
    if (!lift) return;
    const { start, finger } = lift;
    // A finger never moves the mouse, but the browser sends a move of its own when something comes under the pointer.
    const type = finger ? 'touchmove' : 'mousemove';
    const moved = (e: TouchEvent | MouseEvent) => {
      const at = startOf(e);
      if (travelled.current || !at || !start) return;
      if (Math.hypot(at.x - start.x, at.y - start.y) <= HOLD_SLOP_PX) return;
      travelled.current = true;
      setMoving(true);
      takeBack.current?.();
      takeBack.current = undefined;
    };
    document.addEventListener(type, moved, { capture: true, passive: true });
    return () => document.removeEventListener(type, moved, true);
  }, [lift]);

  /** One write at a time: a second drop while the first is written is ignored. */
  async function write(act: () => unknown) {
    if (writing.current) return;
    writing.current = true;
    try {
      await act();
    } catch (err) {
      setDropped(null);
      notify.error(errorMessage(err));
    } finally {
      writing.current = false;
    }
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    swallowClick();
    setLift(null);
    if (!lift) return;
    const { kind, moved } = lift;
    if (!travelled.current) return;
    if (kind === 'photo') {
      if (over) void write(() => photos?.onDrop(moved, String(over.id)));
      else returnPhoto();
      return;
    }
    if (!over || writing.current) return;
    const lead = String(active.id);
    const target = String(over.id);
    const next =
      kind === 'head' ? dropHead(order, heads, lead, target) : dropRows(order, lead, target, moved);
    const after = sectionsAfter(shown, next);
    if (JSON.stringify(after) === JSON.stringify(sectionsAfter(shown, order))) return;
    const head = kind === 'head' ? null : (after.find((s) => s.rows.includes(lead))?.head ?? null);
    setDropped(after);
    void write(() => onMove({ order: next, moved, head }));
  }

  function onDragCancel(_: DragCancelEvent) {
    setLift(null);
    if (lift?.kind === 'photo' && travelled.current) returnPhoto();
  }

  /** The photo flies back to its place, unless the list was scrolled away from it (dnd-kit would scroll there). */
  function returnPhoto() {
    const box = document.querySelector('[data-photo-lifted]')?.getBoundingClientRect();
    setFlyBack(
      !reducedMotion() &&
        !!box &&
        box.bottom > view.current.top &&
        box.top < Math.min(innerHeight, view.current.bottom),
    );
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => `${nameOf(active)} aufgenommen.`,
    onDragOver: ({ active, over }) => {
      if (over?.data.current?.into || photoOf(active))
        return over
          ? `${nameOf(active)} ist über ${nameOf(over)}.`
          : `${nameOf(active)} ist über keinem Eintrag.`;
      return sortAnnouncements.over(active, over) ?? undefined;
    },
    onDragEnd: ({ active, over }) => {
      if (over && (over.data.current?.into || photoOf(active)))
        return `${nameOf(active)} zu ${nameOf(over)} verschoben.`;
      return sortAnnouncements.end(active, over) ?? `${nameOf(active)} nicht verschoben.`;
    },
    onDragCancel: ({ active }) => `Verschieben von ${nameOf(active)} abgebrochen.`,
  };

  const state = useMemo(
    () => ({
      dragging: lift !== null,
      overlay: true,
      settled: true,
      along: lift?.along,
      resting: lift !== null && !moving,
    }),
    [lift, moving],
  );
  return (
    <DragStateProvider value={state}>
      <DndContext
        sensors={sensors}
        collisionDetection={collide}
        accessibility={{ announcements }}
        onDragStart={onDragStart}
        // A finger that only rests near the edge scrolls nothing.
        autoScroll={moving}
        onDragOver={({ over }) => setInto(over?.data.current?.into === true)}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        <SortableContext
          items={order}
          strategy={strategy}
          disabled={{ draggable: disabled, droppable: false }}
        >
          {children(shown)}
        </SortableContext>
        <DragOverlay
          modifiers={lift?.kind === 'photo' ? [aboveFinger] : [restrictToVerticalAxis]}
          dropAnimation={flyBack ? { ...defaultDropAnimation, duration: 200, easing: 'ease-out' } : null}
        >
          {lift && moving && <Lifted lift={lift} into={into} />}
        </DragOverlay>
      </DndContext>
    </DragStateProvider>
  );
}

/** What hangs on the finger: the row (without what it unfolds), a head, or a photo; with a number for several. */
function Lifted({ lift, into }: { lift: Lift; into: boolean }) {
  const count = lift.moved.length;
  if (lift.photo) {
    const { key, blob, photoId } = lift.photo;
    return (
      <div aria-hidden data-drag-preview="" className="relative size-16">
        <MealPhoto
          {...(blob !== undefined ? { blob, blobKey: key } : { photoId })}
          alt=""
          className="size-16 rounded-md shadow-lg"
        />
        <PhotoCount count={count} onPage />
      </div>
    );
  }
  return (
    <div
      aria-hidden
      inert
      data-drag-preview=""
      className={cn(
        liftedRowClass,
        'transition-transform duration-150 motion-reduce:transition-none',
        lift.kind === 'head' && 'px-4',
        // Up from the finger, so the head with its frame stays in sight.
        into && '-translate-y-3/4',
      )}
    >
      <namesHeld.Provider value={true}>{lift.lifted}</namesHeld.Provider>
      {count > 1 && (
        <span className="tabular absolute top-1/2 right-4 grid h-7 min-w-7 -translate-y-1/2 place-items-center rounded-full bg-primary px-1.5 text-sm font-semibold text-primary-foreground">
          {count}
        </span>
      )}
    </div>
  );
}
