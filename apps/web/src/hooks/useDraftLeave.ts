import { useBlocker, type ShouldBlockFn } from '@tanstack/react-router';
import { useCallback, useRef } from 'react';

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
  clear,
  save,
  onLeave,
}: {
  dirty: boolean;
  isNew: boolean;
  /** The editor as the target of its search (`into` in the URL). */
  into?: string;
  /** Whether a path belongs to that search (a function outside the component). */
  searches?: (pathname: string) => boolean;
  /** Drops the draft (from `useCallback`: the blocker is registered again when it changes). */
  clear: () => Promise<void>;
  /** Saves; false when that was not possible, then the page stays. */
  save: () => Promise<boolean>;
  /** Right before the page goes after "Verwerfen" or "Speichern" (closes its undo toasts). */
  onLeave: () => void;
}) {
  // Set right before leaving after a save or delete: the record still shows the old state then.
  const leaving = useRef(false);
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    ({ next }) => {
      if (leaving.current) return false;
      const toSearch =
        into !== undefined && !!searches?.(next.pathname) && (next.search as { into?: string }).into === into;
      if (toSearch) return false;
      if (isNew && !dirty) void clear();
      return dirty;
    },
    [dirty, into, searches, isNew, clear],
  );
  const blocker = useBlocker({ shouldBlockFn, withResolver: true, enableBeforeUnload: false });
  const leave = useCallback(() => {
    leaving.current = true;
  }, []);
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
