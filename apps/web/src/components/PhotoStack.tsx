import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IconBack, IconForward } from '@/components/icons';
import { MealPhoto } from '@/components/MealPhoto';
import { PhotoStackMotion } from '@/components/photoStackMotion';
import type { StripPhoto } from '@/components/PhotoStrip';
import { usePhotoKeys } from '@/hooks/usePhotoKeys';
import { cn } from '@/lib/utils';

/** A button of the big view for screen readers and the keyboard: it shows only with the keyboard's focus. */
export const hiddenPhotoButton =
  'sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:z-10 focus-visible:grid focus-visible:size-12 focus-visible:place-items-center focus-visible:rounded-full focus-visible:bg-scrim/55 focus-visible:text-on-photo focus-visible:ring-[3px] focus-visible:ring-focus-ring-on-photo focus-visible:outline-none';

/**
 * Photos as a stack of cards (inside `PhotoViewerOverlay`): one in front, its neighbours behind it on the left and right.
 * A finger pulls the front one aside (44 px, like every swipe) and it goes behind the next; two fingers or a double tap
 * zoom it, zoomed it moves under the finger. Only the front photo and its neighbours are in memory. `onTap` is called with
 * the first tap already, `onStay` when a second one on the photo zooms instead.
 */
export function PhotoStack({
  photos,
  index,
  onShow,
  onTap,
  onStay,
  children,
}: {
  photos: readonly StripPhoto[];
  index: number;
  onShow: (index: number) => void;
  onTap: () => void;
  onStay: () => void;
  /** What lies over the photos. */
  children?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [motion] = useState(() => new PhotoStackMotion());
  useLayoutEffect(() => motion.attach(root.current!), [motion]);
  useLayoutEffect(() =>
    motion.update(
      photos.map((p) => p.key),
      index,
      { onShow, onTap, onStay },
    ),
  );
  const prev = () => motion.go(-1);
  const next = () => motion.go(1);
  usePhotoKeys(root, { onPrev: prev, onNext: next });
  return (
    <div
      ref={root}
      data-slot="photo-stack"
      // `clip`: a neighbour must not be scrolled in (a focus, a screen reader).
      className="group/stack absolute inset-0 touch-none overflow-clip select-none [-webkit-touch-callout:none]"
    >
      {photos.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Vorheriges Foto"
            aria-disabled={index === 0 || undefined}
            onClick={prev}
            className={cn(hiddenPhotoButton, 'focus-visible:top-1/2 focus-visible:left-2')}
          >
            <IconBack className="size-6" aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Nächstes Foto"
            aria-disabled={index === photos.length - 1 || undefined}
            onClick={next}
            className={cn(hiddenPhotoButton, 'focus-visible:top-1/2 focus-visible:right-2')}
          >
            <IconForward className="size-6" aria-hidden />
          </button>
        </>
      )}
      {photos.map((photo, i) =>
        Math.abs(i - index) > 1 ? null : (
          <div
            key={photo.key}
            data-photo-card={photo.key}
            aria-hidden={i !== index || undefined}
            className="group/card absolute top-1/2 left-1/2 overflow-hidden rounded-lg opacity-0"
          >
            <MealPhoto
              {...(photo.blob !== undefined
                ? { blob: photo.blob, blobKey: photo.key }
                : { photoId: photo.photoId })}
              alt={`Foto ${i + 1}`}
              onLoad={(img) => motion.loaded(photo.key, img)}
              // The placeholder of a photo that is not there; for one that is only being read it would flash.
              className="size-full bg-photo-surface text-on-photo-muted [&:is(div)]:animate-in [&:is(div)]:fill-mode-backwards [&:is(div)]:delay-300 [&:is(div)]:fade-in-0 [&:is(img)]:bg-transparent [&:is(img)]:opacity-0 group-data-loaded/card:[&:is(img)]:opacity-100"
            />
            <span data-photo-shade="" className="pointer-events-none absolute inset-0 bg-scrim opacity-0" />
          </div>
        ),
      )}
      {children}
    </div>
  );
}
