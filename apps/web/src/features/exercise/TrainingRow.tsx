import { IconDelete, IconRemove } from '@/components/icons';
import type { ReactNode } from 'react';
import { RowArrow, RowButton, RowEnd } from '@/components/tappable';
import { PinMark } from '@/components/PinMark';
import { SwipeRow, type SwipePin } from '@/components/SwipeRow';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fmt0 } from '@/lib/format';

/**
 * One activity as a row that opens to its fields ("Training eintragen" of a saved training, the
 * editor of a saved training): the sport, below it duration · intensity · note, "+N" kcal, the arrow,
 * optionally an action at the end (the caller offers undo): `removeKind="delete"` the red trash of an
 * editor (removes it from the saved training, like `EditableNameList`), `"leaveOut"` the X of logging
 * (leaves it out of this entry only, like `MealLogView`). `changed` marks a row that differs from the
 * saved values.
 *
 * The head line swipes like every list row (`SwipeRow`; the open fields below do not): `onSwipe` the left
 * side, `onCopy` and `pin` the right (copy the activity, pin its sport; one maker of `useRowSwipe`,
 * `activity`), `pinned` puts `PinMark` right after the sport, as `ItemRow` and `IngredientCard` do.
 */
export function TrainingRow({
  title,
  detail,
  kcal,
  open,
  onToggle,
  onRemove,
  removeKind = 'delete',
  removeLabel,
  removeDisabled,
  changed,
  onSwipe,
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
  /** Trash in an editor, X when logging (design system: a second way to a swipe). */
  removeKind?: 'delete' | 'leaveOut';
  /** The name of the action ("<title> entfernen" unless given). */
  removeLabel?: string;
  removeDisabled?: boolean;
  changed?: boolean;
  /** Swipe left on the row (not on its open fields) leaves the activity out. */
  onSwipe?: { label: string; onDelete: () => void };
  /** Swipe right on the row copies the activity. */
  onCopy?: () => void;
  /** The hidden copy button's name; default „<title>“ kopieren. */
  copyLabel?: string;
  /** Swipe right with a rest pins the sport (from `usePinAction`, only with `onCopy`). */
  pin?: SwipePin;
  /** `PinMark` right after the title. */
  pinned?: boolean;
  /** The fields, shown while the row is open. */
  children: ReactNode;
}) {
  const header = (
    <div className={onRemove ? 'flex items-center pr-2' : 'flex items-center'}>
      <RowButton aria-expanded={open} onClick={onToggle} className="group min-w-0 flex-1">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{title}</span>
            {pinned && <PinMark />}
            {changed && (
              <Badge variant="secondary" className="shrink-0">
                geändert
              </Badge>
            )}
          </div>
          <div className="truncate text-xs text-muted-foreground">{detail}</div>
        </div>
        <span className="tabular font-semibold text-exercise">+{fmt0(kcal)}</span>
        <RowEnd>
          <RowArrow icon="down" />
        </RowEnd>
      </RowButton>
      {onRemove && (
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={removeLabel ?? `${title} entfernen`}
          disabled={removeDisabled}
          onClick={onRemove}
        >
          {removeKind === 'delete' ? (
            <IconDelete className="size-5 text-destructive" aria-hidden />
          ) : (
            <IconRemove className="size-5 text-muted-foreground" aria-hidden />
          )}
        </Button>
      )}
    </div>
  );
  return (
    <div>
      {onSwipe || onCopy ? (
        <SwipeRow
          deleteLabel={onSwipe?.label}
          onDelete={onSwipe?.onDelete}
          leftKind={removeKind}
          onCopy={onCopy}
          copyLabel={copyLabel ?? `„${title}“ kopieren`}
          pin={pin}
        >
          {header}
        </SwipeRow>
      ) : (
        header
      )}
      {open && <div className="grid gap-4 px-4 pt-1 pb-4">{children}</div>}
    </div>
  );
}
