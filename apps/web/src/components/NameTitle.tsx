import { useState } from 'react';
import { NameDialog } from '@/components/NameDialog';
import { RecordTitle } from '@/components/RecordTitle';
import { InlineTarget } from '@/components/tappable';

/**
 * The name of an own thing as the title of its page (`RecordTitle`, on the page ground; plan
 * 2026-12-koepfe-ein-menue, H4): the name wraps, a target (`InlineTarget inTitle`) that opens `NameDialog`
 * "Umbenennen" with "Übernehmen". `onRename` gets the trimmed name; in an editor it writes the draft
 * (nothing is stored before the page's own "Speichern"). Without a name (a new record) the title reads
 * `empty` ("Neues Meal") and a tap names it. `open` and `onOpenChange` let the page open the dialog
 * itself: a "Speichern" of a new record without a name asks first, the dialog then reads `asking` ("Meal
 * speichern", the words of a dialog that keeps something for reuse) as its title and action, and the page
 * saves in `onRename`. A tap on the title always reads "Umbenennen". `onList` as in `RecordTitle`.
 */
export function NameTitle({
  name,
  empty,
  onRename,
  maxLength = 120,
  open: openProp,
  onOpenChange,
  asking = null,
  placeholder,
  onList,
}: {
  name: string;
  /** The title of a new record without a name: "Neues Meal", "Neues Training". */
  empty: string;
  onRename: (name: string) => void | Promise<void>;
  maxLength?: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Set while the page's "Speichern" asks for the name: the dialog's title and action ("Meal speichern"). */
  asking?: string | null;
  placeholder?: string;
  /** Above a list on the page ground instead of a card. */
  onList?: boolean;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (o: boolean) => {
    if (openProp === undefined) setOwnOpen(o);
    onOpenChange?.(o);
  };
  const shown = name.trim() || empty;
  return (
    <>
      <RecordTitle
        onList={onList}
        name={
          <InlineTarget
            inTitle
            aria-label={`${shown}, Name ändern`}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            {shown}
          </InlineTarget>
        }
      />
      <NameDialog
        open={open}
        onOpenChange={setOpen}
        title={asking ?? 'Umbenennen'}
        confirmLabel={asking ?? 'Übernehmen'}
        defaultName={name}
        maxLength={maxLength}
        placeholder={placeholder}
        onConfirm={onRename}
      />
    </>
  );
}
