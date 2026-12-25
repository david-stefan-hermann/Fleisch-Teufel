import { editingClass, InlineTarget } from '@/components/tappable';
import { cn } from '@/lib/utils';

/**
 * The own name of a thing as the title of its page head (`Page title`, with `docTitle`), for a page that is one list on
 * the page ground: a tap renames it in the page's `EntryComposer`, as a tap on `NameTitle` does in a dialog. One line,
 * cut at its end; `editing` marks it meanwhile. Without `onRename` (while the page selects) it is only the text, in the
 * same place.
 */
export function HeadName({
  name,
  onRename,
  editing = false,
}: {
  name: string;
  /** Brings the name into the field; the focus goes with it, inside the tap. */
  onRename?: () => void;
  editing?: boolean;
}) {
  if (!onRename) return <span className="block truncate">{name}</span>;
  return (
    <InlineTarget
      aria-label={`${name}, Name ändern`}
      className={cn('max-w-full', editing && editingClass)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onRename}
    >
      <span className="truncate">{name}</span>
    </InlineTarget>
  );
}
