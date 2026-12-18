/**
 * Writing progress photos and the list of poses. A photo is one synced record (`progressPhotos`) and
 * two device media (`progressMedia`, big image and thumbnail) that the sync engine uploads before the
 * record. Poses are names: the list in the settings only decides what is offered, photos keep theirs.
 *
 * Free of `@/` aliases on purpose (the API test suite imports the db layer).
 */
import {
  dateOfTakenAt,
  hasPose,
  MAX_POSES,
  posesOf,
  samePose,
  SETTINGS_ID,
  uuidv7,
  type ISODate,
  type ProgressPhoto,
} from '@ft/shared';
import type { UserDb } from './dexie';
import { DEFAULT_SETTINGS, saveSettings } from './settings';
import { deleteRecord, patchRecord, restoreRecord, saveRecord } from './write';

export interface NewProgressPhoto {
  full: ArrayBuffer;
  thumb: ArrayBuffer;
  type?: string;
  width: number;
  height: number;
  takenAt: string;
  takenAtSource: 'exif' | 'file' | 'manual';
  dayStartHour: number | null;
  pose?: string | null;
}

/** Stores a photo with its two media in one transaction; returns the record's id. */
export async function addProgressPhoto(db: UserDb, input: NewProgressPhoto): Promise<string> {
  const id = uuidv7();
  const mediaId = uuidv7();
  const thumbId = uuidv7();
  const type = input.type ?? 'image/jpeg';
  const now = Date.now();
  await db.transaction('rw', [db.progressPhotos, db.progressMedia, db.outbox], async () => {
    await db.progressMedia.bulkPut([
      { id: thumbId, photoId: id, role: 'thumb', bytes: input.thumb, type, uploaded: 0, createdAt: now },
      { id: mediaId, photoId: id, role: 'full', bytes: input.full, type, uploaded: 0, createdAt: now },
    ]);
    await saveRecord(db, 'progressPhotos', {
      id,
      takenAt: input.takenAt,
      date: dateOfTakenAt(input.takenAt, input.dayStartHour),
      takenAtSource: input.takenAtSource,
      pose: input.pose ?? null,
      mediaId,
      thumbId,
      width: input.width,
      height: input.height,
      bytes: input.full.byteLength,
    });
  });
  return id;
}

/**
 * Day and time set by hand (the time dialog): the day is free, it need not match the clock. `source`
 * only for an undo that puts the old values back.
 */
export async function setPhotoTime(
  db: UserDb,
  id: string,
  at: { date: ISODate; takenAt: string; takenAtSource?: ProgressPhoto['takenAtSource'] },
) {
  await patchRecord(db, 'progressPhotos', id, {
    date: at.date,
    takenAt: at.takenAt,
    takenAtSource: at.takenAtSource ?? 'manual',
  });
}

/** One photo's day and time as stored, for the undo of `setPhotosTime`. */
export type PhotoTime = Pick<ProgressPhoto, 'id' | 'date' | 'takenAt' | 'takenAtSource'>;

/**
 * Day and time for several photos in one transaction (the time dialog, one photo or a selection): all
 * get `date`; with `time` (`HH:mm`) all get that time, without it each keeps its own. Returns the old
 * values for the undo (`restorePhotoTimes`); photos that would not change are left alone.
 */
export async function setPhotosTime(
  db: UserDb,
  ids: readonly string[],
  at: { date: ISODate; time: string | null },
): Promise<PhotoTime[]> {
  return db.transaction('rw', [db.progressPhotos, db.outbox], async () => {
    const before: PhotoTime[] = [];
    for (const photo of await db.progressPhotos.bulkGet([...ids])) {
      if (!photo || photo.deleted) continue;
      const takenAt = `${at.date}T${at.time ?? photo.takenAt.slice(11, 16)}`;
      if (photo.date === at.date && photo.takenAt === takenAt) continue;
      before.push({
        id: photo.id,
        date: photo.date,
        takenAt: photo.takenAt,
        takenAtSource: photo.takenAtSource,
      });
      await setPhotoTime(db, photo.id, { date: at.date, takenAt });
    }
    return before;
  });
}

/** Undo of `setPhotosTime`: the old day, time and source of each photo. */
export async function restorePhotoTimes(db: UserDb, times: readonly PhotoTime[]) {
  await db.transaction('rw', [db.progressPhotos, db.outbox], async () => {
    for (const t of times) await setPhotoTime(db, t.id, t);
  });
}

export async function setPhotoPose(db: UserDb, id: string, pose: string | null) {
  await patchRecord(db, 'progressPhotos', id, { pose: pose?.trim() || null });
}

/** Deletes photos (tombstones, into the trash) in one transaction. */
export async function removePhotos(db: UserDb, ids: readonly string[]) {
  await db.transaction('rw', [db.progressPhotos, db.outbox], async () => {
    for (const id of ids) await deleteRecord(db, 'progressPhotos', id);
  });
}

/** Undo of `removePhotos`. */
export async function restorePhotos(db: UserDb, ids: readonly string[]) {
  await db.transaction('rw', [db.progressPhotos, db.outbox], async () => {
    for (const id of ids) await restoreRecord(db, 'progressPhotos', id);
  });
}

/**
 * Adds a pose to the offered list (the first change writes the whole list). A pose already there
 * (`samePose`) is not added twice. Returns the name as offered afterwards, or null when the list is full.
 */
export async function addPose(db: UserDb, name: string): Promise<string | null> {
  const pose = name.trim();
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const poses = posesOf((await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS);
    const existing = poses.find((p) => samePose(p, pose));
    if (existing) return existing;
    if (poses.length >= MAX_POSES) return null;
    await saveSettings(db, { poses: [...poses, pose] });
    return pose;
  });
}

/** Takes a pose out of the offered list (an empty list stays `[]`). Photos keep it. */
export async function removePose(db: UserDb, name: string) {
  await db.transaction('rw', [db.settings, db.outbox], async () => {
    const poses = posesOf((await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS);
    if (!hasPose(poses, name)) return;
    await saveSettings(db, { poses: poses.filter((p) => !samePose(p, name)) });
  });
}

/**
 * "Gesichert": both media are on the server (or this device has no copy of them: the photo came from
 * another device) and the record is not waiting in the outbox.
 */
export async function progressPhotoSaved(
  db: UserDb,
  photo: Pick<ProgressPhoto, 'id' | 'mediaId' | 'thumbId'>,
): Promise<boolean> {
  const [full, thumb, queued] = await Promise.all([
    db.progressMedia.get(photo.mediaId),
    db.progressMedia.get(photo.thumbId),
    db.outbox.get(`progressPhotos:${photo.id}`),
  ]);
  return (!full || full.uploaded === 1) && (!thumb || thumb.uploaded === 1) && !queued;
}

/** `progressPhotoSaved` for many photos at once (one read per table). */
export async function savedStates(
  db: UserDb,
  photos: readonly Pick<ProgressPhoto, 'id' | 'mediaId' | 'thumbId'>[],
): Promise<Map<string, boolean>> {
  const media = new Map(
    (await db.progressMedia.bulkGet(photos.flatMap((p) => [p.mediaId, p.thumbId]))).flatMap((m) =>
      m ? [[m.id, m] as const] : [],
    ),
  );
  const queued = await db.outbox.bulkGet(photos.map((p) => `progressPhotos:${p.id}`));
  const out = new Map<string, boolean>();
  photos.forEach((p, i) => {
    const ok = (m: { uploaded: number } | undefined) => !m || m.uploaded === 1;
    out.set(p.id, ok(media.get(p.mediaId)) && ok(media.get(p.thumbId)) && !queued[i]);
  });
  return out;
}
