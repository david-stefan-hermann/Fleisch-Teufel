import { useCallback, useEffect, useRef } from 'react';
import { errorMessage } from '@/lib/api';
import { notify } from '@/lib/notify';

/**
 * The way back after the X of a photo, the same wherever a photo leaves something not saved yet (a logged
 * meal group or training package, the editors of saved things, the photos before an analysis, the AI review):
 * the page takes the photo away and calls `removed(putBack)`; the toast "Foto entfernt" with "Rückgängig" runs
 * `putBack`, which returns it to its old place.
 *
 * The undo lives as long as the form, like the one of an ingredient (`useRemoveWithUndo`): unmounting closes
 * the toasts, and the page calls `dismiss()` before it saves, discards, deletes or analyses, so a photo never
 * comes back into a draft that is gone. `full`: there is no room for another photo, the toasts close too.
 */
export function usePhotoUndo(full = false) {
  const toasts = useRef(new Set<string | number>());
  const mounted = useRef(true);
  const dismiss = useCallback(() => {
    for (const t of toasts.current) notify.dismiss(t);
    toasts.current.clear();
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      dismiss();
    };
  }, [dismiss]);
  useEffect(() => {
    if (full) dismiss();
  }, [full, dismiss]);

  const removed = useCallback((putBack: () => void | Promise<void>) => {
    if (!mounted.current) return;
    const id = notify.undo('Foto entfernt', () => {
      // Closed meanwhile (a tap on the toast while it fades out): nothing to go back into.
      if (!toasts.current.delete(id)) return;
      void (async () => {
        try {
          await putBack();
        } catch (e) {
          notify.error(errorMessage(e));
        }
      })();
    });
    toasts.current.add(id);
  }, []);

  return { removed, dismiss };
}

export type PhotoUndo = ReturnType<typeof usePhotoUndo>;
