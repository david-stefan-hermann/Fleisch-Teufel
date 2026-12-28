import { useBlocker, useRouter, type ShouldBlockFn } from '@tanstack/react-router';
import { useCallback, useRef } from 'react';
import { goBackOr } from '@/lib/history';

/** Where a navigation goes, as the blocker hands it over. */
export type LeaveTarget = Parameters<ShouldBlockFn>[0]['next'];

/**
 * Leaving guard of a form: leaving with changes is blocked (render `DiscardDialog` with `blocker`).
 * `close()` after a save or delete goes back to the page that opened the form (else `fallback`) without
 * asking. `keeps` (a module function) names a way out that brings the form's state back, so it is no leaving.
 */
export function useLeaveGuard(dirty: boolean, fallback: () => void, keeps?: (next: LeaveTarget) => boolean) {
  const router = useRouter();
  // Set right before leaving after a save or delete: the form still differs from the stored values then.
  const leaving = useRef(false);
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    ({ next }) => !leaving.current && dirty && !keeps?.(next),
    [dirty, keeps],
  );
  const blocker = useBlocker({ shouldBlockFn, withResolver: true, enableBeforeUnload: false });
  const close = () => {
    leaving.current = true;
    goBackOr(router.history, 1, fallback);
  };
  return { blocker, close };
}
