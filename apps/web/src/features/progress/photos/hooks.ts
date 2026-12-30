import {
  exponentialTrend,
  photoDays,
  posesOf,
  sortPhotos,
  trendOn,
  type ISODate,
  type PhotoDay,
  type ProgressPhoto,
  type WeightPoint,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useDb } from '@/app/session';
import { savedStates } from '@/db/progressPhotos';
import { useSettings, useWeights } from '@/hooks/data';

/** Live progress photos, oldest day first, by time within a day; undefined while loading. */
export function useProgressPhotos(): ProgressPhoto[] | undefined {
  const db = useDb();
  return useLiveQuery(async () => sortPhotos(await db.progressPhotos.toArray()), [db]);
}

/** Live photos by day, newest day first. */
export function usePhotoDays(): PhotoDay[] | undefined {
  const photos = useProgressPhotos();
  return useMemo(() => (photos ? photoDays(photos) : undefined), [photos]);
}

/** One photo (tombstones included: the page decides); null when this device does not have it. */
export function useProgressPhoto(id: string): ProgressPhoto | null | undefined {
  const db = useDb();
  return useLiveQuery(async () => (await db.progressPhotos.get(id)) ?? null, [db, id]);
}

/** "Gesichert" per photo id (`progressPhotoSaved`), live with uploads and the outbox. */
export function useSavedStates(
  photos: readonly ProgressPhoto[] | undefined,
): Map<string, boolean> | undefined {
  const db = useDb();
  return useLiveQuery(async () => (photos ? savedStates(db, photos) : undefined), [db, photos]);
}

/** The points of the trend, one per weigh-in, oldest first. */
export function useTrend(): WeightPoint[] | undefined {
  const weights = useWeights();
  return useMemo(() => weights && exponentialTrend(weights), [weights]);
}

/** The trend of a day as the trend lines show it (`trendOn`), none before the first weigh-in. */
export function useTrendOn(): ((date: ISODate) => number | undefined) | undefined {
  const trend = useTrend();
  return useMemo(() => trend && ((date: ISODate) => trendOn(trend, date)), [trend]);
}

/** The poses offered (`settings.poses` or the defaults). */
export function useOfferedPoses(): string[] | undefined {
  const settings = useSettings();
  return useMemo(() => (settings ? posesOf(settings) : undefined), [settings]);
}
