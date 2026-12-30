import { shoppingListName, type ShoppingList } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { EditButton } from '@/components/EditButton';
import { EntryComposer, type EntryComposerHandle } from '@/components/EntryComposer';
import { HeadMenu } from '@/components/HeadMenu';
import { IconAccess, IconAdd, IconSelect, IconShopping } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { EmptyState, Page } from '@/components/Page';
import { SelectionActions } from '@/components/SelectionActions';
import { SelectionClose } from '@/components/SelectionClose';
import { SortableList } from '@/components/Sortable';
import { UndoButton } from '@/components/UndoButton';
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
import { useSelectionBack } from '@/hooks/useSelectionBack';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtShoppingCounts } from '@/lib/format';
import { ALL_LISTS, attempt, remember } from './actions';
import { ProblemNote } from './ProblemNote';
import { changeProps, useShoppingChange } from './useEntryField';
import { useShoppingUndo } from './useShoppingUndo';

/**
 * Mehr → Einkaufslisten: the lists in their own order; a tap opens, a swipe left deletes (undo, trash), a press drags,
 * and holding selects, like the entries of a list (`ShoppingListPage`). The pencil of a list
 * brings its name into the field at the foot, which stands there only meanwhile.
 */
export function ShoppingListsPage() {
  const db = useDb();
  const navigate = useNavigate();
  const { busy, run } = useSubmitting();
  const { active: selecting, chosen, start, end, toggle } = useSelection();
  const lists = useLiveQuery(() => readShoppingLists(db), [db]);
  const composer = useRef<EntryComposerHandle>(null);
  const field = useShoppingChange(composer, ALL_LISTS);
  /** The list taken back last. */
  const [returned, setReturned] = useState<string | null>(null);
  const taking = useShoppingUndo(ALL_LISTS, setReturned);
  // Deleted on another device meanwhile: there is nothing to name any more.
  const change = lists?.some((l) => l.id === field.change?.id) ? field.change : null;
  useKeepVisible({
    editing: change?.id ?? null,
    added: lists?.some((l) => l.id === returned) ? returned : null,
  });
  const counts = useLiveQuery(() => readShoppingCounts(db), [db]);
  const selected = lists?.filter((l) => chosen.has(l.id)) ?? [];
  const back = useSelectionBack(selected.length > 0, end);
  const sections = useMemo(() => [{ head: null, rows: lists?.map((l) => l.id) ?? [] }], [lists]);
  // Read from the device: nothing while it reads.
  if (!lists || !counts) return null;

  async function remove(gone: readonly ShoppingList[]) {
    field.forget(gone.map((l) => l.id));
    const undo = await attempt(ALL_LISTS, () =>
      deleteShoppingLists(
        db,
        gone.map((l) => l.id),
      ),
    );
    remember(
      db,
      ALL_LISTS,
      gone.length === 1 ? `„${shoppingListName(gone[0]!)}“ gelöscht` : `${fmt0(gone.length)} Listen gelöscht`,
      undo,
    );
  }

  function select() {
    void field.finish();
    start();
  }

  return (
    <Page
      title="Einkaufslisten"
      back="/more"
      onBack={back}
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
              ]}
            />
            <SelectionClose onClose={end} />
          </>
        ) : (
          <>
            <UndoButton {...taking} />
            <HeadMenu
              label="Aktionen für Einkaufslisten"
              size="page"
              items={[
                lists.length > 0 && { kind: 'view', label: 'Auswählen', icon: IconSelect, onSelect: select },
                { kind: 'view', label: 'Zugänge', icon: IconAccess, link: { to: '/shopping/access' } },
              ]}
            />
          </>
        )
      }
      footer={
        <>
          <ProblemNote scope={ALL_LISTS} />
          {selecting ? (
            <SelectionActions
              disabled={selected.length === 0}
              onDelete={() => {
                end();
                void remove(selected);
              }}
            />
          ) : change ? (
            <EntryComposer
              ref={composer}
              {...changeProps(change, field)}
              onSubmit={() => void field.finish()}
              canSubmit
            />
          ) : (
            <Button
              size="lg"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  const listId = await attempt(ALL_LISTS, () => startNewShoppingList(db));
                  if (listId) await navigate({ to: '/shopping/$listId', params: { listId } });
                })
              }
            >
              <IconAdd aria-hidden /> Neue Liste
            </Button>
          )}
        </>
      }
    >
      {lists.length === 0 && <EmptyState icon={<IconShopping />} title="Noch keine Einkaufslisten" />}
      <SortableList
        sections={sections}
        chosen={selecting ? chosen : undefined}
        onMove={async ({ order, moved }) => {
          const undo = await attempt(ALL_LISTS, () => moveShoppingLists(db, order, moved));
          remember(db, ALL_LISTS, 'Reihenfolge geändert', undo);
          if (moved.length > 1) end();
        }}
        onHold={(id) => {
          toggle([id], true);
          if (selecting) return;
          select();
          return end;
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
