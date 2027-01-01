/**
 * What is being dragged and where to, shown the same for every list (`DragLayer`, once in the frame). The mechanics
 * are `dnd-kit` or `dragRows` below; they report start, target and end here. Source row, target and place carry
 * `data-drag-source`, `data-drop` and `data-insert="before" | "end"` (`desktop.css`).
 */
import { useSyncExternalStore } from 'react';
import { HOLD_SLOP_PX, LONG_PRESS_MS, swallowClick } from '@/components/hold';

export interface Dragged {
  name: string;
  /** Grey line: “250 g, 180 kcal”. */
  detail?: string | null;
  /** Several at once. */
  count?: number;
  /** A copy comes into being. */
  copy?: boolean;
}
interface State {
  item: Dragged;
  /** The target by its name: “Mittagessen”; null where nothing can be dropped. */
  to: string | null;
}

let state: State | null = null;
const listeners = new Set<() => void>();
const set = (next: State | null) => {
  if (next === state) return;
  state = next;
  if (next) document.documentElement.dataset.dragging = '';
  else delete document.documentElement.dataset.dragging;
  listeners.forEach((f) => f());
};
export const dragStart = (item: Dragged) => set({ item, to: null });
export const dragOver = (to: string | null) => {
  if (state && state.to !== to) set({ ...state, to });
};
export const dragCopy = (copy: boolean) => {
  if (state && !!state.item.copy !== copy) set({ ...state, item: { ...state.item, copy } });
};
export const dragEnd = () => set(null);

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const useDragState = () => useSyncExternalStore(subscribe, () => state);
/** Whether something is dragged: a list that only opens a place for it is not drawn anew with every target. */
export const useDragging = () => useSyncExternalStore(subscribe, () => state !== null);

/** The place of a dropped row: before the first row whose middle lies below the pointer, else at the end (null). */
export function rowBelow<T extends { top: number; height: number }>(rows: readonly T[], y: number): T | null {
  return rows.find((r) => y < r.top + r.height / 2) ?? null;
}

const EDGE_PX = 40;
const EDGE_STEP = 8;
/** How far a list scrolls in one frame while the pointer is near its upper or lower edge. */
export const edgeStep = (y: number, box: { top: number; bottom: number }) =>
  y > box.bottom - EDGE_PX ? EDGE_STEP : y < box.top + EDGE_PX ? -EDGE_STEP : 0;

/** Where the pointer is while dragging. */
export interface DropPlace<T> {
  /** The caller's own target. */
  target: T;
  /** Its name on the card. */
  name: string;
  /** The element that is framed. */
  zone: HTMLElement;
  /** The place inside it, if it has one. */
  insert?: { row: HTMLElement; at: 'before' | 'end' };
}

export interface DragRowsOptions<T> {
  item: Dragged;
  /** The scrolling box and everything in it that can carry a mark. */
  scroller: HTMLElement;
  /** The rows that go along: they stay in place, pale. */
  sources: readonly HTMLElement[];
  /** Every direction drags; else only up and down does (sideways is the swipe of the row). */
  free: boolean;
  /** What is dragged is a button, or a row whose button opens it: pressed on it, too, it is picked up. */
  grip?: Element;
  /** Nothing is marked by holding: a press that rested still drags. */
  rests?: boolean;
  /** The page itself scrolls (`document.scrollingElement`): so much at its top is covered by heads that stay. */
  covered?: number;
  /** `always`: a copy comes into being; `key`: with Alt or Ctrl held, as in every file manager. */
  copy?: 'always' | 'key';
  /** The target below the pointer, null for none. */
  aim: (under: Element | null, y: number) => DropPlace<T> | null;
  /** The target or "copy" changed; null when the drag is over. For a preview. */
  onAim?: (target: T | null, copy: boolean) => void;
  onDrop: (target: T, copy: boolean) => void;
}

const OWN_USE = 'button,input,textarea,a[href]';

/**
 * Rows of a list or table picked up with the mouse, on `pointerdown` of a row: `dnd-kit` lifts one element, here several
 * rows go together and a table row cannot be lifted. Begins after a few pixels up or down (a press that rests marks,
 * `usePick`), scrolls the box at its edges, Esc cancels. Nothing renders while it runs but the card and who asks
 * `useDragging`.
 */
export function dragRows<T>(
  e: Pick<
    PointerEvent,
    | 'button'
    | 'pointerType'
    | 'shiftKey'
    | 'ctrlKey'
    | 'metaKey'
    | 'target'
    | 'clientX'
    | 'clientY'
    | 'timeStamp'
  >,
  {
    item,
    scroller,
    sources,
    free,
    grip,
    rests = false,
    covered = 0,
    copy,
    aim,
    onAim,
    onDrop,
  }: DragRowsOptions<T>,
): void {
  if (e.button !== 0 || e.pointerType !== 'mouse' || e.shiftKey || e.ctrlKey || e.metaKey) return;
  const own = (e.target as Element).closest(OWN_USE);
  if (own && !grip?.contains(own)) return;
  const [x, y, begun] = [e.clientX, e.clientY, e.timeStamp];
  const stop = new AbortController();
  const on = { signal: stop.signal };
  let moving = false;
  let frame = 0;
  let at = { x, y };
  let place: DropPlace<T> | null = null;
  let copies = copy === 'always';
  const wholePage = scroller === document.scrollingElement;
  // The page itself scrolls under the window: its edges are those of the screen.
  const view = () =>
    wholePage ? { top: covered, bottom: window.innerHeight } : scroller.getBoundingClientRect();

  const mark = (next: DropPlace<T> | null) => {
    const { zone, insert } = next ?? {};
    for (const el of scroller.querySelectorAll('[data-drop],[data-insert]')) {
      if (el !== zone) el.removeAttribute('data-drop');
      if (el !== insert?.row || el.getAttribute('data-insert') !== insert.at)
        el.removeAttribute('data-insert');
    }
    zone?.setAttribute('data-drop', '');
    insert?.row.setAttribute('data-insert', insert.at);
  };
  const look = () => {
    const under = document.elementFromPoint(at.x, at.y);
    place = under && scroller.contains(under) ? aim(under, at.y) : null;
    mark(place);
    dragOver(place?.name ?? null);
    onAim?.(place?.target ?? null, copies);
  };
  /** At the edges the box scrolls on, also while the pointer rests. */
  const roll = () => {
    frame = requestAnimationFrame(roll);
    const by = edgeStep(at.y, view());
    if (!by) return;
    const was = scroller.scrollTop;
    scroller.scrollTop = was + by;
    if (scroller.scrollTop !== was) look();
  };
  const end = () => {
    stop.abort();
    cancelAnimationFrame(frame);
    if (!moving) return;
    mark(null);
    for (const r of sources) delete r.dataset.dragSource;
    dragEnd();
    onAim?.(null, false);
  };

  window.addEventListener(
    'pointermove',
    (ev) => {
      if (!moving) {
        const [dx, dy] = [Math.abs(ev.clientX - x), Math.abs(ev.clientY - y)];
        if (Math.max(dx, dy) < HOLD_SLOP_PX - 2) return;
        // Sideways is the swipe, after a rest the marking goes on.
        if ((!free && dx >= dy) || (!rests && ev.timeStamp - begun > LONG_PRESS_MS - 50)) return end();
        moving = true;
        for (const r of sources) r.dataset.dragSource = '';
        dragStart({ ...item, copy: copies });
        frame = requestAnimationFrame(roll);
      }
      at = { x: ev.clientX, y: ev.clientY };
      look();
    },
    on,
  );
  window.addEventListener(
    'pointerup',
    () => {
      const to = place;
      if (moving) swallowClick();
      end();
      if (to) onDrop(to.target, copies);
    },
    on,
  );
  window.addEventListener('pointercancel', end, on);
  window.addEventListener('blur', end, on);
  const onCopyKey = (k: KeyboardEvent) => {
    if (!moving || !/^(Alt|Control|Meta)$/.test(k.key)) return;
    // Alone, Alt would open the menu bar of the browser.
    k.preventDefault();
    const next = k.altKey || k.ctrlKey || k.metaKey;
    if (copies === next) return;
    copies = next;
    dragCopy(copies);
    look();
  };
  if (copy === 'key')
    for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, onCopyKey, on);
  window.addEventListener(
    'keydown',
    (k) => {
      if (k.key !== 'Escape' || !moving) return;
      k.preventDefault();
      k.stopPropagation();
      swallowClick();
      end();
    },
    { ...on, capture: true },
  );
}
