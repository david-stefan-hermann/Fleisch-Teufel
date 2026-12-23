import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * What is done with the chosen things, in the `Page footer` while a selection runs, within reach of the thumb: "Löschen"
 * and, where there is one, the main action beside it ("Abhaken", "Datum ändern"). It stands there from the start of the
 * selection and waits (`disabled`) until something is chosen, so the footer never jumps. Rarer actions go into the
 * `HeadMenu` beside `SelectionClose`.
 */
export function SelectionActions({
  disabled,
  busy = false,
  onDelete,
  main,
}: {
  /** Nothing is chosen. */
  disabled: boolean;
  /** Deleting runs (`useSubmitting`). */
  busy?: boolean;
  onDelete: () => void;
  main?: { label: string; onSelect: () => void; disabled?: boolean };
}) {
  return (
    <div className={cn('grid gap-2', main && 'grid-cols-2')}>
      <Button size="lg" variant="outline" disabled={disabled} busy={busy} onClick={onDelete}>
        Löschen
      </Button>
      {main && (
        <Button size="lg" disabled={disabled || busy || main.disabled} onClick={main.onSelect}>
          {main.label}
        </Button>
      )}
    </div>
  );
}
