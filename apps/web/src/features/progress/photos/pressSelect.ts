import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { pressHold } from '@/components/hold';

/**
 * Marking photos by pressing (the list on "Fotos"): a press held on a row (`data-photo`) calls
 * `onStart(id)`, which marks it and returns whether rows passed afterwards are marked or unmarked.
 * Moving on while still pressing marks every further row under the finger the same way (the page does
 * not scroll meanwhile). The click that ends the press is swallowed, so the row's link does not open.
 *
 * The press is the app's long press (`pressHold`, `components/hold.ts`: `LONG_PRESS_MS`, slop, no
 * context menu). The rows must stay the same elements while it runs (touch events keep going to the
 * first one).
 */
export function usePressSelect({
  onStart,
  onMark,
}: {
  onStart: (id: string) => boolean;
  onMark: (id: string, on: boolean) => void;
}) {
  const latest = useRef({ onStart, onMark });
  useEffect(() => {
    latest.current = { onStart, onMark };
  });
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (e: ReactPointerEvent) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-photo]');
    const id = row?.dataset.photo;
    if (!id) return;
    stop.current?.();
    let on = true;
    const seen = new Set<string>([id]);
    stop.current = pressHold(e, {
      onHold: () => {
        on = latest.current.onStart(id);
      },
      // Moving on while still pressing marks every further row under the finger the same way.
      onHeldMove: (ev) => {
        const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-photo]')
          ?.dataset.photo;
        if (hit && !seen.has(hit)) {
          seen.add(hit);
          latest.current.onMark(hit, on);
        }
      },
      // While marking, the finger must not scroll the page.
      holdScroll: true,
      onEnd: () => {
        stop.current = null;
      },
    });
  };

  return { onPointerDown };
}
