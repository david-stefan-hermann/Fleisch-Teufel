import { useCallback, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api';

/**
 * Guards a submit handler against a second tap while the first one still runs (a double tap on
 * "eintragen" used to write two entries): `run(fn)` ignores calls while busy, `busy` disables the
 * button. A failure (storage full, invalid record) ends in a toast instead of an unhandled rejection.
 * The ref decides (two taps in one frame see the same render), the state renders.
 *
 * Several buttons on one guard (a footer "Speichern" and a trash in the head): each passes its own
 * key, `run(fn, 'delete')`, and only the pressed one shows the spinner, `busy={active === 'delete'}`;
 * the others take `disabled={busy}` (design system, "Busy buttons").
 */
export function useSubmitting() {
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const running = useRef(false);
  const run = useCallback(async <T>(fn: () => Promise<T>, key?: string): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    setActive(key ?? null);
    try {
      return await fn();
    } catch (e) {
      notify.error(errorMessage(e));
      return undefined;
    } finally {
      running.current = false;
      setBusy(false);
      setActive(null);
    }
  }, []);
  return { busy, run, active };
}
