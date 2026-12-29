import { IconDelete } from '@/components/icons';
import type { ReactNode } from 'react';
import { RowArrow, RowButton, RowEnd } from '@/components/tappable';
import { RowTitle } from '@/components/RowTitle';
import { SwipeRow, type SwipePin } from '@/components/SwipeRow';
import { Button } from '@/components/ui/button';
import { fmt0 } from '@/lib/format';

/**
 * One activity as a row that opens to its fields (both modes of the training editor, the page of a logged
 * package): the sport, below it duration · intensity · note, "+N" kcal, the arrow, at the end the red trash
 * (the caller offers undo; every activity can go, the last one too).
 *
 * The head line swipes like every list row (`SwipeRow`; the open fields below do not), only to the right:
 * `onCopy` and `pin` (copy the activity, pin its sport; one maker of `useRowSwipe`, `activity`); the sport is a `RowTitle` (`PinMark` fixed before it when `pinned`, a long name runs), as in
 * `ItemRow` and `IngredientCard`.
 */
export function TrainingRow({
  title,
  detail,
  kcal,
  open,
  onToggle,
  onRemove,
  onCopy,
  copyLabel,
  pin,
  pinned = false,
  children,
}: {
  title: string;
  detail: string;
  kcal: number;
  open: boolean;
  onToggle: () => void;
  onRemove?: () => void;
  /** Swipe right on the row copies the activity. */
  onCopy?: () => void;
  /** The hidden copy button's name; default „<title>“ kopieren. */
  copyLabel?: string;
  /** Swipe right with a rest pins the sport (from `usePinAction`, only with `onCopy`). */
  pin?: SwipePin;
  /** `PinMark` fixed before the title (`RowTitle`). */
  pinned?: boolean;
  /** The fields, shown while the row is open. */
  children: ReactNode;
}) {
  const header = (
    <div className={onRemove ? 'flex items-center pr-2' : 'flex items-center'}>
      <RowButton aria-expanded={open} onClick={onToggle} className="group min-w-0 flex-1">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <RowTitle text={title} pinned={pinned} className="font-medium" />
          </div>
          <div className="truncate text-xs text-muted-foreground">{detail}</div>
        </div>
        <span className="tabular font-semibold text-exercise">+{fmt0(kcal)}</span>
        <RowEnd>
          <RowArrow icon="down" />
        </RowEnd>
      </RowButton>
      {onRemove && (
        <Button variant="ghost" size="icon-lg" aria-label={`${title} entfernen`} onClick={onRemove}>
          <IconDelete className="size-5 text-destructive" aria-hidden />
        </Button>
      )}
    </div>
  );
  return (
    <div>
      {onCopy ? (
        <SwipeRow onCopy={onCopy} copyLabel={copyLabel ?? `„${title}“ kopieren`} pin={pin}>
          {header}
        </SwipeRow>
      ) : (
        header
      )}
      {open && <div className="grid gap-4 px-4 pt-1 pb-4">{children}</div>}
    </div>
  );
}
