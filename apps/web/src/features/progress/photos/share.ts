import { downloadName, type ProgressPhoto } from '@ft/shared';
import type { UserDb } from '@/db/dexie';
import { localFull, MediaHttpError, progressMediaPath } from '@/db/progressMedia';
import { OfflineError } from '@/lib/api';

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
  return new File([blob], downloadName(photo), { type: 'image/jpeg' });
}
