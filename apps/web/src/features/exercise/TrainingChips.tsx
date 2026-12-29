import { SavedPicture } from '@/components/SavedPicture';
import { suggestionIcon, SuggestionTile } from '@/components/SuggestionTile';

/**
 * A badge for a training suggestion or a saved training: name on top, duration and intensity below.
 * On the page "Training eintragen" it toggles a selection (`pressed`), under the diary's training
 * card a tap logs it. Looks like the chips of a diary meal's "Zuletzt": the picture in front, the check,
 * pin or bookmark before the name beside it, never on the photo.
 */
export function TrainingChip({
  title,
  detail,
  saved,
  pinned,
  history,
  pressed,
  photoId = null,
  disabled,
  ariaLabel,
  onClick,
}: {
  title: string;
  detail: string;
  /** A saved training (bookmark icon) rather than one from the diary. */
  saved?: boolean;
  /** A pinned sport or saved training (pin icon). */
  pinned?: boolean;
  /** "Wie gestern" (history icon). */
  history?: boolean;
  /** Toggle chips: whether the training is selected (shows a check). */
  pressed?: boolean;
  /** The photo a tap would log; null: the tile has no picture. */
  photoId?: string | null;
  disabled?: boolean;
  ariaLabel?: string;
  onClick: () => void;
}) {
  return (
    <SuggestionTile
      title={title}
      detail={detail}
      icon={suggestionIcon({ pressed, history, pinned, saved })}
      picture={photoId ? <SavedPicture kind="training" size="tile" photoId={photoId} alt="" /> : null}
      disabled={disabled}
      onClick={onClick}
      ariaLabel={ariaLabel}
      pressed={pressed}
    />
  );
}
