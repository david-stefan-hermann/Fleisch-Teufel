import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { FullscreenOverlay } from '@/components/FullscreenOverlay';
import { HeadMenu } from '@/components/HeadMenu';
import { swallowClick } from '@/components/hold';
import { IconBack, IconForward } from '@/components/icons';
import { MealPhoto } from '@/components/MealPhoto';
import { PhotoBadge } from '@/components/PhotoBadge';
import type { StripPhoto } from '@/components/PhotoStrip';
import { AXIS_BIAS, BAND, COPY_AT, SLOP_PX } from '@/components/swipe';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Something above the viewer (a dialog, a menu) has the keys. */
const coveredBy = (viewer: Element | null) =>
  [...document.querySelectorAll('[role=dialog], [role=menu]')].some((layer) => !layer.contains(viewer));

/**
 * One of several photos big, with arrows and arrow keys to the one before and after (the big view of the history on a
 * computer, `PhotoViewerOverlay`). The place and its height are the `className`. `picture` draws the photo at an index;
 * it fills the box. `swipe` lets a finger pull the next photo in: the neighbours lie beside the shown one, a pull of
 * 44 px goes on, and its release is no tap.
 */
export function PhotoViewer({
  index,
  count,
  onShow,
  picture,
  onEscape,
  swipe = false,
  className,
}: {
  index: number;
  count: number;
  onShow: (index: number) => void;
  picture: (index: number) => ReactNode;
  /** Escape, where no layer around the viewer takes it. */
  onEscape?: () => void;
  swipe?: boolean;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const pull = useRef<{ id: number; x: number; y: number; axis: 'x' | 'y' | null; dx: number } | null>(null);
  const hasPrev = index > 0;
  const hasNext = index >= 0 && index < count - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || coveredBy(root.current)) return;
      const target = e.target as HTMLElement | null;
      // A field or slider beside the photo has the keys.
      if (target?.closest('input, textarea, select, [role=slider]')) return;
      if (e.key === 'ArrowLeft' && hasPrev) onShow(index - 1);
      else if (e.key === 'ArrowRight' && hasNext) onShow(index + 1);
      else if (e.key === 'Escape' && onEscape) onEscape();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function place(dx: number | null) {
    const el = track.current;
    if (!el) return;
    el.toggleAttribute('data-pulled', dx !== null);
    if (dx === null) el.style.removeProperty('--pull');
    else el.style.setProperty('--pull', `${dx}px`);
  }
  function drop() {
    pull.current = null;
    place(null);
  }
  const handlers = swipe && {
    onPointerDown: (e: PointerEvent) => {
      // A second finger ends the pull.
      if (!e.isPrimary) return drop();
      if (e.button !== 0 || (e.target as Element).closest('button')) return;
      pull.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null, dx: 0 };
    },
    onPointerMove: (e: PointerEvent) => {
      const p = pull.current;
      if (!p || p.id !== e.pointerId) return;
      const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
      if (!p.axis) {
        if (Math.hypot(dx, dy) < SLOP_PX) return;
        p.axis = Math.abs(dx) > Math.abs(dy) * AXIS_BIAS ? 'x' : 'y';
        root.current?.setPointerCapture?.(e.pointerId);
      }
      if (p.axis === 'y') return;
      p.dx = dx;
      place((dx > 0 ? hasPrev : hasNext) ? dx : dx * BAND);
    },
    onPointerUp: (e: PointerEvent) => {
      const p = pull.current;
      if (!p || p.id !== e.pointerId) return;
      drop();
      if (!p.axis) return;
      swallowClick();
      if (p.dx >= COPY_AT && hasPrev) onShow(index - 1);
      else if (p.dx <= -COPY_AT && hasNext) onShow(index + 1);
    },
    onPointerCancel: drop,
  };

  return (
    <div
      ref={root}
      data-slot="photo-viewer"
      className={cn(
        'relative', // `clip`: the neighbours beside the photo must not be scrolled in (a focus, a screen reader).
        swipe && 'touch-none overflow-clip select-none',
        className,
      )}
      {...handlers}
    >
      {swipe ? (
        <div
          ref={track}
          style={{ transform: `translate3d(calc(${-index * 100}% + var(--pull, 0px)), 0, 0)` }}
          className="absolute inset-0 transition-transform duration-200 ease-out data-[pulled]:transition-none motion-reduce:transition-none"
        >
          {[index - 1, index, index + 1]
            .filter((i) => i >= 0 && i < count)
            .map((i) => (
              <div
                key={i}
                aria-hidden={i !== index || undefined}
                style={{ left: `${i * 100}%` }}
                className="absolute inset-y-0 w-full"
              >
                {picture(i)}
              </div>
            ))}
        </div>
      ) : (
        picture(index)
      )}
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

/**
 * The big view of an entry's photos over the whole screen: arrows and swiping for several, ⋯ with "Foto löschen", a tap
 * anywhere else closes it. Mount it while a photo is `shown`. `onDelete` deletes with an undo toast; the view goes on to
 * the next photo (else the one before) and closes with the last one.
 */
export function PhotoViewerOverlay({
  title,
  photos,
  shown,
  onShow,
  onClose,
  onDelete,
}: {
  /** What the photos belong to (the entry's text). */
  title: string;
  photos: readonly StripPhoto[];
  /** The key of the big one. */
  shown: string;
  onShow: (key: string) => void;
  onClose: () => void;
  onDelete: (key: string) => unknown;
}) {
  const index = photos.findIndex((p) => p.key === shown);
  // Deleted on another device meanwhile.
  if (index < 0) return null;
  return (
    <FullscreenOverlay
      tone="photo"
      title={title}
      onClose={onClose}
      actions={
        <HeadMenu
          label="Aktionen für das Foto"
          size="page"
          onPhoto
          items={[
            {
              kind: 'destructive',
              label: 'Foto löschen',
              onSelect: () => {
                const after = photos[index + 1] ?? photos[index - 1];
                if (after) onShow(after.key);
                else onClose();
                return onDelete(shown);
              },
            },
          ]}
        />
      }
    >
      <PhotoViewer
        swipe
        index={index}
        count={photos.length}
        onShow={(i) => onShow(photos[i]!.key)}
        className="flex-1"
        picture={(i) => {
          const { key, blob, photoId } = photos[i]!;
          return (
            <div className="size-full px-4 pt-4 pb-[calc(var(--safe-bottom)+1rem)]">
              <MealPhoto
                {...(blob !== undefined ? { blob, blobKey: key } : { photoId })}
                alt={`Foto ${i + 1}`}
                className="size-full bg-transparent object-contain text-on-photo-muted"
              />
            </div>
          );
        }}
      />
      {photos.length > 1 && (
        <PhotoBadge className="pointer-events-none absolute bottom-[calc(var(--safe-bottom)+1.5rem)] left-1/2 -translate-x-1/2">
          <span role="status">{`${index + 1} von ${photos.length}`}</span>
        </PhotoBadge>
      )}
    </FullscreenOverlay>
  );
}
