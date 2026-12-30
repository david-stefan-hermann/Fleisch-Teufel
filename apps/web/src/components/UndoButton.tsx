import { IconUndo } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useSubmitting } from '@/hooks/useSubmitting';
import type { UndoEntry } from '@/lib/undoHistory';

/**
 * The arrow that takes back what was done last, in the page head (`Page actions`) left of the `HeadMenu`, on a page without
 * toasts: at once, one step with every tap. It always stands there and is grey while there is nothing to take back, so
 * nothing in the head moves; it stays beside the menu because it has to be seen (`data-head-indicator`, released by the owner).
 *
 * Grey it is `aria-disabled`, never `disabled`: a tap on it while a text is typed would go through to the head and close the
 * keyboard, and the keyboard focus would fall off the page after the last step. A second tap while a step is still being
 * taken back does nothing.
 */
export function UndoButton({
  last,
  onUndo,
}: {
  /** What a tap takes back; null: nothing. */
  last: UndoEntry | null;
  onUndo: (entry: UndoEntry) => Promise<unknown>;
}) {
  const { run } = useSubmitting();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={last ? `Rückgängig: ${last.label}` : 'Rückgängig'}
      aria-disabled={last === null || undefined}
      data-head-indicator=""
      className="aria-disabled:cursor-default aria-disabled:text-muted-foreground aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
      onClick={() => {
        if (last) void run(() => onUndo(last));
      }}
    >
      <IconUndo aria-hidden />
    </Button>
  );
}
