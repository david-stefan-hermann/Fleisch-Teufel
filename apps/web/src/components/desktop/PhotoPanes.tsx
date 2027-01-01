import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PhotoPaneBox {
  width: number;
  height: number;
}
export interface PhotoPane {
  key: string;
  /** The photo; it gets the room of its half. */
  photo: (box: PhotoPaneBox) => ReactNode;
  /** Stays on the pane and does not scroll with the photo: letter, arrows. */
  overlay?: ReactNode;
  props?: Omit<ComponentProps<'div'>, 'children' | 'className' | 'ref'>;
}
const GAP = 16;

/** The size of a box, without its content measuring along. */
function useBox() {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<PhotoPaneBox | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, box] as const;
}

/**
 * The room for big photos: one pane, or two of equal size side by side. The panes never change their size. What is
 * bigger scrolls inside only, by wheel, bars or by dragging the photo, both halves together; scaling keeps the middle
 * in the middle. `scale` says that the size of the photos changed.
 */
export function PhotoPanes({ scale, panes }: { scale: number; panes: readonly PhotoPane[] }) {
  const [outer, box] = useBox();
  const count = panes.length;
  /** The point in the middle as a share, remembered while scrolling. */
  const middle = useRef({ x: 0.5, y: 0.5 });
  const all = () => [...outer.current!.querySelectorAll<HTMLElement>('[data-photo-area]')];
  const center = (el: HTMLElement) => {
    const x = Math.round(middle.current.x * el.scrollWidth - el.clientWidth / 2);
    const y = Math.round(middle.current.y * el.scrollHeight - el.clientHeight / 2);
    if (Math.abs(el.scrollLeft - x) > 1) el.scrollLeft = x;
    if (Math.abs(el.scrollTop - y) > 1) el.scrollTop = y;
  };
  useLayoutEffect(() => {
    for (const el of outer.current!.querySelectorAll<HTMLElement>('[data-photo-area]')) center(el);
  }, [scale, box, count, outer]);
  const lead = useRef<HTMLElement | null>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const pane = box && { width: Math.floor((box.width - GAP * (count - 1)) / count), height: box.height };
  return (
    <div ref={outer} className="relative mx-4 min-h-32 flex-1">
      <div className="absolute inset-0 flex gap-4">
        {pane &&
          panes.map(({ key, photo, overlay, props }) => (
            <div
              key={key}
              data-photo-stage={key}
              {...props}
              className="relative h-full shrink-0 overflow-hidden rounded-lg bg-muted/60"
              style={{ width: pane.width }}
            >
              <div
                data-photo-area=""
                className={cn('absolute inset-0 flex overflow-auto overscroll-contain')}
                onPointerEnter={(e) => (lead.current = e.currentTarget)}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  // Only the half under the mouse leads, the other follows.
                  if (lead.current && lead.current !== el) return;
                  middle.current = {
                    x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
                    y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
                  };
                  for (const other of all()) if (other !== el) center(other);
                }}
                onDragStart={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  const el = e.currentTarget;
                  if (e.button || e.pointerType === 'touch') return;
                  if ((e.target as Element).closest('[data-no-pan]')) return;
                  drag.current = {
                    x: e.clientX,
                    y: e.clientY,
                    left: el.scrollLeft,
                    top: el.scrollTop,
                    moved: false,
                  };
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d || !(e.buttons & 1)) return;
                  const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
                  if (!d.moved && Math.hypot(dx, dy) < 5) return;
                  d.moved = true;
                  e.currentTarget.scrollTo({ left: d.left - dx, top: d.top - dy });
                }}
                onClickCapture={(e) => {
                  // The end of a drag is no click.
                  if (drag.current?.moved) e.stopPropagation();
                  drag.current = null;
                }}
              >
                <div className="m-auto">{photo(pane)}</div>
              </div>
              {overlay}
            </div>
          ))}
      </div>
    </div>
  );
}
