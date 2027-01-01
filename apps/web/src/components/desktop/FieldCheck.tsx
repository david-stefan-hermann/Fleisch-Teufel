import { IconCheck } from '@/components/icons';
import { Button } from '@/components/ui/button';

/**
 * The check mark at the right of a field in place (`NewName`, `InlineName`): the same as Enter, for the
 * mouse. The field keeps the focus while it is pressed, else leaving it would save and the check mark would
 * save again. Without text it is pale and does nothing. It stands in a box with `relative`; the field leaves
 * `pr-10` free at the right. Tab passes it: whoever leaves the field has already taken over.
 */
export function FieldCheck({ empty, onTake }: { empty: boolean; onTake: () => void }) {
  return (
    <Button
      size="icon-sm"
      tabIndex={-1}
      aria-label="Übernehmen"
      title="Übernehmen"
      aria-disabled={empty || undefined}
      className="absolute top-1/2 right-1.5 size-6 -translate-y-1/2 rounded-full after:-inset-1 aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-primary"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!empty) onTake();
      }}
    >
      <IconCheck className="size-3.5" strokeWidth={3} aria-hidden />
    </Button>
  );
}
