import type { ComponentProps, ReactNode } from 'react';
import { IconDone, IconNotDone } from '@/components/icons';
import { ItemRow } from '@/components/ItemRow';
import { Button } from '@/components/ui/button';

/**
 * An entry that is ticked off (a shopping list): an `ItemRow` with the whole text, a round check at its end on the
 * end line and, with `leading`, a control of its own before the text (its photo). The circle ticks off, the square
 * `Checkbox` of `select` only chooses: while selecting the circle is gone. A tap on the text (`onOpen`) brings it into the
 * page's `EntryComposer`; `editing` marks the row meanwhile. While the photos of the entries are chosen the rows are
 * `resting`: neither text nor circle. Put rows into an `ItemList onPage lines="all"`.
 */
export function CheckItemRow({
  text,
  done,
  onDone,
  onOpen,
  leading,
  select,
  resting,
  ...row
}: {
  text: string;
  done: boolean;
  onDone: (done: boolean) => void;
  onOpen: () => void;
  /** A control before the text (`PhotoThumbsToggle`, whose photos are the `details`). */
  leading?: ReactNode;
} & Pick<
  ComponentProps<typeof ItemRow>,
  'editing' | 'details' | 'select' | 'resting' | 'onDelete' | 'sortKey'
> & {
    [key: `data-${string}`]: string | undefined;
  }) {
  const Icon = done ? IconDone : IconNotDone;
  return (
    <ItemRow
      onPage
      {...row}
      title={text}
      multiline
      leadingAction={leading}
      onOpen={onOpen}
      openLabel={`„${text}“ ändern`}
      select={select}
      resting={resting}
      className={done ? 'text-muted-foreground' : undefined}
      trailing={
        !select?.active &&
        !resting && (
          <Button
            variant="ghost"
            size="icon-lg"
            role="checkbox"
            aria-checked={done}
            aria-label={`„${text}“ erledigt`}
            // The assistant's figure never lies on a circle.
            data-ai-avoid
            onClick={() => onDone(!done)}
          >
            <Icon className="size-5 text-muted-foreground" aria-hidden />
          </Button>
        )
      }
    />
  );
}
