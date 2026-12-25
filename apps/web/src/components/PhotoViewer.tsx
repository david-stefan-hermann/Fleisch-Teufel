import { useEffect, useRef, type ReactNode } from 'react';
import { IconBack, IconClose, IconForward } from '@/components/icons';
import { PhotoBadge } from '@/components/PhotoBadge';
import { hiddenPhotoButton, PhotoStack } from '@/components/PhotoStack';
import type { StripPhoto } from '@/components/PhotoStrip';
import { Button } from '@/components/ui/button';
import { Dialog, DialogLayer, DialogTitle } from '@/components/ui/dialog';
import { focusBack } from '@/components/ui/focusReturn';
import { usePhotoKeys } from '@/hooks/usePhotoKeys';
import { cn } from '@/lib/utils';

/**
 * One of several photos big, with arrows and arrow keys to the one before and after, inside a page (the big view of the
 * history on a computer). The place and its height are the `className`. `picture` draws the photo at an index; it fills
 * the box. Over the whole screen: `PhotoViewerOverlay`.
 */
export function PhotoViewer({
  index,
  count,
  onShow,
  picture,
  onEscape,
  className,
}: {
  index: number;
  count: number;
  onShow: (index: number) => void;
  picture: (index: number) => ReactNode;
  onEscape?: () => void;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const hasPrev = index > 0;
  const hasNext = index >= 0 && index < count - 1;
  usePhotoKeys(root, {
    onPrev: hasPrev && (() => onShow(index - 1)),
    onNext: hasNext && (() => onShow(index + 1)),
    onEscape,
  });
  return (
    <div ref={root} data-slot="photo-viewer" className={cn('relative', className)}>
      {picture(index)}
      {hasPrev && (
        <Button
          variant="on-photo"
          size="icon-xl"
          className="absolute top-1/2 left-2 -translate-y-1/2"
          aria-label="Vorheriges Foto"
          onClick={() => onShow(index - 1)}
        >
          <IconBack className="size-6" aria-hidden />
        </Button>
      )}
      {hasNext && (
        <Button
          variant="on-photo"
          size="icon-xl"
          className="absolute top-1/2 right-2 -translate-y-1/2"
          aria-label="Nächstes Foto"
          onClick={() => onShow(index + 1)}
        >
          <IconForward className="size-6" aria-hidden />
        </Button>
      )}
    </div>
  );
}

/** How long the view fades after a tap: as long as a second tap may take to zoom instead. */
const FADE_MS = 320;

/**
 * The big view of an entry's photos over the dimmed page (`PhotoStack`): no head, a tap anywhere closes it, as Escape and
 * the X do, which only shows with the keyboard's focus. Mount it while a photo is `shown`.
 */
export function PhotoViewerOverlay({
  title,
  photos,
  shown,
  onShow,
  onClose,
}: {
  /** What the photos belong to (the entry's text), for screen readers. */
  title: string;
  photos: readonly StripPhoto[];
  /** The key of the big one. */
  shown: string;
  onShow: (key: string) => void;
  onClose: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const fade = useRef<Animation>(null);
  useEffect(() => () => fade.current?.cancel(), []);
  const index = photos.findIndex((p) => p.key === shown);
  // Deleted on another device meanwhile.
  if (index < 0) return null;

  /** The tap shows at once; a second one in time takes it back (`stay`). */
  function fadeOut() {
    const running = layer.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], {
      duration: FADE_MS,
      fill: 'forwards',
    });
    if (!running) return onClose();
    fade.current = running;
    running.onfinish = onClose;
  }
  function stay() {
    fade.current?.cancel();
    fade.current = null;
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogLayer
        overlayRef={layer}
        onOpenAutoFocus={(e) => {
          // Without the ring after a tap, which would show the X.
          e.preventDefault();
          focusBack(close.current);
        }}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <button
          ref={close}
          type="button"
          aria-label="Schließen"
          onClick={onClose}
          className={cn(
            hiddenPhotoButton,
            'focus-visible:top-[calc(var(--safe-top)+0.5rem)] focus-visible:right-2',
          )}
        >
          <IconClose className="size-6" aria-hidden />
        </button>
        <PhotoStack
          photos={photos}
          index={index}
          onShow={(i) => onShow(photos[i]!.key)}
          onTap={fadeOut}
          onStay={stay}
        >
          {photos.length > 1 && (
            <PhotoBadge className="pointer-events-none absolute bottom-[calc(var(--safe-bottom)+1.5rem)] left-1/2 z-10 -translate-x-1/2 bg-photo-surface transition-opacity group-data-zoomed/stack:opacity-0">
              <span role="status">{`${index + 1} von ${photos.length}`}</span>
            </PhotoBadge>
          )}
        </PhotoStack>
      </DialogLayer>
    </Dialog>
  );
}
