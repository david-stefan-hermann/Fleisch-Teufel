/**
 * Dragging where the place is a line: between two columns an upright one, between two rows a flat one. The line lies
 * over the page, so nothing moves aside; the card at the pointer is that of `DragLayer` (`drag.ts`). Which half of a
 * column or row the pointer is over decides before or after.
 */
import type { PointerEvent as ReactPointerEvent } from 'react';
import { dragEnd, dragOver, dragStart } from './drag';

export interface Line {
  left: number;
  top: number;
  width: number;
  height: number;
}
type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>;

const THICK = 3;
/** How far outside the first and last column the line stands. */
const GAP = 12;
const INSET = 6;

/** Before which column (`at`), and where the upright line stands. */
export function betweenColumns(columns: readonly Box[], x: number): { at: number; line: Line } | null {
  if (!columns.length) return null;
  const at = columns.filter((c) => x > c.left + c.width / 2).length;
  const mid =
    at === 0
      ? columns[0]!.left - GAP / 2
      : at === columns.length
        ? columns.at(-1)!.right + GAP / 2
        : (columns[at - 1]!.right + columns[at]!.left) / 2;
  return {
    at,
    line: {
      left: mid - THICK / 2,
      top: columns[0]!.top,
      width: THICK,
      height: Math.max(...columns.map((c) => c.height)),
    },
  };
}

/** Before which row of a list, and where the flat line lies; an empty list has it at its top. */
export function betweenRows(rows: readonly Box[], list: Box, y: number): { at: number; line: Line } {
  const at = rows.filter((r) => y > r.top + r.height / 2).length;
  const edge = at < rows.length ? rows[at]!.top : (rows.at(-1)?.bottom ?? list.top + 4);
  return {
    at,
    line: { left: list.left + INSET, top: edge - THICK / 2, width: list.width - 2 * INSET, height: THICK },
  };
}

/** Dropping `from` before `at` changes nothing: no line. */
export const staysPut = (from: number, at: number) => from >= 0 && (at === from || at === from + 1);

export interface DropSpot {
  line: Line;
  /** For the card at the pointer: "vor B2". */
  name: string;
  drop: () => void;
}

/**
 * Starts on the pointer down of what is dragged. `locate` says where it would land, null for nowhere. `area` is the box
 * that holds the places: it colours nothing under the pointer while dragging and scrolls at its sides.
 */
export function startDropDrag(
  e: ReactPointerEvent,
  {
    name,
    locate,
    area,
    lifted,
  }: {
    name: string;
    locate: (x: number, y: number) => DropSpot | null;
    area: () => HTMLElement | null;
    /** What goes, marked while it is dragged, when that is more than what was taken hold of (a column by its head). */
    lifted?: HTMLElement | null;
  },
) {
  if (e.button !== 0) return;
  const start = { x: e.clientX, y: e.clientY };
  const source = lifted ?? (e.currentTarget as HTMLElement);
  let moving = false;
  let spot: DropSpot | null = null;
  const line = document.createElement('div');
  line.dataset.dropLine = '';
  line.className = 'pointer-events-none fixed z-50 rounded-full bg-primary';
  const mark = (next: DropSpot | null) => {
    spot = next;
    if (next) {
      for (const [k, v] of Object.entries(next.line)) line.style.setProperty(k, `${v}px`);
      document.body.append(line);
    } else line.remove();
    dragOver(next?.name ?? null);
  };
  const move = (ev: PointerEvent) => {
    if (!moving && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
    const box = area();
    if (!moving) {
      moving = true;
      source.dataset.dragSource = '';
      dragStart({ name });
      box?.style.setProperty('pointer-events', 'none');
    }
    if (box) {
      const r = box.getBoundingClientRect();
      if (ev.clientX < r.left + 40) box.scrollLeft -= 16;
      else if (ev.clientX > r.right - 40) box.scrollLeft += 16;
    }
    mark(locate(ev.clientX, ev.clientY));
  };
  const end = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    if (!moving) return;
    const target = spot;
    mark(null);
    delete source.dataset.dragSource;
    area()?.style.removeProperty('pointer-events');
    dragEnd();
    // No click after dragging.
    const swallow = (c: Event) => c.stopPropagation();
    window.addEventListener('click', swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', swallow, true));
    if (target && ev.type === 'pointerup') target.drop();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
