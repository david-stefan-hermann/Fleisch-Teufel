import { useBlocker } from '@tanstack/react-router';

/**
 * Back while something is chosen (`useSelection`) only ends the selection; the next time it leaves the page. Every way
 * back is the same: the head's arrow (pass the result as `Page onBack`), the browser's back and the swipe from the edge.
 * With nothing `chosen` back leaves at once.
 */
export function useSelectionBack(chosen: boolean, end: () => void): (() => void) | undefined {
  useBlocker({
    shouldBlockFn: ({ action }) => {
      if (action !== 'BACK') return false;
      end();
      return true;
    },
    disabled: !chosen,
    enableBeforeUnload: false,
  });
  return chosen ? end : undefined;
}
