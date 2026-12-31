import { splitEntries, type ShoppingGroup, type ShoppingListView } from '@ft/shared';
import { useEffect, useRef, useState } from 'react';
import type { EntryComposerHandle } from '@/components/EntryComposer';
import { TextAreaField } from '@/components/Field';
import { FileInput } from '@/components/FileInput';
import { IconLibrary, IconSearch } from '@/components/icons';
import { SectionBody } from '@/components/Page';
import { PhotoStrip } from '@/components/PhotoStrip';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ShoppingFieldStart } from '@/db/shopping';
import { useShell } from '@/features/desktop/frame/shellContext';
import { ProblemNote } from '@/features/shopping/ProblemNote';
import { useEntryField } from '@/features/shopping/useEntryField';
import { useWaitingPhotos } from '@/features/shopping/useWaitingPhotos';
import { today } from '@/lib/day';
import { fmt0 } from '@/lib/format';
import { formatInto } from '@/lib/into';

const AUTO = 'auto';

/**
 * The field of a list: Enter adds every line as an entry, Shift Enter begins a new one. The text and the waiting photos
 * are the list's draft, the same as on the phone.
 */
export function AddCard({
  listId,
  view,
  start,
  groups,
  onAdded,
  onTwin,
}: {
  listId: string;
  view: ShoppingListView;
  start: ShoppingFieldStart;
  groups: readonly ShoppingGroup[];
  /** The entry added or opened last, to be brought into sight. */
  onAdded: (id: string | null) => void;
  /** The open entry a line in the field is the same as. */
  onTwin: (id: string | null) => void;
}) {
  const shell = useShell();
  const composer = useRef<EntryComposerHandle>(null);
  const form = useRef<HTMLFormElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState(AUTO);
  const chosen = groups.some((g) => g.id === group) ? group : AUTO;
  const waiting = useWaitingPhotos(listId);
  const field = useEntryField({ composer, listId, start, view, into: chosen === AUTO ? null : chosen });
  const { added, twin } = field;
  useEffect(() => onAdded(added), [onAdded, added]);
  useEffect(() => onTwin(twin), [onTwin, twin]);

  const lines = splitEntries(field.draft).length;
  const can = !waiting.reading && (lines > 0 || waiting.photos.length > 0);
  const send = () => {
    if (!can) return;
    void field.send();
    form.current?.querySelector('textarea')?.focus();
  };

  return (
    <SectionBody>
      <form
        ref={form}
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          if (!(e.target instanceof HTMLTextAreaElement)) return;
          e.preventDefault();
          if (!e.repeat) send();
        }}
      >
        <ProblemNote scope={listId} />
        {waiting.photos.length > 0 && (
          <PhotoStrip
            tone="composer"
            photos={waiting.photos}
            alt="Wartende Fotos"
            max={waiting.photos.length}
            onRemove={waiting.remove}
          />
        )}
        <div className="flex items-end gap-2">
          <TextAreaField
            label="Neuer Eintrag"
            placeholder="Neuer Eintrag"
            value={field.draft}
            onChange={field.onDraft}
            compact
            className="min-w-0 flex-1 [&>label]:sr-only"
          />
          {groups.length > 0 && (
            <Select value={chosen} onValueChange={setGroup}>
              <SelectTrigger aria-label="Gruppe" className="w-44 shrink-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUTO}>Automatisch</SelectItem>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button type="submit" size="field" className="shrink-0" disabled={!can}>
            {lines > 1 ? `${fmt0(lines)} hinzufügen` : 'Hinzufügen'}
          </Button>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => files.current?.click()}>
            <IconLibrary aria-hidden />
            Fotos
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              shell.openPhone({
                to: '/add',
                search: { date: today(), meal: 0, into: formatInto({ kind: 'shopping', listId }) },
              })
            }
          >
            <IconSearch aria-hidden />
            Suchen
          </Button>
        </div>
        <FileInput ref={files} accept="image/*" multiple onFiles={waiting.add} />
      </form>
    </SectionBody>
  );
}
