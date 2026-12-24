/**
 * Photos of meals, saved trainings, diary groups and shopping list entries on the device. A new photo is stored locally right away (works offline) and uploaded
 * by the sync engine before the records that reference it; other devices download a photo the first
 * time they show it and keep it in IndexedDB. Photos are immutable, a changed photo gets a new id.
 *
 * Free of `@/` aliases on purpose: the API test suite runs this against the real server.
 */
import { uuidv7 } from '@ft/shared';
import type { UserDb } from './dexie';

export interface LocalPhoto {
  id: string;
  /**
   * The image as bytes. Stored as ArrayBuffer rather than Blob: WebKit keeps IndexedDB Blobs as
   * files, and a Blob read before its record is written again (`uploaded` after the upload) can
   * no longer be read. Bytes are copied on every read.
   */
  bytes?: ArrayBuffer;
  /** MIME type of `bytes`. */
  type?: string;
  /** Legacy (before Dexie v4): the image as Blob. Still read, never written. */
  blob?: Blob;
  /** 0 = waiting for upload, 1 = on the server (IndexedDB cannot index booleans). */
  /** 0 waiting, 1 on the server, 2 refused for good (`PHOTO_REJECTED`). */
  uploaded: 0 | 1 | 2;
  createdAt: number;
}

/** The photo as an in-memory Blob (new or legacy form); null when the record holds no image. */
export function photoBlob(p: LocalPhoto): Blob | null {
  if (p.bytes) return new Blob([p.bytes], { type: p.type || 'image/jpeg' });
  return p.blob ?? null;
}

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

export class PhotoHttpError extends Error {
  constructor(public readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/**
 * Saves an image locally and queues it for upload; returns its id. Callers pass an image already
 * compressed with `compressImage` (`features/ai/image.ts`: a preset and at most 1080p); every
 * caller does: AI meal and AI diary group (the queue photo), the editors of a saved meal and a saved
 * training (`MealEditor`, `TrainingEditorPage` pick).
 */
export async function storePhoto(db: UserDb, blob: Blob): Promise<string> {
  return storePhotoBytes(db, await blob.arrayBuffer(), blob.type);
}

/**
 * `storePhoto` for bytes already read: awaits only IndexedDB, so it can run inside a transaction
 * (that includes `photos`), e.g. when a draft with new photos is saved.
 */
export async function storePhotoBytes(db: UserDb, bytes: ArrayBuffer, type: string): Promise<string> {
  const id = uuidv7();
  await db.photos.put({ id, bytes, type: type || 'image/jpeg', uploaded: 0, createdAt: Date.now() });
  return id;
}

/** Upload state of a device photo: 0 waiting, 1 on the server, 2 refused for good (never retried). */
export const PHOTO_REJECTED = 2;

export interface PhotoUploadResult {
  uploaded: number;
  /** First failure of this run (network, 5xx, 429, 401); the remaining photos were still tried. */
  error: Error | null;
}

/** The request was given up because nothing moved (the time limit of the sync engine). */
export const isTimeout = (e: unknown): boolean => e instanceof Error && e.name === 'TimeoutError';

/** For sorting waiting pictures: those that ran into the time limit before go behind the others. */
export const slowLast = (slow: ReadonlySet<string>, a: string, b: string): number =>
  Number(slow.has(a)) - Number(slow.has(b));

/**
 * Uploads all photos that are not on the server yet, one after the other in memory too. A failing upload
 * (network, 5xx, 429) does not stop the others and never blocks the record push: the first error is
 * returned for the status. Only one that ran into the time limit ends the run, the records wait behind it:
 * the rest is tried next time, before that one (`slow` remembers it).
 * A photo the server refuses for good (too large, not an image) is marked as rejected so it cannot
 * block the queue forever.
 */
export async function uploadPendingPhotos(
  db: UserDb,
  fetchFn: Fetch,
  slow: Set<string> = new Set(),
): Promise<PhotoUploadResult> {
  const waiting = await db.photos.where('uploaded').equals(0).primaryKeys();
  let uploaded = 0;
  let error: Error | null = null;
  for (const id of waiting.sort((a, b) => slowLast(slow, a, b))) {
    const p = await db.photos.get(id);
    if (p?.uploaded !== 0) continue;
    const body = p.bytes ?? p.blob;
    if (!body) {
      // Nothing to upload (should not happen); never let it block the queue.
      await db.photos.update(p.id, { uploaded: PHOTO_REJECTED });
      continue;
    }
    try {
      const res = await fetchFn(`/api/photos/${encodeURIComponent(p.id)}`, {
        method: 'PUT',
        headers: { 'content-type': p.type || p.blob?.type || 'image/jpeg' },
        body,
      });
      if (res.ok) {
        await db.photos.update(p.id, { uploaded: 1 });
        uploaded++;
      } else if (res.status === 413 || res.status === 415 || res.status === 400) {
        await db.photos.update(p.id, { uploaded: PHOTO_REJECTED });
      } else {
        throw new PhotoHttpError(res.status);
      }
    } catch (e) {
      error ??= e instanceof Error ? e : new Error(String(e));
      if (isTimeout(e)) {
        slow.add(p.id);
        break;
      }
      // The session is gone: every further upload would fail the same way.
      if (e instanceof PhotoHttpError && e.status === 401) break;
    }
  }
  return { uploaded, error };
}

/** A device photo must be this old before it may be pruned (a meal using it may still be on its way). */
export const LOCAL_PHOTO_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Removes photos that are on the server (or refused for good), older than the grace period and
 * referenced by no meal, no saved training, no diary entry and no training entry on this device (tombstones count, for the trash).
 * A shopping list photo counts while its record lives and for the grace period after its deletion, the same
 * rule as the server's `cleanupPhotos`.
 * Photos still waiting for upload are never touched. Returns the number removed.
 *
 * Works on keys: the pictures are far too big to read them all, only one nothing names is read, for its age.
 * It still goes through the whole diary, so the sync engine runs it once a day (`pruneDaily`).
 */
export async function pruneLocalPhotos(db: UserDb, now = Date.now()): Promise<number> {
  const tables = [
    db.photos,
    db.meals,
    db.exerciseTemplates,
    db.foodEntries,
    db.exerciseEntries,
    db.shoppingPhotos,
  ];
  return db.transaction('rw', tables, async () => {
    const uploaded = await db.photos.where('uploaded').above(0).primaryKeys();
    if (uploaded.length === 0) return 0;
    const used = new Set<string>();
    await db.meals.each((m) => m.photoId && used.add(m.photoId));
    await db.exerciseTemplates.each((t) => t.photoId && used.add(t.photoId));
    await db.foodEntries.each((e) => {
      if (e.photoId) used.add(e.photoId);
      for (const id of e.photoIds ?? []) used.add(id);
    });
    await db.exerciseEntries.each((e) => {
      for (const id of e.photoIds ?? []) used.add(id);
    });
    await db.shoppingPhotos.each((s) => {
      if (!s.deleted || s.updatedAt > now - LOCAL_PHOTO_GRACE_MS) used.add(s.photoId);
    });
    const gone: string[] = [];
    for (const id of uploaded) {
      if (used.has(id)) continue;
      const photo = await db.photos.get(id);
      if (photo && photo.createdAt < now - LOCAL_PHOTO_GRACE_MS) gone.push(id);
    }
    await db.photos.bulkDelete(gone);
    return gone.length;
  });
}

/** Number of photos the server refused for good (shown under "Daten & Sync"). */
export function countRejectedPhotos(db: UserDb): Promise<number> {
  return db.photos.where('uploaded').equals(PHOTO_REJECTED).count();
}

/** Returns the photo from the device, downloading it once if another device took it. */
export async function loadPhoto(db: UserDb, id: string, fetchFn: Fetch): Promise<Blob | null> {
  const local = await db.photos.get(id);
  const stored = local && photoBlob(local);
  if (stored) return stored;
  const res = await fetchFn(`/api/photos/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new PhotoHttpError(res.status);
  const type = res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg';
  const bytes = await res.arrayBuffer();
  await db.photos.put({ id, bytes, type, uploaded: 1, createdAt: Date.now() });
  return new Blob([bytes], { type });
}
