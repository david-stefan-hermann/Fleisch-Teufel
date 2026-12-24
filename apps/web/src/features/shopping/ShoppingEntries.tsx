import {
  allEntries,
  placedEntries,
  shoppingGroupKey,
  type ShoppingEntry,
  type ShoppingGroup,
  type ShoppingListView,
} from '@ft/shared';
import { memo, useMemo, useState } from 'react';
import { useDb } from '@/app/session';
import { CheckItemRow } from '@/components/CheckItemRow';
import { HeadMenu } from '@/components/HeadMenu';
import { IconUngroup } from '@/components/icons';
import { ItemList } from '@/components/ItemRow';
import type { StripPhoto } from '@/components/PhotoStrip';
import { PhotoThumbs, PhotoThumbsToggle } from '@/components/PhotoThumbs';
import { PhotoViewerOverlay } from '@/components/PhotoViewer';
import { SortableHead, SortableList, type SortDrop } from '@/components/Sortable';
import type { SortSection } from '@/components/sortOrder';
import { SectionToggle, TextLink } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { dissolveShoppingGroup, moveShoppingRows } from '@/db/shopping';
import type { useSelection } from '@/hooks/useSelection';
import { readExpanded, setGroupExpanded, SHOPPING_CLOSED } from '@/lib/expandedGroups';
import { attempt, movedMessage, movePhotos, remember, removeEntries, tickEntries } from './actions';
import type { useEntryField } from './useEntryField';

type Field = ReturnType<typeof useEntryField>;

const stripOf = (e: ShoppingEntry) => e.photos.map((p): StripPhoto => ({ key: p.id, photoId: p.photoId }));

/**
 * The entries of a list: those without a group, the groups, then "Erledigt" with the ticked ones that were put away; one
 * just ticked only turns grey. Memoised, since the page
 * draws itself anew with every letter typed into its field.
 */
export const ShoppingEntries = memo(function ShoppingEntries({
  listId,
  view,
  editing,
  naming,
  made,
  onEdit,
  onForget,
  onFinish,
  onTick,
  selecting,
  chosen,
  onSelect,
  onEndSelection,
  onToggle,
  unfolded,
  onUnfold,
  picking,
  picked,
  onPick,
  onStartPicking,
  onEndPicking,
}: {
  listId: string;
  view: ShoppingListView;
  /** The entry or group in the field, or the entry a line in it is the same as. */
  editing: string | null;
  /** The chosen entries wait for the name of their group: nothing is dragged. */
  naming: boolean;
  /** The entry or group made or shown last, while it is there: its group stands open. */
  made: string | null;
  onEdit: Field['open'];
  onForget: Field['forget'];
  onFinish: Field['finish'];
  /** An entry was ticked, or a tick taken back. */
  onTick: () => void;
  selecting: boolean;
  chosen: ReadonlySet<string>;
  onSelect: () => void;
  onEndSelection: () => void;
  onToggle: ReturnType<typeof useSelection>['toggle'];
  /** The entries whose photos are open. */
  unfolded: ReadonlySet<string>;
  onUnfold: (id: string) => void;
  /** Photos are being chosen: `picked`, their ids. Never together with a selection of entries. */
  picking: boolean;
  picked: ReadonlySet<string>;
  onPick: ReturnType<typeof useSelection>['toggle'];
  onStartPicking: () => void;
  onEndPicking: () => void;
}) {
  const db = useDb();
  const [closed, setClosed] = useState(() => readExpanded(SHOPPING_CLOSED));
  const [seen, setSeen] = useState(made);
  if (seen !== made) {
    setSeen(made);
    setClosed(readExpanded(SHOPPING_CLOSED));
  }
  const [big, setBig] = useState<{ entry: string; photo: string } | null>(null);
  const viewed = big && allEntries(view).find((e) => e.item.id === big.entry);
  const doneKey = `done:${listId}`;
  const setOpen = (id: string, open: boolean) => {
    setGroupExpanded(id, !open, SHOPPING_CLOSED);
    setClosed(readExpanded(SHOPPING_CLOSED));
  };

  const entries = useMemo(() => new Map(placedEntries(view).map((e) => [e.item.id, e])), [view]);
  const entryOfPhoto = useMemo(
    () => new Map(allEntries(view).flatMap((e) => e.photos.map((p) => [p.id, e.item.id] as const))),
    [view],
  );
  const groups = useMemo(
    () => new Map(view.groups.map(({ group }) => [shoppingGroupKey(group.id), group])),
    [view],
  );
  const sections = useMemo((): SortSection[] => {
    const ids = (list: readonly ShoppingEntry[]) => list.map((e) => e.item.id);
    return [
      { head: null, rows: ids(view.ungrouped) },
      ...view.groups.map(({ group, entries: own }) => ({
        head: shoppingGroupKey(group.id),
        rows: ids(own),
        closed: closed.has(group.id),
      })),
    ];
  }, [view, closed]);

  async function move({ order, moved, head }: SortDrop) {
    const undo = await attempt(listId, () => moveShoppingRows(db, listId, order, moved));
    if (moved.length > 1) onEndSelection();
    const rows = moved.flatMap((key) => entries.get(key) ?? []);
    const group = head === null ? undefined : groups.get(head);
    const groupOf = (e: ShoppingEntry) => sections.find((s) => s.rows.includes(e.item.id))?.head ?? null;
    const changed = rows.some((e) => groupOf(e) !== head);
    remember(db, listId, changed ? movedMessage(rows, group?.name ?? null) : 'Reihenfolge geändert', undo);
  }

  async function dissolve(group: ShoppingGroup) {
    onForget([group.id]);
    const undo = await attempt(listId, () => dissolveShoppingGroup(db, group.id));
    remember(db, listId, `„${group.name}“ aufgelöst`, undo);
  }

  /** "Alle" or "Keine" at a head while selecting. */
  const chooseAll = (name: string, own: readonly ShoppingEntry[]) => {
    const all = own.every((e) => chosen.has(e.item.id));
    return (
      <TextLink
        tone="quiet"
        aria-label={`${name} ${all ? 'abwählen' : 'auswählen'}`}
        onClick={() =>
          onToggle(
            own.map((e) => e.item.id),
            !all,
          )
        }
      >
        {all ? 'Keine' : 'Alle'}
      </TextLink>
    );
  };

  const rows = (list: readonly ShoppingEntry[], label: string, sortable: boolean) => (
    <ItemList onPage lines="all" label={label}>
      {list.map((e) => {
        const { id, text } = e.item;
        return (
          <CheckItemRow
            key={id}
            data-entry={id}
            sortKey={sortable ? id : undefined}
            text={text}
            done={e.doneAt !== null}
            onDone={(done) => {
              onTick();
              void tickEntries(db, listId, [e], done);
            }}
            onEdit={() => onEdit('entry', id, text)}
            editing={editing === id}
            resting={picking}
            leading={
              e.photos.length > 0 && (
                <PhotoThumbsToggle
                  photos={stripOf(e)}
                  name={text}
                  open={unfolded.has(id)}
                  onToggle={() => onUnfold(id)}
                  controls={`photos-${id}`}
                />
              )
            }
            details={
              e.photos.length > 0 &&
              unfolded.has(id) && (
                <PhotoThumbs
                  id={`photos-${id}`}
                  photos={stripOf(e)}
                  name={text}
                  onOpen={(photo) => setBig({ entry: id, photo })}
                  draggable={sortable && !selecting}
                  select={{
                    active: picking,
                    chosen: picked,
                    onCheck: (photo, on) => onPick([photo], on),
                  }}
                />
              )
            }
            onDelete={() => {
              onForget([id]);
              void removeEntries(db, listId, [e]);
            }}
            select={{
              active: selecting,
              checked: chosen.has(id),
              onCheck: (on) => onToggle([id], on),
              label: `„${text}“ auswählen`,
            }}
          />
        );
      })}
    </ItemList>
  );

  return (
    <>
      <SortableList
        sections={sections}
        chosen={selecting ? chosen : undefined}
        disabled={naming || picking}
        onMove={move}
        onHold={(id) => {
          onToggle([id], true);
          if (selecting) return;
          void onFinish();
          onSelect();
          return onEndSelection;
        }}
        photos={{
          chosen: picking ? picked : undefined,
          entryOf: (photo) => entryOfPhoto.get(photo),
          onDrop: async (photos, id) => {
            onEndPicking();
            const target = entries.get(id);
            if (target) await movePhotos(db, listId, photos, target.item);
          },
          onHold: (photo) => {
            onPick([photo], true);
            if (picking) return;
            void onFinish();
            onStartPicking();
            return onEndPicking;
          },
        }}
      >
        {(shown) =>
          shown.map(({ head, rows: keys }) => {
            const own = keys.flatMap((key) => entries.get(key) ?? []);
            if (own.length === 0) return null;
            const group = head === null ? undefined : groups.get(head);
            if (!group) return <div key="none">{rows(own, 'Ohne Gruppe', true)}</div>;
            const { id, name } = group;
            const isClosed = closed.has(id);
            // What is left to get, as with a list in the overview; nothing: no number.
            const left = own.filter((e) => e.doneAt === null).length;
            return (
              <Collapsible key={id} open={!isClosed} onOpenChange={(open) => setOpen(id, open)}>
                <SortableHead id={shoppingGroupKey(id)} name={name} closed={isClosed}>
                  <SectionToggle
                    onPage
                    data-entry={id}
                    count={isClosed && left > 0 ? left : undefined}
                    editing={editing === id}
                    action={
                      selecting ? (
                        chooseAll(name, own)
                      ) : picking ? undefined : (
                        <HeadMenu
                          label={`Aktionen für ${name}`}
                          items={[
                            {
                              kind: 'edit',
                              label: 'Umbenennen',
                              toField: true,
                              onSelect: () => onEdit('group', id, name),
                            },
                            {
                              kind: 'arrange',
                              label: 'Gruppe auflösen',
                              icon: IconUngroup,
                              onSelect: () => dissolve(group),
                            },
                          ]}
                        />
                      )
                    }
                  >
                    {name}
                  </SectionToggle>
                </SortableHead>
                <CollapsibleContent>{rows(own, name, true)}</CollapsibleContent>
              </Collapsible>
            );
          })
        }
      </SortableList>
      {view.hidden.length > 0 && (
        <Collapsible open={!closed.has(doneKey)} onOpenChange={(open) => setOpen(doneKey, open)}>
          <SectionToggle
            onPage
            plain
            count={view.hidden.length}
            action={selecting ? chooseAll('Erledigt', view.hidden) : undefined}
          >
            Erledigt
          </SectionToggle>
          <CollapsibleContent>{rows(view.hidden, 'Erledigt', false)}</CollapsibleContent>
        </Collapsible>
      )}
      {big && viewed && (
        <PhotoViewerOverlay
          title={viewed.item.text}
          photos={stripOf(viewed)}
          shown={big.photo}
          onShow={(photo) => setBig({ ...big, photo })}
          onClose={() => setBig(null)}
        />
      )}
    </>
  );
});
