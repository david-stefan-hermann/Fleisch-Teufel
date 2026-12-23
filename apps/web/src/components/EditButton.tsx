import { IconEdit } from '@/components/icons';
import { Button } from '@/components/ui/button';

/**
 * The grey pencil that brings a text of the page into its `EntryComposer`: an entry, the name of a group or of a list.
 * The one way to change it, a tap on the text itself does nothing. It stands where the pencil of the editable names
 * stands, on the end line or one column (44 px) left of the control there. The focus goes from here into the field,
 * never through the button.
 */
export function EditButton({
  name,
  onClick,
  className,
}: {
  /** What is changed: its text. */
  name: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={`„${name}“ ändern`}
      // The assistant's figure never lies on it.
      data-ai-avoid=""
      className={className}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <IconEdit className="size-5 text-muted-foreground" aria-hidden />
    </Button>
  );
}
