import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import type { StripPhoto } from '@/components/PhotoStrip';
import { readDraftPhotos, removeDraftPhoto } from '@/db/draftPhotos';
import { addShoppingDraftPhoto, shoppingDraftPhotosKey } from '@/db/shopping';
import { compressImage, IMAGE_PRESETS } from '@/features/ai/image';
import { attempt } from './actions';
import { showProblem } from './problem';

/**
 * The photos waiting in the field of a list, on the device until they are sent. Picked files are compressed and kept one
 * after the other, also those of a second pick: one decoded photo of a phone takes 50 to 200 MB. The ones still to be
 * read stand in the strip as `loading`; sending waits for them (`reading`).
 */
export function useWaitingPhotos(listId: string) {
  const db = useDb();
  const key = shoppingDraftPhotosKey(listId);
  const stored = useLiveQuery(() => readDraftPhotos(db, key), [db, key]);
  const [reading, setReading] = useState(0);
  const queue = useRef(Promise.resolve());

  const add = useCallback(
    (files: readonly File[]) => {
      setReading((n) => n + files.length);
      const read = async () => {
        let unreadable = 0;
        let left = files.length;
        for (const file of files) {
          const image = await compressImage(file, IMAGE_PRESETS.mealPhoto).catch(() => null);
          if (!image) unreadable++;
          // Not stored (the device is full): the others would not fit either.
          else if (
            !(await attempt(listId, async () => (await addShoppingDraftPhoto(db, listId, image), true)))
          )
            break;
          left--;
          setReading((n) => n - 1);
        }
        setReading((n) => n - left);
        if (unreadable > 0)
          showProblem(
            listId,
            unreadable === 1
              ? 'Ein Bild konnte nicht gelesen werden'
              : `${unreadable} Bilder konnten nicht gelesen werden`,
          );
      };
      queue.current = queue.current.then(read);
    },
    [db, listId],
  );
  const remove = useCallback(
    (photo: string) => void attempt(listId, () => removeDraftPhoto(db, key, Number(photo))),
    [db, key, listId],
  );

  const waiting = useMemo(
    (): StripPhoto[] =>
      (stored ?? []).map((p) => ({ key: String(p.at), blob: new Blob([p.bytes], { type: p.type }) })),
    [stored],
  );
  const photos = [
    ...waiting,
    ...Array.from({ length: reading }, (_, i): StripPhoto => ({ key: `reading-${i}`, loading: true })),
  ];
  return { photos, reading: reading > 0, add, remove };
}
