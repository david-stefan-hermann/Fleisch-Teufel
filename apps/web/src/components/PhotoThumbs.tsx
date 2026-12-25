import { useDraggable } from '@dnd-kit/core';
import { MealPhoto } from '@/components/MealPhoto';
import { PhotoButton } from '@/components/PhotoButton';
import type { StripPhoto } from '@/components/PhotoStrip';
import { SavedPicture } from '@/components/SavedPicture';
import { photoDragId, useRowDrag, type DragPhotoData } from '@/components/Sortable';
import { Checkbox } from '@/components/ui/checkbox';
import { closeKeyboard } from '@/lib/keyboard';
import { cn } from '@/lib/utils';

/** The photos of a ticked entry (`CheckItemRow data-done`) are grey like its text; the big view keeps their colours. */
const doneClass = 'in-data-done:opacity-60 in-data-done:grayscale';

/**
 * The first photo of an entry before its text (`CheckItemRow leading`), as a saved meal shows its own, with their number
 * from two on; a tap unfolds `PhotoThumbs` under the entry.
 */
export function PhotoThumbsToggle({
  photos,
  name,
  open,
  onToggle,
  controls,
}: {
  photos: readonly StripPhoto[];
  /** The entry's text. */
  name: string;
  open: boolean;
  onToggle: () => void;
  /** The `id` of the `PhotoThumbs`. */
  controls?: string;
}) {
  const first = photos[0];
  if (!first) return null;
  return (
    <PhotoButton
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      aria-label={`${photos.length === 1 ? 'Foto' : `${photos.length} Fotos`} von „${name}“`}
      onClick={onToggle}
      // The number stands on the picture's corner and past it.
      className="overflow-visible"
    >
      <span className={cn('block', doneClass)}>
        <SavedPicture
          kind="shopping"
          photoId={first.photoId}
          blob={first.blob}
          blobKey={first.key}
          count={photos.length}
          alt=""
        />
      </span>
    </PhotoButton>
  );
}

/**
 * All photos of an entry, unfolded under it (`CheckItemRow details`): small ones that wrap, a tap opens the big view
 * (`PhotoViewerOverlay`). `select` turns the taps into a choice. `draggable` inside a `SortableList photos`: a long press
 * lifts the photo and an entry takes it.
 */
export function PhotoThumbs({
  photos,
  name,
  onOpen,
  select,
  draggable = false,
  id,
}: {
  photos: readonly StripPhoto[];
  /** The entry's text. */
  name: string;
  onOpen: (key: string) => void;
  select?: {
    active: boolean;
    chosen: ReadonlySet<string>;
    onCheck: (key: string, on: boolean) => void;
  };
  draggable?: boolean;
  id?: string;
}) {
  return (
    <ul
      id={id}
      role="list"
      aria-label={`Fotos von „${name}“`}
      className="flex flex-wrap gap-3 border-t border-border/70 bg-muted/40 px-4 py-2"
    >
      {photos.map((photo, i) => (
        <Thumb
          key={photo.key}
          photo={photo}
          name={`Foto ${i + 1}`}
          onOpen={() => onOpen(photo.key)}
          chosen={select?.active ? select.chosen.has(photo.key) : undefined}
          onCheck={(on) => select?.onCheck(photo.key, on)}
          draggable={draggable}
        />
      ))}
    </ul>
  );
}

function Thumb({
  photo,
  name,
  onOpen,
  chosen,
  onCheck,
  draggable,
}: {
  photo: StripPhoto;
  name: string;
  onOpen: () => void;
  /** Undefined while nothing is being chosen. */
  chosen: boolean | undefined;
  onCheck: (on: boolean) => void;
  draggable: boolean;
}) {
  const { along, resting } = useRowDrag();
  const id = photoDragId(photo.key);
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id,
    data: { name, photo } satisfies DragPhotoData,
    disabled: !draggable,
  });
  const choosing = chosen !== undefined;
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      data-photo={photo.key}
      data-photo-lifted={(isDragging && !resting) || undefined}
      className={cn(
        'relative size-12 [-webkit-touch-callout:none] select-none',
        along?.has(id) && !resting && 'opacity-40',
      )}
    >
      <PhotoButton
        aria-label={choosing ? `${name} auswählen` : `${name} groß anzeigen`}
        state={choosing ? 'pressed' : undefined}
        selected={chosen}
        onClick={() => {
          if (choosing) return onCheck(!chosen);
          // Closed again the big view gives the focus back to this photo, not to a field without its keyboard.
          closeKeyboard();
          onOpen();
        }}
      >
        <MealPhoto
          {...(photo.blob !== undefined
            ? { blob: photo.blob, blobKey: photo.key }
            : { photoId: photo.photoId })}
          alt=""
          className={cn('size-12', doneClass)}
        />
      </PhotoButton>
      {/* The square of a selection, at the corner where it covers least of the picture: the photo's button says it. */}
      {choosing && (
        <Checkbox
          checked={chosen}
          aria-hidden
          tabIndex={-1}
          className="pointer-events-none absolute top-1 right-1 border-foreground bg-background/80"
        />
      )}
    </li>
  );
}
