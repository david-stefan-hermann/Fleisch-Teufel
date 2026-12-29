import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { warmUpCamera } from '@/components/cameraWarmup';
import { usePhotoComing } from '@/hooks/useAfterPhoto';
import { keptPhotoIds, readDraftPhotos, type PhotoDraft } from '@/db/draftPhotos';

/** What the photo sheet's footer does: add to the draft, or (meal groups only) add and analyse. */
export type PhotoSheetMode = 'add' | 'analyse';

/**
 * The photos of a logged thing on its page (a meal group, a training package; drawn by `GroupPhotos`): the
 * ones it shows (`shown`) without those removed in the draft, then the ones added on the page, which wait
 * under `draftKey` until "Änderungen übernehmen" (blobs built once per read, stable keys by `at`).
 */
export function useGroupPhotos(draftKey: string, shown: readonly string[], draft: PhotoDraft) {
  const db = useDb();
  const added =
    useLiveQuery(
      async () =>
        (await readDraftPhotos(db, draftKey)).map((p) => ({
          at: p.at,
          blob: new Blob([p.bytes], { type: p.type }),
        })),
      [db, draftKey],
    ) ?? [];
  const stored = keptPhotoIds(shown, draft);
  const [sheet, setSheet] = useState<PhotoSheetMode | null>(null);
  return {
    draftKey,
    stored,
    added,
    /** Photos handed over by the sheet, not in the draft yet. */
    coming: usePhotoComing(draftKey),
    count: stored.length + added.length,
    sheet,
    openSheet: (mode: PhotoSheetMode = 'add') => {
      warmUpCamera();
      setSheet(mode);
    },
    closeSheet: () => setSheet(null),
  };
}

export type GroupPhotosState = ReturnType<typeof useGroupPhotos>;
