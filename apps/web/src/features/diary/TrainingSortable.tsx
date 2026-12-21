/**
 * Order of the rows of a list by dragging (dnd-kit sortable), first used for the training card.
 * Same gestures as the meal drag (`DiaryDnd.tsx`): a long press lifts the row, a swipe right away
 * stays a swipe, a vertical move right away scrolls. While a row is dragged the list's
 * SwipeRow rows are disabled (`useDiaryDrag` through `DragStateProvider`). `SortableRows` knows
 * nothing about trainings (`onReorder(keys)`), so the diary's food rows can use it later.
 */
import type { ISODate } from '@ft/shared';
import {
  closestCenter,
  DndContext,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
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
import { useDb } from '@/app/session';
import { reorderTrainings } from '@/db/entries';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { namesHeld } from '@/components/MarqueeText';
import { liftedRowClass } from '@/components/tappable';
import { DragStateProvider, useDragSensors } from './DiaryDnd';

/** How long a dropped order is shown at most while the list does not change (a drop that wrote nothing). */
const PENDING_MS = 3000;

/**
 * The rows (`SortableRow`s, by their `id`) in the order of `keys`, given directly or inside one list
 * element (the training card's `ul`); anything else stays at the end. React keeps each row by its key, so
 * the rows move, they are not mounted again.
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

export function SortableRows({
  keys,
  labelOf,
  onReorder,
  children,
}: {
  /** The rows' keys in their current order (`SortableRow id`). */
  keys: readonly string[];
  /** The row's name for screen readers. */
  labelOf: (key: string) => string;
  /** Called with all keys in the new order after a drop that changed it. */
  onReorder: (keys: string[]) => void;
  children: ReactNode;
}) {
  const sensors = useDragSensors();
  const [dragging, setDragging] = useState(false);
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
  const name = (id: UniqueIdentifier) => labelOf(String(id));
  const position = (id: UniqueIdentifier | undefined) => (id === undefined ? -1 : items.indexOf(String(id)));

  function onDragEnd(e: DragEndEvent) {
    setDragging(false);
    suppressClickUntil = Date.now() + 400;
    const from = position(e.active.id);
    const to = position(e.over?.id);
    if (from < 0 || to < 0 || from === to) return;
    const next = arrayMove(items, from, to);
    setPending({ order: next, from: shownKeys });
    onReorder(next);
  }

  // Screen reader announcements in German (dnd-kit's defaults are English).
  const announcements: Announcements = {
    onDragStart: ({ active }) => `${name(active.id)} aufgenommen.`,
    onDragOver: ({ active, over }) =>
      over ? `${name(active.id)} an Position ${position(over.id) + 1} von ${items.length}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over && over.id !== active.id
        ? `${name(active.id)} an Position ${position(over.id) + 1} verschoben.`
        : `${name(active.id)} nicht verschoben.`,
    onDragCancel: ({ active }) => `Verschieben von ${name(active.id)} abgebrochen.`,
  };

  const state = useMemo(() => ({ dragging }), [dragging]);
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
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(false)}
      >
        <SortableContext items={items} strategy={verticalListSortingStrategy}>
          {/* Always through `inOrder`, so the rows keep the same keys with and without a dropped order. */}
          {inOrder(children, items)}
        </SortableContext>
      </DndContext>
    </DragStateProvider>
  );
}

/**
 * A row of `SortableRows` (an `<li>`). Only the listeners are attached (no role/tabIndex): the row
 * content keeps its own link or button semantics, like `DraggableRow`.
 */
export function SortableRow({
  id,
  className,
  children,
  ...rest
}: {
  id: string;
  className?: string;
  children: ReactNode;
} & Record<`data-${string}`, string | undefined>) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      {...rest}
      {...listeners}
      data-dragging={isDragging || undefined}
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
      className={cn('[-webkit-touch-callout:none] select-none', isDragging && liftedRowClass, className)}
    >
      {/* The lifted row's name stands still (and rests after the drop), as in `DraggableRow`. */}
      <namesHeld.Provider value={isDragging}>{children}</namesHeld.Provider>
    </li>
  );
}

/**
 * The training card's rows (packages and single trainings; the steps row stays outside): a drop writes the
 * new order (`reorderTrainings`), with undo.
 */
export function TrainingSortable({
  date,
  keys,
  labelOf,
  children,
}: {
  date: ISODate;
  keys: readonly string[];
  labelOf: (key: string) => string;
  children: ReactNode;
}) {
  const db = useDb();
  const writing = useRef(false);
  async function onReorder(next: string[]) {
    // One change at a time: a second drop while the first is written is ignored.
    if (writing.current) return;
    writing.current = true;
    try {
      const previous = await reorderTrainings(db, date, next);
      notify.undo('Reihenfolge geändert', () => void reorderTrainings(db, date, previous));
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      writing.current = false;
    }
  }
  return (
    <SortableRows keys={keys} labelOf={labelOf} onReorder={(next) => void onReorder(next)}>
      {children}
    </SortableRows>
  );
}
