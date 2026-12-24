/**
 * Images of progress photos on this device: the big image and the thumbnail of each photo, as bytes
 * with their upload state. Apart from `photos` (meal photos): `pruneLocalPhotos` drops everything there
 * that no meal names. The big image stays `LOCAL_FULL_KEEP_MS` after its upload (so a restored server
 * gets recent photos again from the phone), then only the thumbnail stays; big images of other
 * devices are never stored, the browser loads them from the server when needed.
 *
 * Free of `@/` aliases on purpose: the API test suite runs this against the real server.
 */
import type { UserDb } from './dexie';
import { isTimeout, slowLast } from './photos';

export interface LocalProgressMedia {
  id: string;
  /** The record it belongs to (thumb and full share it). */
  photoId: string;
  role: 'full' | 'thumb';
  /**
   * Bytes as ArrayBuffer (never a Blob, WebKit); removed from a big image `LOCAL_FULL_KEEP_MS` after
   * its upload (the row stays without bytes, still `uploaded: 1`).
   */
  bytes?: ArrayBuffer;
  type: string;
  /** 0 waiting, 1 on the server, 2 refused for good. */
  uploaded: 0 | 1 | 2;
  uploadedAt?: number;
  createdAt: number;
}

/** How long a big image stays on the device after its upload. */
export const LOCAL_FULL_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
/** Upload state: refused for good (too large, not a JPEG, storage full). */
export const MEDIA_REJECTED = 2;

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

export class MediaHttpError extends Error {
  constructor(public readonly status: number) {
    super(`HTTP ${status}`);
  }
}

export const progressMediaPath = (id: string) => `/api/progress-media/${encodeURIComponent(id)}`;

// ------------------------------------------------------------- what is being sent right now

let uploading: string | null = null;
const listeners = new Set<() => void>();

function setUploading(id: string | null) {
  if (uploading === id) return;
  uploading = id;
  for (const l of listeners) l();
}

/** Id of the medium on its way to the server right now (null: none). */
export const currentUpload = (): string | null => uploading;

/** Calls `listener` whenever `currentUpload()` changes (`useSyncExternalStore`). */
export function subscribeUploading(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** An upload answered `media_quota`: the storage of the account is full (`errorMessage` knows it). */
export class MediaQuotaError extends Error {
  constructor() {
    super('media_quota');
  }
}

const quotaListeners = new Set<(e: MediaQuotaError) => void>();

/** Calls `listener` when an upload hits the storage limit of the account (the app shows a toast). */
export function onMediaQuota(listener: (e: MediaQuotaError) => void): () => void {
  quotaListeners.add(listener);
  return () => quotaListeners.delete(listener);
}

export interface MediaUploadResult {
  uploaded: number;
  /** First failure of this run (network, 5xx, 429, 401); the remaining media were still tried. */
  error: Error | null;
}

/**
 * Uploads every medium not on the server yet, thumbnails before big images (other devices see
 * something early), oldest photos first. Errors like `uploadPendingPhotos`: 413/415/400 refuse for
 * good, 401 and the time limit stop (`slow` as there), anything else goes on with the next and is reported.
 */
export async function uploadPendingProgressMedia(
  db: UserDb,
  fetchFn: Fetch,
  slow: Set<string> = new Set(),
): Promise<MediaUploadResult> {
  const pending = (await db.progressMedia.where('uploaded').equals(0).toArray()).sort(
    (a, b) =>
      slowLast(slow, a.id, b.id) ||
      (a.role === b.role ? 0 : a.role === 'thumb' ? -1 : 1) ||
      a.createdAt - b.createdAt ||
      a.id.localeCompare(b.id),
  );
  let uploaded = 0;
  let error: Error | null = null;
  try {
    for (const m of pending) {
      if (!m.bytes) {
        await db.progressMedia.update(m.id, { uploaded: MEDIA_REJECTED });
        continue;
      }
      setUploading(m.id);
      try {
        const res = await fetchFn(progressMediaPath(m.id), {
          method: 'PUT',
          headers: { 'content-type': m.type || 'image/jpeg' },
          body: m.bytes,
        });
        if (res.ok) {
          await db.progressMedia.update(m.id, { uploaded: 1, uploadedAt: Date.now() });
          uploaded++;
        } else if (res.status === 413 || res.status === 415 || res.status === 400) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          await db.progressMedia.update(m.id, { uploaded: MEDIA_REJECTED });
          if (body?.error === 'media_quota') {
            const quota = new MediaQuotaError();
            for (const l of quotaListeners) l(quota);
          }
        } else {
          throw new MediaHttpError(res.status);
        }
      } catch (e) {
        error ??= e instanceof Error ? e : new Error(String(e));
        if (isTimeout(e)) {
          slow.add(m.id);
          break;
        }
        if (e instanceof MediaHttpError && e.status === 401) break;
      }
    }
  } finally {
    setUploading(null);
  }
  return { uploaded, error };
}

/**
 * Removes every medium of a photo removed from the trash for good or no longer on this device; one still
 * waiting for its upload only with a photo removed for good. Works on keys, so it can run after every sync.
 * Returns the number removed.
 */
export async function dropPurgedMedia(db: UserDb): Promise<number> {
  return db.transaction('rw', [db.progressMedia, db.progressPhotos], async () => {
    if ((await db.progressMedia.count()) === 0) return 0;
    const photos = new Map((await db.progressPhotos.toArray()).map((p) => [p.id, p]));
    const waiting = new Set(await db.progressMedia.where('uploaded').equals(0).primaryKeys());
    const gone: string[] = [];
    for (const photoId of (await db.progressMedia.orderBy('photoId').uniqueKeys()) as string[]) {
      const photo = photos.get(photoId);
      if (photo && photo.purgedAt == null) continue;
      const media = await db.progressMedia.where('photoId').equals(photoId).primaryKeys();
      gone.push(...(photo ? media : media.filter((id) => !waiting.has(id))));
    }
    await db.progressMedia.bulkDelete(gone);
    return gone.length;
  });
}

/**
 * Drops the bytes of big images that are on the server since `LOCAL_FULL_KEEP_MS` (the row stays, the
 * thumbnail always). Has to look at the big images themselves, one by one: the sync engine runs it once a
 * day (`pruneDaily`). Media still waiting are never touched. Returns the number changed.
 */
export async function dropSentFulls(db: UserDb, now = Date.now()): Promise<number> {
  return db.transaction('rw', [db.progressMedia, db.progressPhotos], async () => {
    const sent = await db.progressMedia.where('uploaded').equals(1).primaryKeys();
    if (sent.length === 0) return 0;
    const thumbs = new Set((await db.progressPhotos.toArray()).map((p) => p.thumbId));
    let changed = 0;
    for (const id of sent) {
      if (thumbs.has(id)) continue;
      const m = await db.progressMedia.get(id);
      if (m?.role !== 'full' || !m.bytes || m.uploadedAt === undefined) continue;
      if (m.uploadedAt >= now - LOCAL_FULL_KEEP_MS) continue;
      await db.progressMedia.update(id, { bytes: undefined });
      changed++;
    }
    return changed;
  });
}

/** Both kinds of cleaning at once. Returns the number of media changed. */
export async function pruneProgressMedia(db: UserDb, now = Date.now()): Promise<number> {
  return (await dropPurgedMedia(db)) + (await dropSentFulls(db, now));
}

/** The bytes of a medium, from the device or, for a thumbnail, fetched once and kept. */
export async function loadProgressThumb(
  db: UserDb,
  photoId: string,
  id: string,
  fetchFn: Fetch,
): Promise<Blob | null> {
  const local = await db.progressMedia.get(id);
  if (local?.bytes) return new Blob([local.bytes], { type: local.type || 'image/jpeg' });
  const res = await fetchFn(progressMediaPath(id));
  if (res.status === 404) return null;
  if (!res.ok) throw new MediaHttpError(res.status);
  const type = res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg';
  const bytes = await res.arrayBuffer();
  await db.progressMedia.put({ id, photoId, role: 'thumb', bytes, type, uploaded: 1, createdAt: Date.now() });
  return new Blob([bytes], { type });
}

/** The big image if this device still has its bytes. */
export async function localFull(db: UserDb, id: string): Promise<Blob | null> {
  const m = await db.progressMedia.get(id);
  return m?.bytes ? new Blob([m.bytes], { type: m.type || 'image/jpeg' }) : null;
}

/** Number of media the server refused for good (shown under "Daten & Sync" like photos). */
export function countRejectedMedia(db: UserDb): Promise<number> {
  return db.progressMedia.where('uploaded').equals(MEDIA_REJECTED).count();
}
