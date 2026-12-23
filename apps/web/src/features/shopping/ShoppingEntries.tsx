import { shoppingGroupKey, type ShoppingEntry, type ShoppingGroup, type ShoppingListView } from '@ft/shared';
import { memo, useMemo, useState } from 'react';
import { useDb } from '@/app/session';
import { CheckItemRow } from '@/components/CheckItemRow';
import { HeadMenu } from '@/components/HeadMenu';
import { IconUngroup } from '@/components/icons';
import { ItemList } from '@/components/ItemRow';
import { SortableHead, SortableList, type SortDrop } from '@/components/Sortable';
import type { SortSection } from '@/components/sortOrder';
import { SectionToggle, TextLink } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { dissolveShoppingGroup, moveShoppingRows } from '@/db/shopping';
import type { useSelection } from '@/hooks/useSelection';
import { readExpanded, setGroupExpanded, SHOPPING_CLOSED } from '@/lib/expandedGroups';
import { attempt, movedMessage, notifyDone, removeEntries } from './actions';
import type { useEntryField } from './useEntryField';

type Field = ReturnType<typeof useEntryField>;

/**
 * The entries of a list: those without a group, the groups with an open entry, then "Erledigt". Memoised, since the page
 * draws itself anew with every letter typed into its field.
 */
export const ShoppingEntries = memo(function ShoppingEntries({
  listId,
  view,
  editing,
  naming,
  onOpen,
  onForget,
  onFinish,
  onTick,
  selecting,
  chosen,
  onSelect,
  onEndSelection,
  onToggle,
}: {
  listId: string;
  view: ShoppingListView;
  /** The entry or group in the field. */
  editing: string | null;
  /** The chosen entries wait for the name of their group: nothing is dragged. */
  naming: boolean;
  onOpen: Field['open'];
  onForget: Field['forget'];
  onFinish: Field['finish'];
  onTick: (entry: ShoppingEntry, done: boolean) => void;
  selecting: boolean;
  chosen: ReadonlySet<string>;
  onSelect: () => void;
  onEndSelection: () => void;
  onToggle: ReturnType<typeof useSelection>['toggle'];
}) {
  const db = useDb();
  const [closed, setClosed] = useState(() => readExpanded(SHOPPING_CLOSED));
  const doneKey = `done:${listId}`;
  const setOpen = (id: string, open: boolean) => {
    setGroupExpanded(id, !open, SHOPPING_CLOSED);
    setClosed(readExpanded(SHOPPING_CLOSED));
  };

  const entries = useMemo(
    () => new Map([...view.ungrouped, ...view.groups.flatMap((g) => g.entries)].map((e) => [e.item.id, e])),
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
    const undo = await moveShoppingRows(db, listId, order, moved);
    if (moved.length > 1) onEndSelection();
    const rows = moved.flatMap((key) => entries.get(key) ?? []);
    const group = head === null ? undefined : groups.get(head);
    const groupOf = (e: ShoppingEntry) => sections.find((s) => s.rows.includes(e.item.id))?.head ?? null;
    const changed = rows.some((e) => groupOf(e) !== head);
    notifyDone(db, changed ? movedMessage(rows, group?.name ?? null) : 'Reihenfolge geändert', undo);
  }

  async function dissolve(group: ShoppingGroup) {
    onForget([group.id]);
    const undo = await attempt(() => dissolveShoppingGroup(db, group.id));
    notifyDone(db, `„${group.name}“ aufgelöst`, undo);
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
            onDone={(done) => onTick(e, done)}
            onOpen={() => onOpen({ for: 'entry', id }, text)}
            editing={editing === id}
            onDelete={() => {
              onForget([id]);
              void removeEntries(db, [e]);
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
        disabled={naming}
        onMove={move}
        onHold={(id) => {
          onFinish();
          onSelect();
          onToggle([id], !chosen.has(id));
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
            return (
              <Collapsible key={id} open={!isClosed} onOpenChange={(open) => setOpen(id, open)}>
                <SortableHead id={shoppingGroupKey(id)} name={name} closed={isClosed}>
                  <SectionToggle
                    onPage
                    data-entry={id}
                    count={isClosed ? own.length : undefined}
                    onName={selecting ? undefined : () => onOpen({ for: 'group', id }, name)}
                    editing={editing === id}
                    action={
                      selecting ? (
                        chooseAll(name, own)
                      ) : (
                        <HeadMenu
                          label={`Aktionen für ${name}`}
                          items={[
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
      {view.done.length > 0 && (
        <Collapsible open={!closed.has(doneKey)} onOpenChange={(open) => setOpen(doneKey, open)}>
          <SectionToggle
            onPage
            count={view.done.length}
            action={selecting ? chooseAll('Erledigt', view.done) : undefined}
          >
            Erledigt
          </SectionToggle>
          <CollapsibleContent>{rows(view.done, 'Erledigt', false)}</CollapsibleContent>
        </Collapsible>
      )}
    </>
  );
});
