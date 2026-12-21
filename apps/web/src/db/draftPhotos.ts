/**
 * The photos in the draft of a logged thing (a meal group, `groupDraft.ts`; a training package,
 * `trainingGroupDraft.ts`): one store and one rule for both pages. A photo added on the page waits as bytes
 * plus type (never a Blob, see `docs/data-layer.md`) under its own `kv` key, because the draft itself is
 * rewritten on every keystroke; only saving puts it into `photos` (which queues the upload). So a dropped
 * draft leaves nothing behind. A stored photo removed on the page waits as its id in the draft.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import type { UserDb } from './dexie';
import { storePhotoBytes } from './photos';

export interface DraftPhoto {
  bytes: ArrayBuffer;
  type: string;
  /** When it was added; its identity (removing, keys in the photo strip). */
  at: number;
}

/** What a draft holds about the photos the logged thing shows. */
export interface PhotoDraft {
  /**
   * Shown photos removed on the page (the photo itself stays until the server cleanup); missing in a draft
   * without a removal and in one of an older app version.
   */
  removedPhotoIds?: string[];
}

/** The photos added to the draft, in order. */
export async function readDraftPhotos(db: UserDb, key: string): Promise<DraftPhoto[]> {
  const row = await db.kv.get(key);
  return (row?.value as DraftPhoto[] | undefined) ?? [];
}

/** Adds photos (already compressed) to the draft; saved with it. */
export async function addDraftPhotos(db: UserDb, key: string, images: readonly Blob[]): Promise<void> {
  // Read before the transaction: it would close while waiting for `arrayBuffer()`.
  const at = Date.now();
  const added = await Promise.all(
    images.map(async (b, i) => ({ bytes: await b.arrayBuffer(), type: b.type || 'image/jpeg', at: at + i })),
  );
  await db.transaction('rw', db.kv, async () => {
    await db.kv.put({ key, value: [...(await readDraftPhotos(db, key)), ...added] });
  });
}

export async function removeDraftPhoto(db: UserDb, key: string, at: number): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const left = (await readDraftPhotos(db, key)).filter((p) => p.at !== at);
    if (left.length) await db.kv.put({ key, value: left });
    else await db.kv.delete(key);
  });
}

/** The photos of `shown` (what the logged thing shows) the draft keeps. */
export function keptPhotoIds(shown: readonly string[], draft: PhotoDraft): string[] {
  const removed = new Set(draft.removedPhotoIds);
  return shown.filter((id) => !removed.has(id));
}

/** Whether the draft changes the photos: one of `shown` removed, or new ones added. */
export const photosEdited = (
  shown: readonly string[],
  draft: PhotoDraft,
  added: readonly DraftPhoto[] = [],
): boolean => added.length > 0 || keptPhotoIds(shown, draft).length < shown.length;

/**
 * The photo list saving the draft writes: the kept ones, then the added ones, stored now (runs inside the
 * caller's transaction, which needs `photos`). None left is an empty list: the logged thing stays without
 * a photo (`groupPicture`).
 */
export async function storeDraftedPhotos(
  db: UserDb,
  shown: readonly string[],
  draft: PhotoDraft,
  added: readonly DraftPhoto[],
): Promise<string[]> {
  const ids = keptPhotoIds(shown, draft);
  for (const p of added) ids.push(await storePhotoBytes(db, p.bytes, p.type));
  return ids;
}
