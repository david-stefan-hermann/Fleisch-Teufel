import { useCallback, useRef, useState } from 'react';

/**
 * The width of an own SVG chart in screen pixels, for its `viewBox`: one unit of the drawing is one pixel,
 * so lettering, strokes and areas to grab have their real size on every screen. `ref` goes on the box
 * around the chart (its content width counts) and measures it before the first paint; `initial` counts where
 * there is no width yet (hidden, no layout).
 */
export function useChartWidth(initial: number) {
  const [width, setWidth] = useState(initial);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    // A box measured while it is hidden (the section closing) has no width: keep the last real one.
    const take = (measured: number) => {
      if (measured > 0) setWidth(Math.round(measured));
    };
    // The observer reports only after a first frame at the wrong width and height.
    const { paddingLeft, paddingRight } = getComputedStyle(el);
    take(el.clientWidth - (parseFloat(paddingLeft) || 0) - (parseFloat(paddingRight) || 0));
    if (typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(([entry]) => take(entry?.contentRect.width ?? 0));
    observer.current.observe(el);
  }, []);
  return [width, ref] as const;
}
