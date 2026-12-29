import { useCallback, useRef, useState } from 'react';

/**
 * The width of an own SVG chart in screen pixels, for its `viewBox`: one unit of the drawing is one pixel,
 * so lettering, strokes and areas to grab have their real size on every screen. `ref` goes on the box
 * around the chart (its content width counts); `initial` draws until it is measured.
 */
export function useChartWidth(initial: number) {
  const [width, setWidth] = useState(initial);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect();
    if (!el || typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(([entry]) => {
      // A box measured while it is hidden (the section closing) has no width: keep the last real one.
      const measured = entry ? Math.round(entry.contentRect.width) : 0;
      if (measured > 0) setWidth(measured);
    });
    observer.current.observe(el);
  }, []);
  return [width, ref] as const;
}
