import { IconCheck, IconPinned, IconSavedItem } from '@/components/icons';
import type { ReactNode } from 'react';
import { SuggestionTile } from '@/components/SuggestionTile';

/**
 * A badge for a training suggestion or a saved training: name on top, duration and intensity below.
 * On the page "Training eintragen" it toggles a selection (`pressed`), under the diary's training
 * card a tap logs it. Looks like the chips of a diary meal's "Zuletzt".
 */
export function TrainingChip({
  title,
  detail,
  saved,
  pinned,
  pressed,
  disabled,
  ariaLabel,
  onClick,
}: {
  title: string;
  detail: string;
  /** A saved training (bookmark icon) rather than one from the diary. */
  saved?: boolean;
  /** A pinned saved training (pin icon). */
  pinned?: boolean;
  /** Toggle chips: whether the training is selected (shows a check). */
  pressed?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  onClick: () => void;
}) {
  const icon: ReactNode = pressed ? (
    <IconCheck className="size-4 shrink-0 text-exercise" aria-hidden />
  ) : pinned ? (
    <IconPinned className="size-4 shrink-0 text-muted-foreground" aria-hidden />
  ) : saved ? (
    <IconSavedItem className="size-4 shrink-0 text-muted-foreground" aria-hidden />
  ) : null;
  return (
    <SuggestionTile
      title={title}
      detail={detail}
      icon={icon}
      disabled={disabled}
      onClick={onClick}
      ariaLabel={ariaLabel}
      pressed={pressed}
    />
  );
}
