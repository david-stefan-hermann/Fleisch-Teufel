import { useEffect } from 'react';

/** Escape leaves the calendar like the head's arrow (unless a layer above the page took the key). */
export function useEscapeBack(goBack: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) goBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goBack]);
}
