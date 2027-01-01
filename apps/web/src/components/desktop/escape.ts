/**
 * What Esc does, in one place. Order: open menu, window, input in place, last the selection. Menus and windows (Radix),
 * phone pages, charts and `InlineName` consume the key themselves (`preventDefault`); only what is left arrives here,
 * and only the latest registration acts. No own `keydown` listener for Esc per page.
 */
import { useEffect, useRef } from 'react';

const stack: { current: () => void }[] = [];
if (typeof window !== 'undefined')
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
    const top = stack.at(-1);
    if (!top) return;
    e.preventDefault();
    top.current();
  });

/** While `active`, Esc calls `run`. A selection needs none of its own: `SelectionMenu` registers it. */
export function useEscape(active: boolean, run: () => void) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (!active) return;
    stack.push(latest);
    return () => void stack.splice(stack.indexOf(latest), 1);
  }, [active]);
}
