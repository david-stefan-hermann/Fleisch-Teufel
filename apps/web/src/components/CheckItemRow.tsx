import type { ComponentProps, ReactNode } from 'react';
import { EditButton } from '@/components/EditButton';
import { IconCheck, IconNotDone } from '@/components/icons';
import { ItemRow } from '@/components/ItemRow';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * An entry that is ticked off (a shopping list): an `ItemRow` with the whole text, a round check at its end on the
 * end line, the pencil (`EditButton`) one column left of it and, with `leading`, a control of its own before the text (its
 * photo). The circle ticks off (then a tick on red, the text grey and crossed out, its photos grey through `data-done`), the square `Checkbox` of `select` only chooses: while selecting circle and pencil are
 * gone. The text keeps its width, so no row changes its height and slips away under the finger that rests on it. The pencil (`onEdit`) brings the text into the page's `EntryComposer`, a tap on the text does nothing;
 * `editing` marks the row meanwhile like a chosen one. While the photos of the entries are chosen the rows are
 * `resting`: neither pencil nor circle. Put rows into an `ItemList onPage lines="all"`.
 */
export function CheckItemRow({
  text,
  done,
  onDone,
  onEdit,
  leading,
  select,
  resting,
  ...row
}: {
  text: string;
  done: boolean;
  onDone: (done: boolean) => void;
  onEdit: () => void;
  /** A control before the text (`PhotoThumbsToggle`, whose photos are the `details`). */
  leading?: ReactNode;
} & Pick<
  ComponentProps<typeof ItemRow>,
  'editing' | 'details' | 'select' | 'resting' | 'onDelete' | 'onCopy' | 'sortKey' | 'tabIndex'
> & {
    [key: `data-${string}`]: string | undefined;
  }) {
  return (
    <ItemRow
      onPage
      data-done={done ? '' : undefined}
      {...row}
      title={text}
      multiline
      struck={done}
      leadingAction={leading}
      select={select}
      resting={resting}
      // The room of pencil and circle, less the checkbox that came in front.
      className={cn(done && 'text-muted-foreground', select?.active ? 'pr-19' : resting && 'pr-27')}
      trailing={
        !select?.active &&
        !resting && (
          <>
            <EditButton name={text} onClick={onEdit} />
            <Button
              variant="ghost"
              size="icon-lg"
              role="checkbox"
              aria-checked={done}
              aria-label={`„${text}“ erledigt`}
              onClick={() => onDone(!done)}
            >
              {done ? (
                <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <IconCheck className="size-4" aria-hidden />
                </span>
              ) : (
                <IconNotDone className="size-5 text-muted-foreground" aria-hidden />
              )}
            </Button>
          </>
        )
      }
    />
  );
}
