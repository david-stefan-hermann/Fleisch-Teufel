import { useCallback, useRef } from 'react';
import { errorMessage } from '@/lib/api';
import { notify } from '@/lib/notify';

/**
 * Runs what applies at once (a choice, a field that is left) one after the other: unlike `useSubmitting`, which ignores a
 * second tap, nothing is dropped. A failure ends in a toast and the next one runs; it answers undefined then.
 */
export function useInTurn() {
  const last = useRef<Promise<unknown>>(Promise.resolve());
  return useCallback(<T>(fn: () => Promise<T>): Promise<T | undefined> => {
    const mine = last.current.then(fn).catch((e: unknown) => {
      notify.error(errorMessage(e));
      return undefined;
    });
    last.current = mine;
    return mine;
  }, []);
}
