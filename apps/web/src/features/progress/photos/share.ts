import { downloadName, type ProgressPhoto } from '@ft/shared';
import type { UserDb } from '@/db/dexie';
import { localFull, MediaHttpError, progressMediaPath } from '@/db/progressMedia';
import { OfflineError } from '@/lib/api';
import { writeExifDate } from '@/lib/exif';

/** The big image of a photo as a file named for downloads (`downloadName`), from the device or the server. */
export async function photoFile(db: UserDb, photo: ProgressPhoto): Promise<File> {
  let blob = await localFull(db, photo.mediaId);
  if (!blob) {
    let res: Response;
    try {
      res = await fetch(progressMediaPath(photo.mediaId), { credentials: 'same-origin' });
    } catch {
      throw new OfflineError();
    }
    if (!res.ok) throw new MediaHttpError(res.status);
    blob = await res.blob();
  }
  // The EXIF date follows the photo's time also after it was changed by hand.
  const bytes = writeExifDate(new Uint8Array(await blob.arrayBuffer()), photo.takenAt);
  return new File([bytes as BlobPart], downloadName(photo), { type: 'image/jpeg' });
}
