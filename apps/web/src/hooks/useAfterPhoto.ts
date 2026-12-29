import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { hasPhotoJob, onPhotoJobs, photoJobDone } from '@/db/photoJobs';

/** Whether a photo is on its way into the draft (`db/photoJobs.ts`): it counts as a change of the page already. */
export const usePhotoComing = (draftKey: string): boolean =>
  useSyncExternalStore(onPhotoJobs, () => hasPhotoJob(draftKey));

/**
 * `save` of a page whose draft takes photos: a tap while one is still on its way waits for it (the button is busy
 * as while saving, `useSubmitting`), then runs `save` of the newest render, so the photo and the edits made
 * meanwhile are in. Answers `refused` without saving when the photo failed (its error is said where it was
 * picked), the draft was dropped or the form is gone, and for a second call while one waits (the footer and the
 * leave dialog).
 */
export function useAfterPhoto<A extends unknown[], R>(
  draftKey: string,
  save: (...args: A) => Promise<R>,
  refused: R,
): (...args: A) => Promise<R> {
  const latest = useRef(save);
  const waiting = useRef(false);
  // Answered after the render that shows what the photo changed; false when the form went instead.
  const rendered = useRef<((here: boolean) => void) | null>(null);
  const mounted = useRef(true);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => {
    rendered.current?.(true);
    rendered.current = null;
  }, [turn]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      rendered.current?.(false);
      rendered.current = null;
    };
  }, []);

  return async (...args: A) => {
    if (waiting.current) return refused;
    // The `save` of the render that was tapped: `latest` follows it only after the paint.
    if (!hasPhotoJob(draftKey)) return save(...args);
    waiting.current = true;
    try {
      if (!(await photoJobDone(draftKey)) || !mounted.current) return refused;
      const here = await new Promise<boolean>((resolve) => {
        rendered.current = resolve;
        setTurn((n) => n + 1);
      });
      if (!here) return refused;
    } finally {
      waiting.current = false;
    }
    return latest.current(...args);
  };
}
