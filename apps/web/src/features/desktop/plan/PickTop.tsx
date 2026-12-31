import { useState } from 'react';
import { InlineName } from '@/components/desktop/InlineName';
import { IconEdit, IconPaste } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';

/** The first rows of the window "Planen": a note with the text of the field, and what was copied while nothing is typed. */
export function PickTop({
  query,
  onNote,
  paste,
}: {
  query: string;
  onNote: (text: string) => void;
  paste: { name: string; onPaste: () => void } | null;
}) {
  const [writing, setWriting] = useState(false);
  const q = query.trim();
  const icon = 'size-5 text-muted-foreground';
  return (
    <ItemList onPage label="Notiz">
      <ItemRow
        onPage
        leading={<IconEdit className={icon} aria-hidden />}
        title={
          writing ? (
            <InlineName label="Notiz" name="" onSave={onNote} onClose={() => setWriting(false)} />
          ) : q ? (
            `Notiz: „${q}“`
          ) : (
            'Notiz'
          )
        }
        onOpen={writing ? undefined : () => (q ? onNote(q) : setWriting(true))}
      />
      {paste && !q && (
        <ItemRow
          onPage
          leading={<IconPaste className={icon} aria-hidden />}
          title={`„${paste.name}“ einfügen`}
          onOpen={paste.onPaste}
        />
      )}
    </ItemList>
  );
}
