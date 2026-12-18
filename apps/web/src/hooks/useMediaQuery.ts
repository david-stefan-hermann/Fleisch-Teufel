import { useCallback, useSyncExternalStore } from 'react';

/** Whether a media query matches, live (window resized, device turned); false where `matchMedia` is missing. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener('change', onChange);
      return () => list?.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => !!window.matchMedia?.(query).matches,
    () => false,
  );
}

/** The width from which the progress page offers the history view ("Großansicht"). */
export const WIDE_QUERY = '(min-width: 1024px)';
