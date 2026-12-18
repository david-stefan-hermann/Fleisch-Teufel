/**
 * Progress photos: poses, days, series for the comparison and the time lapse, file names.
 * Pure; the records are `ProgressPhoto` (schemas.ts).
 */
import { diffDays, today, toISODate, type ISODate } from './dates.js';
import { DEFAULT_POSES, type ProgressPhoto, type Settings } from './schemas.js';

/** Largest progress image the server takes (the device compresses harder above it). */
export const MAX_PROGRESS_BYTES = 3.5 * 1024 * 1024;

/** The poses offered for new choices: the person's list, or the defaults while it was never changed. */
export function posesOf(settings: Pick<Settings, 'poses'> | null | undefined): string[] {
  return [...(settings?.poses ?? DEFAULT_POSES)];
}

const foldPose = (name: string) => name.trim().toLocaleLowerCase('de');

/** Two spellings of one pose ("hinten" and "Hinten "). */
export const samePose = (a: string, b: string): boolean => foldPose(a) === foldPose(b);

/** Whether `list` has the pose (`samePose`). */
export const hasPose = (list: readonly string[], pose: string): boolean =>
  list.some((p) => samePose(p, pose));

/** "N Posen" for the more page, only when the list differs from the defaults (a missing field is the defaults). */
export function posesHint(poses: readonly string[] | null | undefined): string | undefined {
  if (poses == null || JSON.stringify(poses) === JSON.stringify(DEFAULT_POSES)) return undefined;
  return poses.length === 1 ? '1 Pose' : `${poses.length} Posen`;
}
/**
 * The poses the filters show: every pose that occurs on a live photo, offered or not. First the
 * offered ones in their order (spelled as offered), then the others alphabetically.
 */
export function posesInUse(photos: readonly ProgressPhoto[], offered: readonly string[]): string[] {
  const used: string[] = [];
  for (const p of photos) {
    if (p.deleted || !p.pose) continue;
    if (!hasPose(used, p.pose)) used.push(p.pose.trim());
  }
  const first = offered.filter((o) => hasPose(used, o));
  const rest = used.filter((u) => !hasPose(offered, u)).sort((a, b) => a.localeCompare(b, 'de'));
  return [...first, ...rest];
}

/** The poses to choose from on a photo: the offered ones, plus its own pose at the end when it left the list. */
export function offeredPoses(offered: readonly string[], current: string | null | undefined): string[] {
  const list = [...offered];
  if (current && !hasPose(list, current)) list.push(current);
  return list;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `yyyy-MM-ddTHH:mm` of a moment on the local clock. */
export function takenAtOf(date: Date): string {
  return `${toISODate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The local moment of a `takenAt`. */
export function takenAtDate(takenAt: string): Date {
  const [d, t] = takenAt.split('T') as [string, string];
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const [h, min] = t.split(':').map(Number) as [number, number];
  return new Date(y, m - 1, day, h, min);
}

/** The app day of a shot: before the day's start it still counts for the day before. */
export function dateOfTakenAt(takenAt: string, dayStartHour?: number | null): ISODate {
  return today(takenAtDate(takenAt), dayStartHour);
}

/** `HH:mm` of a `takenAt`. */
export const timeOfTakenAt = (takenAt: string): string => takenAt.slice(11, 16);

export interface PhotoDay {
  date: ISODate;
  photos: ProgressPhoto[];
}

const byTaken = (a: ProgressPhoto, b: ProgressPhoto) =>
  a.takenAt.localeCompare(b.takenAt) || a.id.localeCompare(b.id);

/** Live photos sorted by day (oldest first) and time. */
export function sortPhotos(photos: readonly ProgressPhoto[]): ProgressPhoto[] {
  return photos.filter((p) => !p.deleted).sort((a, b) => a.date.localeCompare(b.date) || byTaken(a, b));
}

/** Live photos by day, newest day first, within a day by time. */
export function photoDays(photos: readonly ProgressPhoto[]): PhotoDay[] {
  const map = new Map<ISODate, ProgressPhoto[]>();
  for (const p of sortPhotos(photos)) (map.get(p.date) ?? map.set(p.date, []).get(p.date)!).push(p);
  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => ({ date, photos: list }));
}

/** `'all'` or a pose name. */
export type PoseFilter = string;
export const ALL_POSES = 'all';

/**
 * The photos of a comparison or time lapse, old to new: with `all` the first photo of each day,
 * else every photo of the pose.
 */
export function photoSeries(photos: readonly ProgressPhoto[], pose: PoseFilter): ProgressPhoto[] {
  const sorted = sortPhotos(photos);
  if (pose === ALL_POSES) {
    const seen = new Set<ISODate>();
    return sorted.filter((p) => (seen.has(p.date) ? false : (seen.add(p.date), true)));
  }
  return sorted.filter((p) => p.pose != null && samePose(p.pose, pose));
}

/** The photo of the series nearest to `date` in days (on a tie the earlier one); null for an empty series. */
export function nearestInSeries(series: readonly ProgressPhoto[], date: ISODate): ProgressPhoto | null {
  let best: ProgressPhoto | null = null;
  let bestDist = Infinity;
  for (const p of series) {
    const d = Math.abs(diffDays(p.date, date));
    if (d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  return best;
}

/** The last photo on or before `date` (series sorted old to new), else the first one. */
export function photoOnOrBefore(series: readonly ProgressPhoto[], date: ISODate): ProgressPhoto | null {
  let found: ProgressPhoto | null = null;
  for (const p of series) if (p.date <= date) found = p;
  return found ?? series[0] ?? null;
}

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** A pose as a file name part: lower case, umlauts spelled out, everything else folded to `[a-z0-9-]`. */
export function fileSlug(text: string): string {
  return text
    .toLocaleLowerCase('de')
    .replace(/[äöüß]/g, (c) => UMLAUTS[c] ?? c)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** `fleisch-teufel_<date>_<HHmm>[_<pose>].jpg`. */
export function downloadName(photo: Pick<ProgressPhoto, 'date' | 'takenAt' | 'pose'>): string {
  const time = timeOfTakenAt(photo.takenAt).replace(':', '');
  const pose = photo.pose ? fileSlug(photo.pose) : '';
  return `fleisch-teufel_${photo.date}_${time}${pose ? `_${pose}` : ''}.jpg`;
}
