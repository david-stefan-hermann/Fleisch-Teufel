/**
 * Taking progress photos from the library: each chosen file is read one after the other (iOS has
 * little memory), its shot time taken from EXIF (else the file date), compressed to the big image
 * and a thumbnail, the date written into the JPEG, and stored with `addProgressPhoto`. The sync
 * engine uploads them while the app is open, after a break on the next start.
 *
 * The queue lives in this module, so it keeps running when the page that started it is left.
 */
import { MAX_PROGRESS_BYTES, takenAtOf } from '@ft/shared';
import { useSyncExternalStore } from 'react';
import { notify } from '@/lib/notify';
import type { UserDb } from '@/db/dexie';
import { addProgressPhoto } from '@/db/progressPhotos';
import { encodeBitmap, IMAGE_PRESETS } from '@/features/ai/image';
import { errorMessage } from '@/lib/api';
import { dayStartHour } from '@/lib/day';
import { recordError } from '@/lib/errorLog';
import { heifExifRange, exifFromHeifItem, exifTakenAt, parseExif, writeExifDate } from '@/lib/exif';

/** Bytes read from the start of a file for its EXIF data. */
const HEAD_BYTES = 256 * 1024;
/** JPEG qualities tried in turn when the big image is over the server's limit. */
const FALLBACK_QUALITIES = [0.8, 0.7];

export interface TakenAt {
  takenAt: string;
  source: 'exif' | 'file';
}

/** The shot time of a file: EXIF of a JPEG or HEIC, else the file's date. */
export async function readTakenAt(file: Blob & { lastModified?: number }): Promise<TakenAt> {
  try {
    const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
    let info = parseExif(head);
    if (!info) {
      const range = heifExifRange(head);
      if (range && range.length < 1024 * 1024 && range.offset + range.length <= file.size)
        info = exifFromHeifItem(
          new Uint8Array(await file.slice(range.offset, range.offset + range.length).arrayBuffer()),
        );
    }
    const takenAt = exifTakenAt(info);
    if (takenAt) return { takenAt, source: 'exif' };
  } catch {
    // An unreadable header is no reason to refuse the photo: the file date is the fallback.
  }
  return { takenAt: takenAtOf(new Date(file.lastModified ?? Date.now())), source: 'file' };
}

export interface PreparedPhoto {
  full: ArrayBuffer;
  thumb: ArrayBuffer;
  width: number;
  height: number;
  takenAt: string;
  takenAtSource: 'exif' | 'file';
}

/** Reads, compresses and dates one file. */
export async function prepareProgressPhoto(file: File): Promise<PreparedPhoto> {
  const { takenAt, source } = await readTakenAt(file);
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    let full = await encodeBitmap(bitmap, IMAGE_PRESETS.progress);
    for (const quality of FALLBACK_QUALITIES) {
      if (full.blob.size + 200 <= MAX_PROGRESS_BYTES) break;
      full = await encodeBitmap(bitmap, IMAGE_PRESETS.progress, quality);
    }
    const thumb = await encodeBitmap(bitmap, IMAGE_PRESETS.progressThumb);
    // The canvas drew it upright: the EXIF block says Orientation 1 and carries the shot date.
    const fullBytes = writeExifDate(new Uint8Array(await full.blob.arrayBuffer()), takenAt);
    return {
      full: fullBytes.slice().buffer,
      thumb: await thumb.blob.arrayBuffer(),
      width: full.width,
      height: full.height,
      takenAt,
      takenAtSource: source,
    };
  } finally {
    bitmap.close();
  }
}

// ------------------------------------------------------------------- the queue of this session

interface QueueState {
  /** Files chosen and not stored yet. */
  waiting: number;
  /** Photos stored in this session (newest last), shown on "Fotos hochladen" until the page is left. */
  added: string[];
}

let state: QueueState = { waiting: 0, added: [] };
const listeners = new Set<() => void>();
let chain: Promise<void> = Promise.resolve();

function update(patch: Partial<QueueState>) {
  state = { ...state, ...patch };
  for (const l of [...listeners]) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Files waiting to be read and the photos stored in this session. */
export function useUploadQueue(): QueueState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

/** Forgets the photos of this session (they stay in the list while not saved). */
export function clearSessionPhotos() {
  if (state.added.length) update({ added: [] });
}

/** By type, else by name (a HEIC often has no type outside Safari). */
const isImageFile = (f: File) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name);

/**
 * The files a person chose or dropped: what is no image is refused in one message, the images are
 * queued. `onPicked` runs when there are images, before they are read.
 */
export function takeProgressPhotos(db: UserDb, files: readonly File[], onPicked?: () => void) {
  const images = files.filter(isImageFile);
  if (images.length < files.length) notify.error('Nur Bilder können hochgeladen werden');
  if (images.length === 0) return;
  onPicked?.();
  void addProgressFiles(db, images);
}

/**
 * Queues the chosen files: one after the other, each stored on its own (a file that cannot be read
 * is skipped with a toast). Resolves when all of them are through.
 */
export function addProgressFiles(db: UserDb, files: readonly File[]): Promise<void> {
  const list = files.filter(isImageFile);
  if (list.length === 0) return chain;
  update({ waiting: state.waiting + list.length });
  for (const file of list) {
    chain = chain.then(async () => {
      try {
        const p = await prepareProgressPhoto(file);
        const id = await addProgressPhoto(db, { ...p, dayStartHour: dayStartHour() });
        update({ added: [...state.added, id] });
      } catch (e) {
        recordError(e, 'progress-photo');
        notify.error(
          e instanceof DOMException || (e instanceof Error && /decode|image|bitmap/i.test(e.message))
            ? `„${file.name}“ konnte nicht gelesen werden`
            : errorMessage(e),
        );
      } finally {
        update({ waiting: state.waiting - 1 });
      }
    });
  }
  return chain;
}

/**
 * Opens the photo library (several photos at once). `onPicked` runs once files were chosen, before
 * they are read (the caller navigates to "Fotos hochladen" there).
 */
export function pickProgressPhotos(db: UserDb, onPicked?: () => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.style.display = 'none';
  input.setAttribute('data-progress-photo-input', '');
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    input.remove();
    takeProgressPhotos(db, files, onPicked);
  });
  input.addEventListener('cancel', () => input.remove());
  document.body.append(input);
  input.click();
}
