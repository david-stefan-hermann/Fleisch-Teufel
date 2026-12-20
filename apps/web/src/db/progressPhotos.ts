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

/**
 * Takes a pose out of the offered list (an empty list stays `[]`). Photos keep it. Returns the place
 * it had (for `restorePose`), or -1 when it was not in the list.
 */
export async function removePose(db: UserDb, name: string): Promise<number> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const poses = posesOf((await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS);
    const index = poses.findIndex((p) => samePose(p, name));
    if (index < 0) return -1;
    await saveSettings(db, { poses: poses.filter((p) => !samePose(p, name)) });
    return index;
  });
}

/**
 * Undo of `removePose`: the pose back at its place. `known` when it is there again (nothing to do),
 * `full` when the list reached `MAX_POSES` meanwhile; nothing is written then.
 */
export async function restorePose(
  db: UserDb,
  name: string,
  index: number,
): Promise<'restored' | 'known' | 'full'> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const poses = posesOf((await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS);
    if (hasPose(poses, name)) return 'known';
    if (poses.length >= MAX_POSES) return 'full';
    const at = Math.min(Math.max(index, 0), poses.length);
    await saveSettings(db, { poses: [...poses.slice(0, at), name, ...poses.slice(at)] });
    return 'restored';
  });
}

/** What `renamePose` changed, for its undo. */
export interface PoseRename {
  from: string;
  to: string;
  /** The photos that carried the old pose, with the spelling they had. */
  photos: { id: string; pose: string }[];
}

/**
 * Renames a pose of the offered list in place and moves the photos that carry it (trash included,
 * so a restored photo does not bring the old name back) onto the new name, in one transaction: a pose
 * is a filter label, a corrected typo must not leave two. `known` when another pose of the list has
 * the new name (`samePose`; the same pose in another spelling is a correction of itself), `missing`
 * when the old one is no longer offered; nothing is written then.
 */
export async function renamePose(
  db: UserDb,
  from: string,
  to: string,
): Promise<PoseRename | 'known' | 'missing'> {
  const name = to.trim();
  return db.transaction('rw', [db.settings, db.progressPhotos, db.outbox], async () => {
    const poses = posesOf((await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS);
    const index = poses.findIndex((p) => samePose(p, from));
    if (index < 0) return 'missing';
    if (!name || poses.some((p, i) => i !== index && samePose(p, name))) return 'known';
    const old = poses[index]!;
    const photos: PoseRename['photos'] = [];
    if (old !== name) {
      await saveSettings(db, { poses: poses.map((p, i) => (i === index ? name : p)) });
      for (const photo of await db.progressPhotos.toArray()) {
        if (photo.purgedAt || !photo.pose || !samePose(photo.pose, old) || photo.pose === name) continue;
        photos.push({ id: photo.id, pose: photo.pose });
        await setPhotoPose(db, photo.id, name);
      }
    }
    return { from: old, to: name, photos };
  });
}

/**
 * Undo of `renamePose`: the old name back at the place of the new one and the photos that still carry
 * the new name back on their old spelling. A pose renamed again or removed since is left alone, and so
 * is a photo whose pose changed since.
 */
export async function restorePoseRename(db: UserDb, rename: PoseRename): Promise<void> {
  await db.transaction('rw', [db.settings, db.progressPhotos, db.outbox], async () => {
    const poses = posesOf((await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS);
    const index = poses.findIndex((p) => p === rename.to);
    const taken = poses.some((p, i) => i !== index && samePose(p, rename.from));
    if (index >= 0 && !taken) {
      await saveSettings(db, { poses: poses.map((p, i) => (i === index ? rename.from : p)) });
    }
    for (const { id, pose } of rename.photos) {
      const photo = await db.progressPhotos.get(id);
      if (photo?.pose === rename.to) await setPhotoPose(db, id, pose);
    }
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
