import { IconAdd, IconClose } from '@/components/icons';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { FileDrop } from '@/components/FileDrop';
import { choiceHoverClass } from '@/components/tappable';
import { MealPhoto } from '@/components/MealPhoto';
import { PhotoBadge } from '@/components/PhotoBadge';
import { Spinner } from '@/components/Spinner';
import { cn } from '@/lib/utils';

/** One photo of the strip: a local blob (with a stable `key`) or a stored photo (`photoId`). */
export interface StripPhoto {
  /** Stable identity; also the object URL key of `blob`. */
  key: string;
  blob?: Blob | null;
  photoId?: string;
  /** Short chip on the thumbnail, e.g. "Neu" for a photo not analysed yet. */
  badge?: string;
  removable?: boolean;
  /** Still being read and compressed: the spinner in its place, without an X (the small strips). */
  loading?: boolean;
}

/**
 * The photos of a meal analysis: the chosen one large, below them the thumbnails (tap shows one
 * large, X removes it) and a "+" tile while there is room. One photo without "+" looks like a single
 * photo. Files dropped on it (desktop variant) go the way of the "+". `children` lie over the large photo (the analysis overlay).
 *
 * `tone="onPhoto"`: the photos taken so far over a camera picture (the photo sheet): only the 64 px
 * thumbnails with a white rim, each with its X; no large photo, no "+" (the camera bar adds). Its
 * place over the picture is `className`. `tone="composer"`: the same small thumbnails (56 px) above the field of
 * an `EntryComposer`, waiting to be sent.
 */
export function PhotoStrip(props: {
  photos: StripPhoto[];
  /** Alt text of the large photo; thumbnails say "Foto N". */
  alt: string;
  max: number;
  /** Locks adding and removing (analysis running). */
  busy?: boolean;
  /** Accessible name of the "+" tile. */
  addLabel?: string;
  onAdd?: () => void;
  onRemove?: (key: string) => void;
  children?: ReactNode;
  tone?: 'default' | 'onPhoto' | 'composer';
  className?: string;
}) {
  if (props.tone === undefined || props.tone === 'default') return <AnalysisStrip {...props} />;
  return <SmallThumbs {...props} tone={props.tone} />;
}

function AnalysisStrip({
  photos,
  alt,
  max,
  busy = false,
  addLabel,
  onAdd,
  onRemove,
  children,
  className,
}: Parameters<typeof PhotoStrip>[0]) {
  const [selected, setSelected] = useState<string | null>(null);
  // Derived: falls back to the first photo when the selected one is gone.
  const shown = photos.find((p) => p.key === selected) ?? photos[0];
  const canAdd = Boolean(onAdd) && photos.length < max;
  const list = useRef<HTMLUListElement>(null);
  const removed = useFocusAfterRemove(list, photos);
  return (
    <div className={cn('grid gap-2', className)}>
      {canAdd && <FileDrop multiple disabled={busy} opens={() => onAdd?.()} />}
      {shown && (
        <div className="relative overflow-hidden rounded-lg border border-border/70">
          <MealPhoto
            {...(shown.blob !== undefined
              ? { blob: shown.blob, blobKey: shown.key }
              : { photoId: shown.photoId })}
            alt={alt}
            className="aspect-[4/3] w-full"
          />
          {children}
        </div>
      )}
      {(photos.length > 1 || canAdd) && (
        // The X of a thumbnail reaches 18 px past its corner to be 44 px to hit: the strip keeps that much room
        // above and at the end (it scrolls, so it clips), and between thumbnails, so it never covers the next one.
        // The chosen thumbnail's focus mark (2 px offset plus the 3 px ring) reaches 5 px past it: 5 px at the
        // start and below keep it whole on the first photo (the negative margins keep the strip's place).
        <ul
          ref={list}
          className="flex gap-5 overflow-x-auto overscroll-x-contain -mb-px -ml-px pt-5 pr-5 pb-1.25 pl-1.25"
          aria-label="Fotos"
        >
          {photos.map((p, i) => {
            const active = p.key === shown?.key;
            return (
              <li key={p.key} data-index={i} className="relative size-14 shrink-0">
                <button
                  type="button"
                  aria-label={`Foto ${i + 1} anzeigen`}
                  aria-pressed={active}
                  onClick={() => setSelected(p.key)}
                  className={cn(
                    'block size-14 overflow-hidden rounded-lg border border-border/70 focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none',
                    active && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                  )}
                >
                  <MealPhoto
                    {...(p.blob !== undefined ? { blob: p.blob, blobKey: p.key } : { photoId: p.photoId })}
                    alt=""
                    className="size-14"
                  />
                </button>
                {p.badge && (
                  <PhotoBadge size="sm" className="pointer-events-none absolute bottom-1 left-1">
                    {p.badge}
                  </PhotoBadge>
                )}
                {p.removable && onRemove && !busy && (
                  <RemoveX
                    index={i}
                    rim="border-background"
                    onClick={() => {
                      removed(p.key, i);
                      onRemove(p.key);
                    }}
                  />
                )}
              </li>
            );
          })}
          {canAdd && (
            <li className="shrink-0">
              <button
                type="button"
                data-strip-add
                aria-label={addLabel}
                disabled={busy}
                onClick={onAdd}
                className={cn(
                  'grid size-14 place-items-center rounded-lg border-2 border-dashed border-border text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none disabled:opacity-40',
                  choiceHoverClass,
                )}
              >
                <IconAdd className="size-6" aria-hidden />
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** The X on a thumbnail: small on purpose (it sits on the photo), the invisible ring makes it 44 px. */
function RemoveX({ index, rim, onClick }: { index: number; rim: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Foto ${index + 1} entfernen`}
      data-strip-remove
      onClick={onClick}
      className={cn(
        'absolute -top-2.5 -right-2.5 grid size-7 place-items-center rounded-full border-2 bg-photo-surface text-on-photo after:absolute after:-inset-2.5 focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none',
        rim,
      )}
    >
      <IconClose className="size-3.5" strokeWidth={3} aria-hidden />
    </button>
  );
}

const SMALL_TONE = {
  onPhoto: { size: 'size-16', photo: 'border-2 border-on-photo shadow-lg', rim: 'border-on-photo' },
  composer: { size: 'size-14', photo: 'border border-border/70', rim: 'border-background' },
} as const;

/** Only the thumbnails, each with its X: over a camera picture, or waiting in an `EntryComposer`. */
function SmallThumbs({
  photos,
  busy = false,
  onRemove,
  className,
  tone,
}: Parameters<typeof PhotoStrip>[0] & { tone: keyof typeof SMALL_TONE }) {
  const look = SMALL_TONE[tone];
  const list = useRef<HTMLUListElement>(null);
  const removed = useFocusAfterRemove(list, photos);
  if (photos.length === 0) return null;
  return (
    // Room above and at the end for the X's 44 px area (the strip scrolls, so it clips).
    <ul
      ref={list}
      className={cn('flex gap-5 overflow-x-auto overscroll-x-contain pt-5 pr-5', className)}
      aria-label="Fotos"
    >
      {photos.map((p, i) => (
        <li key={p.key} data-index={i} className={cn('relative shrink-0', look.size)}>
          {p.loading ? (
            <span
              className={cn(
                'grid place-items-center rounded-lg bg-muted text-muted-foreground',
                look.size,
                look.photo,
              )}
            >
              <Spinner size={5} label="Foto wird gelesen" />
            </span>
          ) : (
            <MealPhoto
              {...(p.blob !== undefined ? { blob: p.blob, blobKey: p.key } : { photoId: p.photoId })}
              alt={`Foto ${i + 1}`}
              className={cn('rounded-lg', look.size, look.photo)}
            />
          )}
          {p.badge && (
            <PhotoBadge size="sm" className="pointer-events-none absolute bottom-1 left-1">
              {p.badge}
            </PhotoBadge>
          )}
          {p.removable !== false && !p.loading && onRemove && !busy && (
            <RemoveX
              index={i}
              rim={look.rim}
              onClick={() => {
                removed(p.key, i);
                onRemove(p.key);
              }}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * Keeps the keyboard focus in the strip when an X removes a photo (the button would leave it on the
 * page): once the owner has dropped the photo, the X of the photo that took its place, else the X
 * before it, else the "+" tile. Waits for the photo to be gone, since owners may remove it later.
 */
function useFocusAfterRemove(list: RefObject<HTMLUListElement | null>, photos: StripPhoto[]) {
  const pending = useRef<{ key: string; index: number } | null>(null);
  useEffect(() => {
    const wanted = pending.current;
    if (!wanted || photos.some((p) => p.key === wanted.key)) return;
    pending.current = null;
    const root = list.current;
    if (!root?.contains(document.activeElement) && document.activeElement !== document.body) return;
    const xs = root ? [...root.querySelectorAll<HTMLElement>('[data-strip-remove]')] : [];
    const next =
      xs.find((x) => Number(x.closest('li')?.dataset.index) >= wanted.index) ??
      xs.at(-1) ??
      root?.querySelector<HTMLElement>('[data-strip-add]:not(:disabled)');
    next?.focus();
  }, [photos, list]);
  return (key: string, index: number) => {
    pending.current = { key, index };
  };
}
