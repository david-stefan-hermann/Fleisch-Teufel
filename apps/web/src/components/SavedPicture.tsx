import { IconFood, IconPhoto, IconTraining } from '@/components/icons';
import { MealPhoto, PhotoCount } from '@/components/MealPhoto';
import { cn } from '@/lib/utils';

const SIZE = {
  /** `ItemRow leading`, the diary's group and package rows: 48 px. */
  row: 'size-12 shrink-0 rounded-md',
  /** On top of the page that logs it ("Meal eintragen", "Training eintragen"): 4:3 over the card's width. */
  hero: 'aspect-[4/3] w-full',
  /** `SuggestionTile picture`: 32 px, only for a thing with a photo. */
  tile: 'size-8 shrink-0 rounded-md',
} as const;

type SavedKind = 'meal' | 'training' | 'shopping';

/**
 * The picture of a saved meal or a saved training (D7), on `MealPhoto`: its photo, or the placeholder on
 * `bg-muted` (cutlery for a meal, a dumbbell for a training). It says that a row is a saved thing, so the
 * rows carry no badge for it. `alt` names it for screen readers ("Meal", "Training" in a search; empty
 * beside a title that says it already).
 *
 * `kind="shopping"`: the first photo of an entry of a shopping list, which stands on the page ground (through
 * `PhotoThumbsToggle`).
 *
 * `count` (a diary group with several photos) puts `PhotoCount` on its corner. `src` is a data URL that
 * stands in for the stored photo where nothing may load (the shared day image, rasterized off screen);
 * without one there the placeholder shows.
 *
 * `size="tile"` has no placeholder icon: the caller leaves the picture out without a photo, and a photo still
 * loading or unreadable is a quiet `bg-muted` square of the same size, so the row of tiles never moves.
 */
export function SavedPicture({
  kind,
  photoId,
  blob,
  blobKey,
  size = 'row',
  alt,
  count = 0,
  src,
  className,
}: {
  kind: SavedKind;
  photoId: string | null | undefined;
  /** A local picture instead of a stored one, with its stable key (`MealPhoto`). */
  blob?: Blob | null;
  blobKey?: string;
  size?: keyof typeof SIZE;
  alt: string;
  /** Photos of the thing; from 2 on the number shows on the picture's corner. */
  count?: number;
  /** A data URL in place of the stored photo (the day image). */
  src?: string | null;
  className?: string;
}) {
  if (size === 'tile')
    return (
      <span className={cn('block overflow-hidden bg-muted', SIZE.tile, className)}>
        {src !== undefined ? (
          src && <img src={src} alt={alt} draggable={false} className="size-full object-cover" />
        ) : (
          <MealPhoto photoId={photoId ?? null} alt={alt} placeholder={false} className="size-full" />
        )}
      </span>
    );
  const picture =
    src !== undefined ? (
      src ? (
        <img src={src} alt={alt} draggable={false} className={cn('object-cover', SIZE[size], className)} />
      ) : (
        <MealPhoto photoId={null} alt={alt} icon={iconOf(kind)} className={cn(SIZE[size], className)} />
      )
    ) : (
      <MealPhoto
        photoId={photoId ?? null}
        blob={blob}
        blobKey={blobKey}
        alt={alt}
        icon={iconOf(kind)}
        className={cn(SIZE[size], className)}
      />
    );
  if (count < 2) return picture;
  return (
    <div className={cn('relative', size === 'row' ? 'size-12 shrink-0' : 'w-full')}>
      {picture}
      <PhotoCount count={count} onPage={kind === 'shopping'} />
    </div>
  );
}

const ICON = { meal: IconFood, training: IconTraining, shopping: IconPhoto } as const;
const iconOf = (kind: SavedKind) => ICON[kind];
