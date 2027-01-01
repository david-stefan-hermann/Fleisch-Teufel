import { useCallback } from 'react';
import { useLeaveBlocker, type LeaveTarget } from '@/hooks/useLeaveGuard';
import { useTellDirty } from '@/lib/phoneWindow';

/**
 * Leaving an editor over a device draft (`useEditorDraft`): with changes the router waits for the answer of
 * `DiscardDialog` (spread `dialog` onto it), a new thing left without any input leaves nothing behind, and
 * the way through the search that adds a part keeps the draft, so it does not count as leaving.
 */
export function useDraftLeave({
  dirty,
  isNew,
  into,
  searches,
  stays,
  clear,
  save,
  onLeave,
}: {
  dirty: boolean;
  /** Nothing keeps the draft but its changes (a new thing, an entry being logged): untouched, it goes with the page. */
  isNew: boolean;
  /** The editor as the target of its search (`into` in the URL). */
  into?: string;
  /** Whether a path belongs to that search (a function outside the component). */
  searches?: (pathname: string) => boolean;
  /** Whether a navigation only changes the URL of this page (a function outside the component or from `useCallback`). */
  stays?: (next: LeaveTarget) => boolean;
  /** Drops the draft (from `useCallback`: the blocker is registered again when it changes). */
  clear: () => Promise<void>;
  /** Saves; false when that was not possible, then the page stays. */
  save: () => Promise<boolean>;
  /** Right before the page goes after "Verwerfen" or "Speichern" (closes its undo toasts). */
  onLeave: () => void;
}) {
  useTellDirty(dirty);
  const asks = useCallback(
    (next: LeaveTarget) => {
      const toSearch =
        into !== undefined && !!searches?.(next.pathname) && (next.search as { into?: string }).into === into;
      if (toSearch || stays?.(next)) return false;
      if (isNew && !dirty) void clear();
      return dirty;
    },
    [dirty, into, searches, stays, isNew, clear],
  );
  const { blocker, leave } = useLeaveBlocker(asks);
  return {
    /** Call right before the page navigates away by itself (saved, deleted): nothing is asked then. */
    leave,
    dialog: {
      open: blocker.status === 'blocked',
      onKeepEditing: () => blocker.reset?.(),
      onDiscard: async () => {
        await clear();
        onLeave();
        blocker.proceed?.();
      },
      onSave: async () => {
        if (await save()) {
          leave();
          onLeave();
          blocker.proceed?.();
        } else blocker.reset?.();
      },
    },
  };
}
