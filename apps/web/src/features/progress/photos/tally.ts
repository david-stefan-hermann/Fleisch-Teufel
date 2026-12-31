import type { ProgressPhoto } from '@ft/shared';
import { useEffect, useMemo, useRef } from 'react';
import { clearSessionPhotos, useUploadQueue } from './upload';

/**
 * „N von M gesichert“ of a list of all photos: those of this session and every one not on the server yet, plus the
 * files still being read. Leaving the page forgets the photos of this session once all of them are saved (a tap into
 * one photo and back keeps the count while uploads still run).
 */
export function useUploadTally(
  photos: readonly ProgressPhoto[] | undefined,
  saved: ReadonlyMap<string, boolean> | undefined,
) {
  const queue = useUploadQueue();
  const uploads = useMemo(() => {
    if (!photos || !saved) return undefined;
    const added = new Set(queue.added);
    return photos.filter((p) => added.has(p.id) || saved.get(p.id) === false);
  }, [photos, saved, queue.added]);
  const savedCount = uploads?.filter((p) => saved?.get(p.id)).length ?? 0;
  const total = (uploads?.length ?? 0) + queue.waiting;
  const sessionIds = useMemo(() => new Set(queue.added), [queue.added]);

  const allSaved = useRef(true);
  useEffect(() => {
    allSaved.current = queue.waiting === 0 && savedCount === (uploads?.length ?? 0);
  });
  useEffect(
    () => () => {
      if (allSaved.current) clearSessionPhotos();
    },
    [],
  );
  return { waiting: queue.waiting, savedCount, total, sessionIds };
}
