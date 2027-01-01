import type { ProgressPhoto } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconPhotoMissing } from '@/components/icons';
import { useEffect, useState } from 'react';
import { useDb } from '@/app/session';
import { useObjectUrl } from '@/components/MealPhoto';
import { PhotoBadge } from '@/components/PhotoBadge';
import { loadProgressThumb, MediaHttpError, progressMediaPath } from '@/db/progressMedia';
import { cn } from '@/lib/utils';

/** A thumbnail the server does not have yet (another device still uploads it) is asked again after this. */
const MISSING_RETRY_MS = 10 * 60_000;
/** Offline or a server error: asked again after this, or when the device is online again. */
const FAILED_RETRY_MS = 30_000;

/** Next allowed download per thumbnail id, shared by every image showing it (one request at a time). */
const nextTry = new Map<string, number>();

const sameOriginFetch = (path: string, init?: RequestInit) =>
  fetch(path, { credentials: 'same-origin', ...init });

/** The thumbnail of a photo from the device, fetched once from the server when another device took it. */
export function useProgressThumb(
  photo: Pick<ProgressPhoto, 'id' | 'thumbId'> | null,
): Blob | null | undefined {
  const db = useDb();
  const thumbId = photo?.thumbId ?? null;
  const photoId = photo?.id ?? null;
  const local = useLiveQuery(async () => {
    const m = thumbId ? await db.progressMedia.get(thumbId) : undefined;
    return m?.bytes ? new Blob([m.bytes], { type: m.type || 'image/jpeg' }) : null;
  }, [db, thumbId]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!thumbId || !photoId || local !== null) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const retryIn = (ms: number) => {
      timer = setTimeout(() => alive && setAttempt((n) => n + 1), Math.max(0, ms));
    };
    const wait = (nextTry.get(thumbId) ?? 0) - Date.now();
    if (wait > 0) retryIn(wait);
    else {
      nextTry.set(thumbId, Date.now() + FAILED_RETRY_MS);
      void loadProgressThumb(db, photoId, thumbId, sameOriginFetch).then(
        (blob) => {
          if (blob) nextTry.delete(thumbId);
          else {
            nextTry.set(thumbId, Date.now() + MISSING_RETRY_MS);
            if (alive) retryIn(MISSING_RETRY_MS);
          }
        },
        (e: unknown) => {
          if (e instanceof MediaHttpError && e.status === 401) return;
          if (alive) retryIn(FAILED_RETRY_MS);
        },
      );
    }
    const onOnline = () => {
      nextTry.delete(thumbId);
      setAttempt((n) => n + 1);
    };
    window.addEventListener('online', onOnline);
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [db, photoId, thumbId, local, attempt]);
  return local;
}

/** The big image while this device still has its bytes (its own photos for two weeks after the upload). */
export function useLocalFull(mediaId: string | null): Blob | null | undefined {
  const db = useDb();
  return useLiveQuery(async () => {
    const m = mediaId ? await db.progressMedia.get(mediaId) : undefined;
    return m?.bytes ? new Blob([m.bytes], { type: m.type || 'image/jpeg' }) : null;
  }, [db, mediaId]);
}

/**
 * A progress photo. `thumb`: the thumbnail (device, else fetched once). `full`: the big image from the
 * device while it has it, else straight from the server (same origin, cached for good by the browser);
 * the thumbnail shows until it has loaded and when it cannot load (offline). Without any picture a
 * neutral placeholder. `blurred` hides it behind a strong blur (the phone's privacy default).
 */
export function ProgressImage({
  photo,
  size,
  blurred = false,
  className,
  alt,
  fit = 'cover',
  note = false,
}: {
  photo: Pick<ProgressPhoto, 'id' | 'thumbId' | 'mediaId'>;
  size: 'thumb' | 'full';
  blurred?: boolean;
  className?: string;
  alt: string;
  fit?: 'cover' | 'contain';
  /** Says „Nur Vorschau“ while the big image cannot be loaded and the thumbnail stands for it. */
  note?: boolean;
}) {
  const thumb = useObjectUrl(useProgressThumb(photo), photo.thumbId);
  const localFull = useLocalFull(size === 'full' ? photo.mediaId : null);
  const localFullUrl = useObjectUrl(localFull, photo.mediaId);
  const fullSrc =
    size !== 'full' || localFull === undefined
      ? null
      : (localFullUrl ?? (localFull ? null : progressMediaPath(photo.mediaId)));
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const fullReady = fullSrc !== null && loaded === fullSrc && failed !== fullSrc;
  // A big image that failed (offline) is asked again once the device is online.
  useEffect(() => {
    const again = () => setFailed(null);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, []);
  const fitClass = fit === 'cover' ? 'object-cover' : 'object-contain';
  const imgClass = cn(
    'absolute inset-0 size-full',
    fitClass,
    blurred && 'scale-115 blur-md motion-safe:transition-[filter]',
  );
  return (
    <div
      className={cn('relative overflow-hidden bg-muted', className)}
      role="img"
      aria-label={blurred ? 'Foto verborgen' : alt}
    >
      {thumb && !fullReady && <img src={thumb} alt="" className={imgClass} draggable={false} />}
      {fullSrc && failed !== fullSrc && (
        <img
          src={fullSrc}
          alt=""
          className={cn(imgClass, !fullReady && 'opacity-0')}
          draggable={false}
          onLoad={() => setLoaded(fullSrc)}
          onError={() => setFailed(fullSrc)}
        />
      )}
      {!thumb && !fullReady && (
        <span className="absolute inset-0 grid place-items-center text-muted-foreground">
          <IconPhotoMissing className="size-5" aria-hidden />
        </span>
      )}
      {note && thumb && fullSrc !== null && failed === fullSrc && (
        <PhotoBadge size="sm" className="absolute bottom-2 left-1/2 -translate-x-1/2">
          Nur Vorschau
        </PhotoBadge>
      )}
    </div>
  );
}
