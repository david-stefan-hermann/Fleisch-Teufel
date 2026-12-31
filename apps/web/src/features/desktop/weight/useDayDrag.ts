import { useRef, type PointerEvent } from 'react';

/**
 * The day pointer follows the mouse while the button is held, once per frame. The chart knows which day is under it: it
 * gets the same click as always at every spot. It takes no days after today, there the pointer stays on the last one
 * (`beyond`).
 */
export function useDayDrag(beyond: () => void) {
  const drag = useRef<{ x: number; frame: number; moved: boolean } | null>(null);
  const step = (box: HTMLElement) => {
    const d = drag.current;
    const svg = box.querySelector('svg:has([data-slot=chart-slider])');
    if (!d || !svg) return;
    d.frame = 0;
    const r = svg.getBoundingClientRect();
    const line = svg.querySelector('[stroke-dasharray="2 3"]')?.getBoundingClientRect().x;
    if (line !== undefined && d.x > line) return beyond();
    svg.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        clientX: Math.max(r.left + 1, Math.min(r.right - 1, d.x)),
        clientY: r.top + r.height / 2,
      }),
    );
  };
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button || !(e.target as Element).closest('svg:has([data-slot=chart-slider])')) return;
      drag.current = { x: e.clientX, frame: 0, moved: false };
      step(e.currentTarget);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || !(e.buttons & 1)) return;
      const box = e.currentTarget;
      if (!d.moved) box.setPointerCapture(e.pointerId);
      d.moved = true;
      d.x = e.clientX;
      d.frame ||= requestAnimationFrame(() => step(box));
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d) return;
      cancelAnimationFrame(d.frame);
      if (d.moved) step(e.currentTarget);
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
  };
}
