/**
 * Every photo is downscaled and re-encoded as JPEG before it is stored or sent: enough detail for its
 * job, small enough for mobile data, IndexedDB and the API's image limits. EXIF orientation is applied.
 *
 * Two limits apply, the stricter one wins: the pixel budget of the preset and 1080p (long edge at
 * most 1920 px, short edge at most 1080 px). Progress photos are the exception: their presets give
 * `maxSide` (the long edge) instead, without the 1080p bound. Images are never upscaled.
 */

/** Long and short edge of 1080p, the upper bound for every stored or sent photo. */
export const MAX_LONG_EDGE = 1920;
export const MAX_SHORT_EDGE = 1080;

/** Pixel budget and 1080p (meal photos, labels). */
export interface PixelPreset {
  /** Pixel budget (width × height). */
  maxPixels: number;
  /** JPEG quality, 0 to 1. */
  quality: number;
}

/** Long edge only (progress photos: kept as the person's copy, so in good resolution). */
export interface SidePreset {
  maxSide: number;
  quality: number;
}

export type ImagePreset = PixelPreset | SidePreset;

export const IMAGE_PRESETS = {
  /** Plate photo for the AI analysis (also kept as the meal or diary photo). */
  analysis: { maxPixels: 1_000_000, quality: 0.82 },
  /** Photo picked for a saved meal in the meal editor (only shown, small is enough). */
  mealPhoto: { maxPixels: 600_000, quality: 0.8 },
  /**
   * Food label for the AI reading: small print in the nutrition table needs more pixels; with the
   * 1080p bound a 4:3 photo ends at 1440 × 1080.
   */
  label: { maxPixels: 2_000_000, quality: 0.85 },
  /** Progress photo: the app is where it is kept (the person deletes it from the gallery). */
  progress: { maxSide: 2560, quality: 0.88 },
  /** Thumbnail of a progress photo (lists, the photo bar of the chart, offline). */
  progressThumb: { maxSide: 640, quality: 0.8 },
} satisfies Record<string, ImagePreset>;

/**
 * Target size of a `w` × `h` image, keeping the aspect ratio: within a pixel budget and 1080p (a
 * number or a `PixelPreset`), or within the long edge of a `SidePreset`.
 */
export function fitSize(
  w: number,
  h: number,
  limit: number | ImagePreset,
): { width: number; height: number } {
  if (typeof limit === 'object' && 'maxSide' in limit) {
    const scale = Math.min(1, limit.maxSide / Math.max(w, h));
    return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
  }
  const maxPixels = typeof limit === 'number' ? limit : limit.maxPixels;
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  const scale = Math.min(1, Math.sqrt(maxPixels / (w * h)), MAX_LONG_EDGE / long, MAX_SHORT_EDGE / short);
  const fit = (v: number, cap: number) => Math.max(1, Math.min(cap, Math.round(v * scale)));
  const landscape = w >= h;
  return {
    width: fit(w, landscape ? MAX_LONG_EDGE : MAX_SHORT_EDGE),
    height: fit(h, landscape ? MAX_SHORT_EDGE : MAX_LONG_EDGE),
  };
}

/**
 * Longest wait for one photo, far beyond what a big one takes on a phone: saving waits for the photo
 * (`hooks/useAfterPhoto.ts`), so one that never ends would hold the page for good. Counted in ticks: a phone that
 * sleeps meanwhile runs no timer and wakes with one overdue tick, so only the time the app was awake counts.
 */
export const COMPRESS_TIMEOUT_MS = 30_000;
const TICK_MS = 1000;

/** Fails when the image cannot be read, or not within `COMPRESS_TIMEOUT_MS`. */
export async function compressImage(file: Blob, preset: ImagePreset = IMAGE_PRESETS.analysis): Promise<Blob> {
  let timer: ReturnType<typeof setInterval> | undefined;
  let left = COMPRESS_TIMEOUT_MS / TICK_MS;
  const late = new Promise<never>((_, reject) => {
    timer = setInterval(() => {
      if (--left <= 0) reject(new Error('image timeout'));
    }, TICK_MS);
  });
  try {
    return await Promise.race([decodeAndEncode(file, preset), late]);
  } finally {
    clearInterval(timer);
  }
}

async function decodeAndEncode(file: Blob, preset: ImagePreset): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    return (await encodeBitmap(bitmap, preset)).blob;
  } finally {
    bitmap.close();
  }
}

/**
 * Draws a decoded image at the preset's size and encodes it as JPEG (`quality` overrides the
 * preset's). The bitmap stays open: one decode serves several sizes (progress photo and thumbnail).
 */
export async function encodeBitmap(
  bitmap: ImageBitmap,
  preset: ImagePreset,
  quality = preset.quality,
): Promise<{ blob: Blob; width: number; height: number }> {
  const { width, height } = fitSize(bitmap.width, bitmap.height, preset);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', quality),
  );
  // iOS keeps canvas memory until the canvas is shrunk: free it before the next photo.
  canvas.width = 0;
  canvas.height = 0;
  return { blob, width, height };
}
