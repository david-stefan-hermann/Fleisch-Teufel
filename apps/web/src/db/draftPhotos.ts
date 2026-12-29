/**
 * The photos in the draft of a logged thing (a meal group, `groupDraft.ts`; a training package,
 * `trainingGroupDraft.ts`): one store and one rule for both pages. A photo added on the page waits as bytes
 * plus type (never a Blob, see `docs/data-layer.md`) under its own `kv` key, because the draft itself is
 * rewritten on every keystroke; only saving puts it into `photos` (which queues the upload). So a dropped
 * draft leaves nothing behind. A stored photo removed on the page waits as its id in the draft.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import { madeAfter } from '@ft/shared';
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

/**
 * Adds photos (already compressed) to the draft; saved with it. `wanted` false after reading them: the draft was
 * dropped meanwhile (`photoJobs.ts`).
 */
export async function addDraftPhotos(
  db: UserDb,
  key: string,
  images: readonly Blob[],
  wanted: () => boolean = () => true,
): Promise<void> {
  const read = await Promise.all(images.map(readImage));
  if (!wanted()) return;
  await db.transaction('rw', db.kv, () => appendDraftPhotos(db, key, read));
}

export type ImageBytes = Pick<DraftPhoto, 'bytes' | 'type'>;

/** The bytes of an image, read before a transaction: that would close while waiting for `arrayBuffer()`. */
export const readImage = async (image: Blob): Promise<ImageBytes> => ({
  bytes: await image.arrayBuffer(),
  type: image.type || 'image/jpeg',
});

/** Puts images behind those of the draft, each with an `at` of its own; runs in the caller's transaction on `kv`. */
export async function appendDraftPhotos(
  db: UserDb,
  key: string,
  images: readonly ImageBytes[],
): Promise<void> {
  const before = await readDraftPhotos(db, key);
  const at = Math.max(Date.now(), (before.at(-1)?.at ?? 0) + 1);
  await db.kv.put({ key, value: [...before, ...images.map((image, i) => ({ ...image, at: at + i }))] });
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

/**
 * The stored photo of a logged thing that „„…“ aktualisieren“ gives its saved meal or training, null without
 * one: the last of `ids` (added photos stand behind), when a person added it to the logged thing and the saved
 * one has nothing newer. Both follow from the times in the ids: a photo the thing was logged with is older than
 * its group (`groupId`), or than a saved thing made from it. So a saved thing that got another photo since is
 * no change of the logged one, and after the update nothing is left to take over. A photo still waiting in the
 * draft always counts; the caller knows it before it has an id.
 */
export function addedPhotoId(
  ids: readonly string[],
  groupId: string,
  saved: { id: string; photoId?: string | null },
): string | null {
  const last = ids.at(-1);
  if (!last || last === saved.photoId) return null;
  const older = [groupId, saved.id, saved.photoId].filter((id) => !!id) as string[];
  return older.every((id) => madeAfter(last, id)) ? last : null;
}
