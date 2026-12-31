import { useBlocker, useRouter, type ShouldBlockFn } from '@tanstack/react-router';
import { useCallback, useRef } from 'react';
import { goBackOr } from '@/lib/history';
import { useTellDirty } from '@/lib/phoneWindow';

/** Where a navigation goes, as the blocker hands it over. */
export type LeaveTarget = Parameters<ShouldBlockFn>[0]['next'];

/**
 * The blocker below `useLeaveGuard` (forms), `useDraftLeave` (editors over a device draft) and the group and package
 * pages: `asks` (from `useCallback`) says whether
 * a navigation has to wait for the answer. `leave()` right before the page goes by itself (saved, deleted):
 * the form still differs from the stored values then, and nothing is asked. `idle`: `asks` would say no to everything, so
 * no blocker is registered (a computer waits for one before it shows the page of another width, `app/desktopPlace.ts`).
 */
export function useLeaveBlocker(asks: (next: LeaveTarget) => boolean, idle = false) {
  const leaving = useRef(false);
  const shouldBlockFn = useCallback<ShouldBlockFn>(({ next }) => !leaving.current && asks(next), [asks]);
  const blocker = useBlocker({
    shouldBlockFn,
    withResolver: true,
    enableBeforeUnload: false,
    disabled: idle,
  });
  const leave = useCallback(() => {
    leaving.current = true;
  }, []);
  return { blocker, leave };
}

/**
 * Leaving guard of a form: leaving with changes is blocked (render `DiscardDialog` with `blocker`).
 * `close()` after a save or delete goes back to the page that opened the form (else `fallback`) without
 * asking. `keeps` (a module function) names a way out that brings the form's state back, so it is no leaving.
 */
export function useLeaveGuard(dirty: boolean, fallback: () => void, keeps?: (next: LeaveTarget) => boolean) {
  const router = useRouter();
  useTellDirty(dirty);
  const { blocker, leave } = useLeaveBlocker(
    useCallback((next: LeaveTarget) => dirty && !keeps?.(next), [dirty, keeps]),
    !dirty,
  );
  const close = () => {
    leave();
    goBackOr(router.history, 1, fallback);
  };
  return { blocker, close };
}
