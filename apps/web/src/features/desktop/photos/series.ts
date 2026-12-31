import { ALL_POSES, posePhotos, type ISODate, type ProgressPhoto } from '@ft/shared';

/**
 * The photos of a period, old to new. Comparison and time lapse need two days: with fewer in it, the last ones before
 * join (without them the first ones after), so "7 T" shows the newest photo beside the one before. `extra`: days that
 * are in it anyway (a pair chosen in "Alle Fotos").
 */
export function photosIn(
  list: readonly ProgressPhoto[],
  from: ISODate,
  to: ISODate,
  extra: readonly ISODate[] = [],
): ProgressPhoto[] {
  const days = [...new Set(list.map((p) => p.date))];
  const inside = days.filter((d) => d >= from && d <= to);
  const missing = Math.max(0, 2 - inside.length);
  const before = missing ? days.filter((d) => d < from).slice(-missing) : [];
  const after = days.filter((d) => d > to).slice(0, missing - before.length);
  const chosen = new Set([...before, ...inside, ...after, ...extra]);
  return list.filter((p) => chosen.has(p.date));
}

/** The photos of the chosen pose (null: all), old to new. */
export const ofPose = (photos: readonly ProgressPhoto[], pose: string | null) =>
  posePhotos(photos, pose ?? ALL_POSES);

/** Width by height; a photo without a size counts as 3:4. */
export const ratioOf = (p: Pick<ProgressPhoto, 'width' | 'height'>) => p.width / p.height || 0.75;
export const widest = (list: readonly ProgressPhoto[]) => Math.max(0.5, ...list.map(ratioOf));

/** The next photo of the same day, round and round. */
export function stepInDay(list: readonly ProgressPhoto[], photo: ProgressPhoto, by: 1 | -1): ProgressPhoto {
  const day = list.filter((p) => p.date === photo.date);
  const at = day.findIndex((p) => p.id === photo.id);
  return day[(at + by + day.length) % day.length] ?? photo;
}
