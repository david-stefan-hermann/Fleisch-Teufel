import { useEffect, useState } from 'react';

/**
 * True once `active` has stayed true for `ms` (design system, loading rule): a skeleton or busy line
 * for a server request shows only when the answer takes longer than 300 ms, so a fast answer never
 * flashes one. Reading from the device database shows nothing at all.
 */
export function useDelayed(active: boolean, ms = 300): boolean {
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setPassed(true), ms);
    return () => {
      clearTimeout(timer);
      setPassed(false);
    };
  }, [active, ms]);
  return active && passed;
}
