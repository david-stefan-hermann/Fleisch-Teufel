/**
 * Order of diary rows by dragging (dnd-kit sortable): the training card's rows and the rows of a diary
 * meal, one implementation for both. Same gestures as every diary drag (`DiaryDnd.tsx`): a long press
 * lifts the row, a swipe right away stays a swipe, a vertical move right away scrolls. While a row is
 * dragged the SwipeRow rows are disabled (`useDiaryDrag`).
 *
 * `SortableRows` is one list (its keys, the order shown until the data follows, the write with the toast
 * "Reihenfolge geändert" and undo); it lives inside a `DndContext`: the diary's `DiaryDnd` for the meal
 * cards (the same drag also moves a row to another meal; the lifted row is its overlay), or
 * `SortableDndContext` for a list alone (the training card, the meal's page; the row itself lifts).
 * It knows nothing about trainings or food (`reorder(keys)`).
 */
import {
  closestCenter,
  DndContext,
  useDndMonitor,
  type Active,
  type Announcements,
  type DragEndEvent,
  type Over,
} from '@dnd-kit/core';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { namesHeld } from '@/components/MarqueeText';
import { liftedRowClass } from '@/components/tappable';
import { DragStateProvider, useDiaryDrag, useDragSensors } from './DiaryDnd';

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

/** A click right after a drop is the end of the drag, not a tap on the row's link or button. */
let suppressClickUntil = 0;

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
  // The order of a drop until the list shows it: dnd-kit lets go of the rows at once, and the written
  // order comes back from the device database a moment later, so without it the rows jumped back to the
  // old order and then to the new one. It goes as soon as `keys` change (written, or changed elsewhere),
  // and after a while in any case (a drop that wrote nothing).
  const shownKeys = keys.join('\n');
  const [pending, setPending] = useState<{ order: string[]; from: string } | null>(null);
  if (pending && pending.from !== shownKeys) setPending(null);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setPending(null), PENDING_MS);
    return () => clearTimeout(timer);
  }, [pending]);
  const items = pending && pending.from === shownKeys ? pending.order : [...keys];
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
    suppressClickUntil = Date.now() + 400;
    const from = items.indexOf(String(e.active.id));
    const to = e.over ? items.indexOf(String(e.over.id)) : -1;
    if (from < 0 || to < 0 || from === to) return;
    const next = arrayMove(items, from, to);
    setPending({ order: next, from: shownKeys });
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

/**
 * A row of `SortableRows` (an `<li>`; a group or package with its opened parts moves as one). Only the
 * listeners are attached (no role/tabIndex): the row content keeps its own link or button semantics.
 * Lifted it is opaque with a shadow (`liftedRowClass`); where the drag draws the lifted row in an overlay
 * (`DiaryDnd`, the row may leave its card) the row stays as the pale place it will drop into.
 */
export function SortableRow<D extends SortableRowData>({
  id,
  data,
  className,
  children,
  ...rest
}: {
  id: string;
  data: D;
  className?: string;
  children: ReactNode;
} & Record<`data-${string}`, string | undefined>) {
  const { overlay } = useDiaryDrag();
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id, data: { ...data } });
  return (
    <li
      ref={setNodeRef}
      {...rest}
      {...listeners}
      data-dragging={isDragging || undefined}
      // The pale place of a row whose lifted copy is the overlay (`DiaryDnd`).
      data-drag-place={(isDragging && overlay) || undefined}
      style={{
        transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined,
        transition,
      }}
      onClickCapture={(e) => {
        if (Date.now() < suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      // No iOS link preview / text selection on the long press.
      className={cn(
        '[-webkit-touch-callout:none] select-none',
        isDragging && (overlay ? 'opacity-40' : liftedRowClass),
        className,
      )}
    >
      {/* The dragged row's names stand still (and rest after the drop): no running copy shows. */}
      <namesHeld.Provider value={isDragging}>{children}</namesHeld.Provider>
    </li>
  );
}
