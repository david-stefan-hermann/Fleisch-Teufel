import { shoppingListName, type ShoppingList } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useRef } from 'react';
import { useDb } from '@/app/session';
import { EditButton } from '@/components/EditButton';
import { EntryComposer, type EntryComposerHandle } from '@/components/EntryComposer';
import { HeadMenu } from '@/components/HeadMenu';
import { IconAccess, IconAdd, IconSelect, IconShopping } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { EmptyState, Page } from '@/components/Page';
import { SelectionClose } from '@/components/SelectionClose';
import { SortableList } from '@/components/Sortable';
import { Button } from '@/components/ui/button';
import {
  deleteShoppingLists,
  moveShoppingLists,
  readShoppingCounts,
  readShoppingLists,
  startNewShoppingList,
} from '@/db/shopping';
import { useKeepVisible } from '@/hooks/useKeepVisible';
import { useSelection } from '@/hooks/useSelection';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtShoppingCounts } from '@/lib/format';
import { attempt, notifyDone } from './actions';
import { changeProps, useShoppingChange } from './useEntryField';

/**
 * Mehr → Einkaufslisten: the lists in their own order; a tap opens, a swipe left deletes (undo, trash), a press drags,
 * and letting go without having moved selects, like the entries of a list (`ShoppingListPage`). The pencil of a list
 * brings its name into the field at the foot, which stands there only meanwhile.
 */
export function ShoppingListsPage() {
  const db = useDb();
  const navigate = useNavigate();
  const { busy, run } = useSubmitting();
  const { active: selecting, chosen, start, end, toggle } = useSelection();
  const lists = useLiveQuery(() => readShoppingLists(db), [db]);
  const composer = useRef<EntryComposerHandle>(null);
  const field = useShoppingChange(composer);
  // Deleted on another device meanwhile: there is nothing to name any more.
  const change = lists?.some((l) => l.id === field.change?.id) ? field.change : null;
  useKeepVisible({ editing: change?.id ?? null, added: null });
  const counts = useLiveQuery(() => readShoppingCounts(db), [db]);
  const sections = useMemo(() => [{ head: null, rows: lists?.map((l) => l.id) ?? [] }], [lists]);
  // Read from the device: nothing while it reads.
  if (!lists || !counts) return null;
  const selected = lists.filter((l) => chosen.has(l.id));

  async function remove(gone: readonly ShoppingList[]) {
    field.forget(gone.map((l) => l.id));
    const undo = await attempt(() =>
      deleteShoppingLists(
        db,
        gone.map((l) => l.id),
      ),
    );
    notifyDone(
      db,
      gone.length === 1 ? `„${shoppingListName(gone[0]!)}“ gelöscht` : `${fmt0(gone.length)} Listen gelöscht`,
      undo,
    );
  }

  function select() {
    field.finish();
    start();
  }

  return (
    <Page
      title="Einkaufslisten"
      back="/more"
      withTabBar={false}
      followKeyboard
      actions={
        selecting ? (
          <>
            <HeadMenu
              label="Aktionen für die Auswahl"
              size="page"
              items={[
                {
                  kind: 'view',
                  label: 'Alle auswählen',
                  icon: IconSelect,
                  disabled: selected.length === lists.length,
                  onSelect: () =>
                    toggle(
                      lists.map((l) => l.id),
                      true,
                    ),
                },
                {
                  kind: 'destructive',
                  label:
                    selected.length === 1
                      ? '1 Liste löschen'
                      : `${selected.length || ''} Listen löschen`.trim(),
                  disabled: selected.length === 0,
                  onSelect: async () => {
                    end();
                    await remove(selected);
                  },
                },
              ]}
            />
            <SelectionClose onClose={end} />
          </>
        ) : (
          <HeadMenu
            label="Aktionen für Einkaufslisten"
            size="page"
            items={[
              lists.length > 0 && { kind: 'view', label: 'Auswählen', icon: IconSelect, onSelect: select },
              { kind: 'view', label: 'Zugänge', icon: IconAccess, link: { to: '/shopping/access' } },
            ]}
          />
        )
      }
      footer={
        !selecting &&
        (change ? (
          <EntryComposer ref={composer} {...changeProps(change, field)} onSubmit={field.finish} canSubmit />
        ) : (
          <Button
            size="lg"
            busy={busy}
            onClick={() =>
              void run(async () => {
                const listId = await startNewShoppingList(db);
                await navigate({ to: '/shopping/$listId', params: { listId } });
              })
            }
          >
            <IconAdd aria-hidden /> Neue Liste
          </Button>
        ))
      }
    >
      {lists.length === 0 && <EmptyState icon={<IconShopping />} title="Noch keine Einkaufslisten" />}
      <SortableList
        sections={sections}
        chosen={selecting ? chosen : undefined}
        onMove={async ({ order, moved }) => {
          notifyDone(db, 'Reihenfolge geändert', await moveShoppingLists(db, order, moved));
          if (moved.length > 1) end();
        }}
        onHold={(id) => {
          select();
          toggle([id], !chosen.has(id));
        }}
      >
        {([shown]) => (
          <ItemList onPage lines="all" label="Einkaufslisten">
            {shown?.rows.map((id) => {
              const list = lists.find((l) => l.id === id);
              if (!list) return null;
              const name = shoppingListName(list);
              return (
                <ItemRow
                  key={id}
                  data-entry={id}
                  sortKey={id}
                  onPage
                  to={{ to: '/shopping/$listId', params: { listId: id } }}
                  title={name}
                  subtitle={fmtShoppingCounts(counts.get(id))}
                  editing={change?.id === id}
                  trailing={
                    !selecting && <EditButton name={name} onClick={() => field.open('list', id, list.name)} />
                  }
                  onDelete={() => void remove([list])}
                  select={{
                    active: selecting,
                    checked: chosen.has(id),
                    onCheck: (on) => toggle([id], on),
                    label: `„${name}“ auswählen`,
                  }}
                />
              );
            })}
          </ItemList>
        )}
      </SortableList>
    </Page>
  );
}
