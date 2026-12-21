import { MAX_ANALYSIS_PHOTOS } from '@ft/shared';
import type { ReactNode } from 'react';
import { useDb } from '@/app/session';
import { IconCamera } from '@/components/icons';
import { PhotoCaptureSheet } from '@/components/PhotoCaptureSheet';
import { PhotoStrip } from '@/components/PhotoStrip';
import { DashedAddButton } from '@/components/tappable';
import { addDraftPhotos, removeDraftPhoto } from '@/db/draftPhotos';
import { IMAGE_PRESETS } from '@/features/ai/image';
import type { GroupPhotosState } from './useGroupPhotos';

/**
 * The photo area of a logged thing's page, the same for a meal group (`DiaryGroupPage`) and a training
 * package (`DiaryTrainingPage`): the photos with X and "+", without one the dashed "Foto aufnehmen oder
 * wählen", and the photo sheet. New photos join the draft at once, a removed stored one goes through
 * `onRemoveStored` into the page's draft; nothing is stored before "Änderungen übernehmen".
 */
export function GroupPhotos({
  photos,
  name,
  onRemoveStored,
  busy = false,
  overlay,
  onAnalyse,
}: {
  photos: GroupPhotosState;
  /** The name of the group, for the alt text. */
  name: string;
  onRemoveStored: (photoId: string) => void;
  /** Locks adding and removing (analysis running), with `overlay` over the large photo. */
  busy?: boolean;
  overlay?: ReactNode;
  /** The photos just taken for "Analysieren" (they join the draft too). */
  onAnalyse?: (taken: readonly Blob[]) => void;
}) {
  const db = useDb();
  const { draftKey, stored, added, count, sheet } = photos;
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
            addLabel="Foto aufnehmen oder wählen"
            onAdd={() => photos.openSheet()}
            onRemove={(key) => {
              const at = added.find((p) => key === `${draftKey}:${p.at}`)?.at;
              if (at !== undefined) void removeDraftPhoto(db, draftKey, at);
              else onRemoveStored(key);
            }}
          >
            {overlay}
          </PhotoStrip>
        </div>
      ) : (
        <DashedAddButton
          className="mb-4"
          icon={<IconCamera className="size-4 shrink-0" aria-hidden />}
          onClick={() => photos.openSheet()}
        >
          Foto aufnehmen oder wählen
        </DashedAddButton>
      )}
      {sheet && (
        <PhotoCaptureSheet
          title="Foto aufnehmen oder wählen"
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
            void addDraftPhotos(db, draftKey, blobs);
            if (sheet === 'analyse') onAnalyse?.(blobs);
          }}
          onClose={photos.closeSheet}
        />
      )}
    </>
  );
}
