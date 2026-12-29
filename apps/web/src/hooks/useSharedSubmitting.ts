import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api';

/** What runs right now; null: nothing. */
type Running = { key: string } | null;

interface Guard {
  running: Running;
  listeners: Set<() => void>;
}

const guards = new WeakMap<object, Guard>();

function guardOf(scope: object): Guard {
  let guard = guards.get(scope);
  if (!guard) guards.set(scope, (guard = { running: null, listeners: new Set() }));
  return guard;
}

function set(guard: Guard, running: Running) {
  guard.running = running;
  for (const l of [...guard.listeners]) l();
}

/**
 * `useSubmitting` for actions that outlive their page (a restore of a backup): the lock hangs on the
 * running action, not on the page that started it. Every user of the same `scope` (the account's
 * database) shares it, so a page left and opened again is still busy, with the spinner on the same
 * button, until the action ended, with or without an error. It holds for this tab only.
 */
export function useSharedSubmitting(scope: object) {
  const guard = useMemo(() => guardOf(scope), [scope]);
  const subscribe = useCallback(
    (l: () => void) => {
      guard.listeners.add(l);
      return () => void guard.listeners.delete(l);
    },
    [guard],
  );
  const running = useSyncExternalStore(subscribe, () => guard.running);
  const run = useCallback(
    async (fn: () => Promise<unknown>, key: string): Promise<void> => {
      if (guard.running) return;
      set(guard, { key });
      try {
        await fn();
      } catch (e) {
        notify.error(errorMessage(e));
      } finally {
        set(guard, null);
      }
    },
    [guard],
  );
  return { busy: running !== null, active: running?.key ?? null, run };
}
