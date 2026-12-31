import type { ShoppingEntry } from '@ft/shared';
import { useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { CheckItemRow } from '@/components/CheckItemRow';
import { InlineName } from '@/components/desktop/InlineName';
import { PickArea } from '@/components/desktop/PickArea';
import { pickState } from '@/components/desktop/pick';
import { IconDelete } from '@/components/icons';
import { ItemList } from '@/components/ItemRow';
import type { StripPhoto } from '@/components/PhotoStrip';
import { PhotoThumbs, PhotoThumbsToggle } from '@/components/PhotoThumbs';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Rows on a computer: 44 px and 14 px text instead of 56 and 16; the field that changes one keeps its 16 px. */
const denseClass =
  '[&_.min-h-14]:min-h-11! [&_.min-h-14]:py-1! [&_.text-base:not([data-inline-name])]:text-sm! [&_.text-base]:font-normal!';

export const stripOf = (e: ShoppingEntry) =>
  e.photos.map((p): StripPhoto => ({ key: p.id, photoId: p.photoId }));

export interface RowActions {
  marked: ReadonlySet<string>;
  chosen: string | null;
  /** The entry that stands as a field. */
  editing: string | null;
  /** What that field begins with, when a change was waiting. */
  draft?: string;
  /** The entry a line in the field is the same as. */
  twin: string | null;
  /** Photos are being chosen: `picked`, their ids. */
  picking: boolean;
  picked: ReadonlySet<string>;
  unfolded: ReadonlySet<string>;
  onUnfold: (id: string) => void;
  onDone: (entry: ShoppingEntry, done: boolean) => void;
  onEdit: (id: string | null) => void;
  onSave: (id: string, text: string) => void;
  onRemove: (entry: ShoppingEntry) => void;
  onCopy: (entry: ShoppingEntry) => void;
  onPhoto: (entry: ShoppingEntry, photo: string) => void;
  onPickPhoto: (photo: string, on: boolean) => void;
  /** The pointer on a row, its click, its double click and its keys. */
  onPress: (e: PointerEvent<HTMLElement>, id: string, row: HTMLElement) => void;
  onClick: (e: MouseEvent<HTMLElement>, id: string) => void;
  onKey: (e: KeyboardEvent<HTMLElement>, entry: ShoppingEntry) => void;
}

/** The entries of a group, or those under "Erledigt". */
export function EntryRows({
  entries,
  label,
  className,
  actions,
}: {
  entries: readonly ShoppingEntry[];
  label: string;
  className?: string;
  actions: RowActions;
}) {
  const entryOf = (row: HTMLElement) => entries.find((e) => e.item.id === row.dataset.pick);
  return (
    <PickArea
      onPress={(e, row) => actions.onPress(e, row.dataset.pick!, row)}
      onPick={(e, row) => actions.onClick(e, row.dataset.pick!)}
      onDouble={(e, row) => {
        const own = (e.target as Element).closest('button, input, textarea, a') !== null;
        if (!own && actions.marked.size === 0) actions.onEdit(row.dataset.pick!);
      }}
      onKey={(e, row) => {
        const entry = entryOf(row);
        if (entry) actions.onKey(e, entry);
      }}
    >
      <ItemList lines="all" label={label} className={cn(denseClass, className)}>
        {entries.map((entry) => (
          <Row key={entry.item.id} entry={entry} actions={actions} />
        ))}
      </ItemList>
    </PickArea>
  );
}

const originLine = (origin: string | null | undefined) =>
  origin && (
    <p className="-mt-1.5 truncate pr-24 pb-1.5 pl-4 text-xs text-muted-foreground" title={origin}>
      aus dem Wochenplan: {origin}
    </p>
  );

function Row({ entry, actions }: { entry: ShoppingEntry; actions: RowActions }) {
  const { item, photos, doneAt } = entry;
  const { id, text, origin } = item;
  const unfolded = actions.unfolded.has(id);
  if (actions.editing === id) return <EditRow entry={entry} actions={actions} />;
  const marked = actions.marked.has(id);
  const state = pickState({ chosen: actions.chosen === id, marked });
  return (
    <CheckItemRow
      data-pick={id}
      data-entry={id}
      data-name={text}
      data-chosen={state['data-chosen']}
      data-marked={state['data-marked']}
      tabIndex={0}
      text={text}
      done={doneAt !== null}
      onDone={(done) => actions.onDone(entry, done)}
      onEdit={() => actions.onEdit(id)}
      editing={actions.twin === id}
      resting={actions.picking}
      onDelete={() => actions.onRemove(entry)}
      onCopy={() => actions.onCopy(entry)}
      leading={
        photos.length > 0 && (
          <PhotoThumbsToggle
            photos={stripOf(entry)}
            name={text}
            open={unfolded}
            onToggle={() => actions.onUnfold(id)}
            controls={`photos-${id}`}
          />
        )
      }
      details={
        (origin || (photos.length > 0 && unfolded)) && (
          <>
            {originLine(origin)}
            {photos.length > 0 && unfolded && (
              <PhotoThumbs
                id={`photos-${id}`}
                photos={stripOf(entry)}
                name={text}
                onOpen={(photo) => actions.onPhoto(entry, photo)}
                select={{ active: actions.picking, chosen: actions.picked, onCheck: actions.onPickPhoto }}
              />
            )}
          </>
        )
      }
    />
  );
}

/** The row as a field, as wide and high as "Neue Liste" (`NewName`), the trash in it. */
function EditRow({ entry, actions }: { entry: ShoppingEntry; actions: RowActions }) {
  const { id, text, origin } = entry.item;
  // What the field began with: left as it was, it writes nothing, whatever a sync brought meanwhile.
  const [base] = useState(text);
  return (
    <li data-entry={id}>
      <div className="relative px-2 py-1">
        <InlineName
          label="Eintrag ändern"
          name={text}
          draft={actions.draft}
          maxLength={2000}
          onSave={(next) => next !== base && actions.onSave(id, next)}
          onClose={() => actions.onEdit(null)}
          className="m-0 w-full"
          fieldClassName="pr-19"
        />
        <Button
          variant="ghost-destructive"
          size="icon-sm"
          aria-label={`„${text}“ löschen`}
          className="absolute top-1/2 right-11 -translate-y-1/2"
          // Without this the button would take the focus, and the field would be gone before the click.
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            actions.onRemove(entry);
            actions.onEdit(null);
          }}
        >
          <IconDelete aria-hidden />
        </Button>
      </div>
      {originLine(origin)}
    </li>
  );
}
