import { shoppingListName, type ShoppingGroup } from '@ft/shared';
import { useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useRef } from 'react';
import { useDb } from '@/app/session';
import { EntryComposer, type EntryComposerHandle } from '@/components/EntryComposer';
import { HeadMenu } from '@/components/HeadMenu';
import { IconSelect, IconShopping } from '@/components/icons';
import { NameTitle } from '@/components/NameTitle';
import { NotFoundPage } from '@/components/NotFoundPage';
import { EmptyState, Page } from '@/components/Page';
import { RecordTitle } from '@/components/RecordTitle';
import { SelectionClose } from '@/components/SelectionClose';
import {
  createShoppingGroup,
  deleteDoneShoppingEntries,
  deleteShoppingLists,
  moveShoppingEntriesToGroup,
  readShoppingDraft,
  renameShoppingList,
} from '@/db/shopping';
import { useKeepVisible } from '@/hooks/useKeepVisible';
import { useSelection } from '@/hooks/useSelection';
import { fmtShoppingEntries } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { attempt, movedMessage, notifyDone, removeEntries } from './actions';
import { GroupDialog } from './GroupDialog';
import { ShoppingEntries } from './ShoppingEntries';
import { useEntryField } from './useEntryField';
import {
  entriesOf,
  useLeaveShoppingList,
  useShoppingList,
  useTicks,
  type OpenShoppingList,
} from './useShoppingList';

/** One shopping list, also a new one that is only its draft. */
export function ShoppingListPage() {
  const { listId } = useParams({ from: '/authed/shopping/$listId' });
  const db = useDb();
  const found = useShoppingList(listId);
  const draft = useLiveQuery(async () => (await readShoppingDraft(db, listId))?.text ?? '', [db, listId]);
  // Read from the device: nothing while it reads.
  if (found === undefined || draft === undefined) return null;
  if (!found) return <NotFoundPage title="Einkaufsliste" what="Einkaufsliste nicht gefunden" />;
  return <ListView key={listId} listId={listId} {...found} draft={draft} />;
}

/**
 * The open list: its name as the title, the entries (`ShoppingEntries`) and the one field at its foot
 * (`useEntryField`), which writes new entries, changes an entry or the name of a group and names a new group. While
 * selecting the field is gone and the ⋯ beside the X holds the actions.
 */
function ListView({ listId, list, view, draft }: OpenShoppingList & { listId: string; draft: string }) {
  const db = useDb();
  const router = useRouter();
  const navigate = useNavigate();
  const { active: selecting, chosen, start, end, toggle } = useSelection();
  const { shown, tick } = useTicks(view);
  const entries = entriesOf(view);
  // An entry deleted on another device meanwhile drops out by itself.
  const selected = entries.filter((e) => chosen.has(e.item.id));
  const selectedIds = selected.map((e) => e.item.id);
  const composer = useRef<EntryComposerHandle>(null);
  const field = useEntryField({
    composer,
    listId,
    start: draft,
    view,
    onNewGroup: (text) => void newGroup(text),
  });
  const { cancel, finish, setAdded } = field;
  const naming = field.target.for === 'newGroup';
  const addedIsOpen = entries.some((e) => e.item.id === field.added && e.doneAt === null);
  const addedIsGroup = view.groups.some((g) => g.group.id === field.added);
  useKeepVisible(field.editing ?? (addedIsOpen || addedIsGroup ? field.added : null));
  useLeaveShoppingList(listId);

  /** Ends the selection, also while its new group waits for a name. */
  const endSelection = useCallback(() => {
    end();
    cancel();
  }, [end, cancel]);
  const name = list ? shoppingListName(list) : '';

  async function newGroup(text: string) {
    endSelection();
    const made = await attempt(() => createShoppingGroup(db, listId, text, selectedIds));
    if (!made?.id) return;
    setAdded(made.id);
    notifyDone(db, `„${text.trim()}“ angelegt`, made.undo);
  }

  async function moveTo(group: ShoppingGroup | null) {
    endSelection();
    const undo = await attempt(() => moveShoppingEntriesToGroup(db, listId, selectedIds, group?.id ?? null));
    notifyDone(db, movedMessage(selected, group?.name ?? null), undo);
  }

  async function removeDone() {
    field.forget(view.done.map((e) => e.item.id));
    const undo = await attempt(() => deleteDoneShoppingEntries(db, listId));
    notifyDone(db, `${fmtShoppingEntries(view.done.map((e) => e.item.text))} gelöscht`, undo);
  }

  async function removeList() {
    cancel();
    const undo = await attempt(() => deleteShoppingLists(db, [listId]));
    if (!undo) return;
    notifyDone(db, `„${name}“ gelöscht`, undo);
    goBackOr(router.history, 1, () => void navigate({ to: '/shopping', replace: true }));
  }

  return (
    <Page
      title="Einkaufsliste"
      back="/shopping"
      withTabBar={false}
      followKeyboard
      actions={
        selecting ? (
          !naming && (
            <>
              <HeadMenu
                label="Aktionen für die Auswahl"
                size="page"
                items={[
                  {
                    kind: 'arrange',
                    label: 'Gruppieren',
                    disabled: selected.length === 0,
                    dialog: (state) => (
                      <GroupDialog
                        {...state}
                        groups={view.allGroups}
                        canLeave={selected.some((e) => view.allGroups.some((g) => g.id === e.item.groupId))}
                        onPick={(group) => void moveTo(group)}
                        onNew={() => field.open({ for: 'newGroup' }, '')}
                      />
                    ),
                  },
                  {
                    kind: 'view',
                    label: 'Alle auswählen',
                    icon: IconSelect,
                    disabled: selected.length === entries.length,
                    onSelect: () =>
                      toggle(
                        entries.map((e) => e.item.id),
                        true,
                      ),
                  },
                  {
                    kind: 'destructive',
                    label:
                      selected.length === 1
                        ? '1 Eintrag löschen'
                        : `${selected.length || ''} Einträge löschen`.trim(),
                    disabled: selected.length === 0,
                    onSelect: async () => {
                      endSelection();
                      await removeEntries(db, selected);
                    },
                  },
                ]}
              />
              <SelectionClose onClose={endSelection} />
            </>
          )
        ) : (
          <HeadMenu
            label="Aktionen für die Liste"
            size="page"
            items={[
              {
                kind: 'view',
                label: 'Auswählen',
                icon: IconSelect,
                disabled: entries.length === 0,
                onSelect: () => {
                  finish();
                  start();
                },
              },
              {
                kind: 'destructive',
                label: 'Erledigte löschen',
                disabled: view.done.length === 0,
                onSelect: removeDone,
              },
              // A new list has nothing to delete yet.
              list && { kind: 'destructive', label: 'Liste löschen', onSelect: removeList },
            ]}
          />
        )
      }
      footer={
        (!selecting || naming) && (
          <EntryComposer
            ref={composer}
            label={field.label}
            placeholder={field.label}
            value={field.text}
            maxLength={field.maxLength}
            onChange={field.onChange}
            onSubmit={field.submit}
            // A change that was emptied is sent as well: it changes nothing and closes.
            canSubmit={
              field.editing !== null || (field.text.trim() !== '' && (!naming || selected.length > 0))
            }
            onCancel={field.target.for === 'new' ? undefined : cancel}
          />
        )
      }
    >
      {selecting ? (
        <RecordTitle onList name={name} />
      ) : (
        <NameTitle
          onList
          name={list?.name ?? ''}
          empty="Neue Liste"
          onRename={async (next) => {
            notifyDone(db, 'Umbenannt', await renameShoppingList(db, listId, next));
          }}
        />
      )}
      {entries.length === 0 && <EmptyState icon={<IconShopping />} title="Noch keine Einträge" />}
      <ShoppingEntries
        listId={listId}
        view={shown}
        editing={field.editing}
        naming={naming}
        onOpen={field.open}
        onForget={field.forget}
        onFinish={finish}
        onTick={tick}
        selecting={selecting}
        chosen={chosen}
        onSelect={start}
        onEndSelection={endSelection}
        onToggle={toggle}
      />
    </Page>
  );
}
