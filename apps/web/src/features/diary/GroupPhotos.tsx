import { MAX_ANALYSIS_PHOTOS } from '@ft/shared';
import { useEffect, useRef, type ReactNode } from 'react';
import { useDb } from '@/app/session';
import { FileDrop } from '@/components/FileDrop';
import { IconCamera, IconLibrary } from '@/components/icons';
import { PhotoCaptureSheet } from '@/components/PhotoCaptureSheet';
import { PhotoStrip } from '@/components/PhotoStrip';
import { DashedAddButton } from '@/components/tappable';
import type { UserDb } from '@/db/dexie';
import {
  addDraftPhotos,
  readDraftPhotos,
  readImage,
  removeDraftPhoto,
  type DraftPhoto,
} from '@/db/draftPhotos';
import { runPhotoJob } from '@/db/photoJobs';
import { IMAGE_PRESETS } from '@/features/ai/image';
import type { PhotoUndo } from '@/hooks/usePhotoUndo';
import { errorMessage } from '@/lib/api';
import { useHasCamera } from '@/hooks/useHasCamera';
import { notify } from '@/lib/notify';
import type { GroupPhotosState } from './useGroupPhotos';

/** Puts a removed new photo back among those of the draft, at its place (they stand in the order of `at`). */
async function restoreDraftPhoto(db: UserDb, key: string, photo: DraftPhoto): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const others = (await readDraftPhotos(db, key)).filter((p) => p.at !== photo.at);
    await db.kv.put({ key, value: [...others, photo].sort((a, b) => a.at - b.at) });
  });
}

/**
 * The photo area of a logged thing's page, the same for a meal group (`DiaryGroupPage`) and a training
 * package (`DiaryTrainingPage`): the photos with X and "+", without one the dashed "Foto aufnehmen oder
 * wählen", and the photo sheet. New photos join the draft at once, a removed stored one goes through
 * `onRemoveStored` into the page's draft, both with "Rückgängig" (`undo`); nothing is stored before "Änderungen übernehmen".
 */
export function GroupPhotos({
  photos,
  name,
  onRemoveStored,
  onRestoreStored,
  undo,
  busy = false,
  overlay,
  onAnalyse,
}: {
  photos: GroupPhotosState;
  /** The name of the group, for the alt text. */
  name: string;
  onRemoveStored: (photoId: string) => void;
  /** Takes `onRemoveStored` back. */
  onRestoreStored: (photoId: string) => void;
  /** The page's `usePhotoUndo`: it closes the toasts before it saves, discards, deletes or analyses. */
  undo: PhotoUndo;
  /** Locks adding and removing (analysis running), with `overlay` over the large photo. */
  busy?: boolean;
  overlay?: ReactNode;
  /** The photos just taken for "Analysieren" (they join the draft too). */
  onAnalyse?: (taken: readonly Blob[]) => void;
}) {
  const db = useDb();
  const hasCamera = useHasCamera();
  const addLabel = hasCamera ? 'Foto aufnehmen oder wählen' : 'Aus Mediathek';
  const AddIcon = hasCamera ? IconCamera : IconLibrary;
  const { draftKey, stored, added, count, sheet } = photos;
  // The page's draft of the newest render, for an undo that comes after further edits.
  const latest = useRef(onRestoreStored);
  useEffect(() => {
    latest.current = onRestoreStored;
  });
  function remove(key: string) {
    const photo = added.find((p) => key === `${draftKey}:${p.at}`);
    if (!photo) {
      onRemoveStored(key);
      undo.removed(() => latest.current(key));
      return;
    }
    void removeDraftPhoto(db, draftKey, photo.at);
    undo.removed(async () =>
      restoreDraftPhoto(db, draftKey, { ...(await readImage(photo.blob)), at: photo.at }),
    );
  }
  return (
    <>
      {count > 0 ? (
        <div className="mb-4">
          <PhotoStrip
            photos={[
              // Every photo the group shows has the X, the saved thing's standing in too.
              ...stored.map((id) => ({ key: id, photoId: id, removable: true })),
              ...added.map((p) => ({
                key: `${draftKey}:${p.at}`,
                blob: p.blob,
                badge: 'Neu',
                removable: true,
              })),
            ]}
            alt={`Foto von ${name}`}
            max={MAX_ANALYSIS_PHOTOS}
            busy={busy}
            addLabel={addLabel}
            onAdd={() => photos.openSheet()}
            onRemove={remove}
          >
            {overlay}
          </PhotoStrip>
        </div>
      ) : (
        <>
          <FileDrop multiple opens={() => photos.openSheet()} />
          <DashedAddButton
            className="mb-4"
            icon={<AddIcon className="size-4 shrink-0" aria-hidden />}
            onClick={() => photos.openSheet()}
          >
            {addLabel}
          </DashedAddButton>
        </>
      )}
      {sheet && (
        <PhotoCaptureSheet
          title={addLabel}
          max={MAX_ANALYSIS_PHOTOS - count}
          preset={IMAGE_PRESETS.analysis}
          // "Analysieren" takes the camera flow's word, adding the editor's.
          footerLabel={(n) => {
            const word = sheet === 'analyse' ? 'Analysieren' : 'Hinzufügen';
            return n === 0 ? word : `${word} (${n} ${n === 1 ? 'Foto' : 'Fotos'})`;
          }}
          hint={`Bis zu ${MAX_ANALYSIS_PHOTOS} Fotos insgesamt`}
          onSubmit={(blobs) => {
            photos.closeSheet();
            // The photos join the draft (stored with "Änderungen übernehmen"), the analysis looks at them.
            void runPhotoJob(draftKey, (wanted) => addDraftPhotos(db, draftKey, blobs, wanted)).catch((e) =>
              notify.error(errorMessage(e)),
            );
            if (sheet === 'analyse') onAnalyse?.(blobs);
          }}
          onClose={photos.closeSheet}
        />
      )}
    </>
  );
}
