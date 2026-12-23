import { shoppingListName, type ShoppingGroup } from '@ft/shared';
import { useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { EntryComposer, type EntryComposerHandle } from '@/components/EntryComposer';
import { FileInput } from '@/components/FileInput';
import { HeadMenu, type HeadMenuItem } from '@/components/HeadMenu';
import { IconCamera, IconFile, IconLibrary, IconSearch, IconSelect, IconShopping } from '@/components/icons';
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
import { useAiStatus } from '@/hooks/useAiStatus';
import { useKeepVisible } from '@/hooks/useKeepVisible';
import { useSelection } from '@/hooks/useSelection';
import { today } from '@/lib/day';
import { fmtPhotos, fmtShoppingEntries } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { formatInto } from '@/lib/into';
import { attempt, movedMessage, movePhotos, notifyDone, removeEntries, removePhotos } from './actions';
import { GroupDialog } from './GroupDialog';
import { PhotoTargetDialog } from './PhotoTargetDialog';
import { ShoppingEntries } from './ShoppingEntries';
import { sortableItems, sortWithAi } from './sortWithAi';
import { useEntryField } from './useEntryField';
import {
  entriesOf,
  useLeaveShoppingList,
  useShoppingList,
  useTicks,
  type OpenShoppingList,
} from './useShoppingList';
import { useWaitingPhotos } from './useWaitingPhotos';

/** What "Dateien" offers: named by their endings, so a system with a file app opens that and not the photo library. */
const IMAGE_FILES = '.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.avif';

/** One shopping list, also a new one that is only its draft. */
export function ShoppingListPage() {
  const { listId } = useParams({ from: '/authed/shopping/$listId' });
  const db = useDb();
  useLeaveShoppingList(listId);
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
 * selecting the field is gone and the ⋯ beside the X holds the actions; photos are chosen the same way, never together
 * with entries.
 */
function ListView({ listId, list, view, draft }: OpenShoppingList & { listId: string; draft: string }) {
  const db = useDb();
  const router = useRouter();
  const navigate = useNavigate();
  const { active: selecting, chosen, start, end, toggle } = useSelection();
  const {
    active: picking,
    chosen: picked,
    start: startPicking,
    end: endPicking,
    toggle: pick,
  } = useSelection();
  const { shown, tick } = useTicks(view);
  const waiting = useWaitingPhotos(listId);
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(() => new Set());
  const unfold = useCallback(
    (id: string) =>
      setUnfolded((all) => {
        const next = new Set(all);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const ai = useAiStatus();
  const [sorting, setSorting] = useState(false);
  const entries = entriesOf(view);
  // An entry deleted on another device meanwhile drops out by itself.
  const selected = entries.filter((e) => chosen.has(e.item.id));
  const selectedIds = selected.map((e) => e.item.id);
  const withPhotos = entries.filter((e) => e.photos.length > 0);
  const photoIds = withPhotos.flatMap((e) => e.photos.map((p) => p.id));
  const pickedIds = photoIds.filter((id) => picked.has(id));
  const holders = withPhotos.filter((e) => e.photos.some((p) => picked.has(p.id)));
  /** The one entry that holds all picked photos: no target for them. */
  const source = holders.length === 1 ? holders[0]!.item.id : null;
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
  const writesNew = field.target.for === 'new';
  const addedIsOpen = entries.some((e) => e.item.id === field.added && e.doneAt === null);
  const addedIsGroup = view.groups.some((g) => g.group.id === field.added);
  useKeepVisible(field.editing ?? (addedIsOpen || addedIsGroup ? field.added : null));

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

  /** The one AI action, for the whole list or the chosen entries; the page goes on meanwhile. */
  const aiItem = (only: readonly string[] | null): HeadMenuItem | false =>
    ai !== 'off' && {
      kind: 'ai',
      label: 'Mit KI gruppieren und sortieren',
      disabled:
        ai !== 'on' || sorting || !sortableItems(view).some((item) => !only || only.includes(item.id)),
      note: ai === 'offline' ? 'Offline' : sorting ? 'Läuft' : undefined,
      onSelect: () => {
        if (only) endSelection();
        setSorting(true);
        void attempt(() => sortWithAi(db, listId, only && new Set(only))).finally(() => setSorting(false));
      },
    };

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
                  aiItem(selectedIds),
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
        ) : picking ? (
          <>
            <HeadMenu
              label="Aktionen für die Fotos"
              size="page"
              items={[
                {
                  kind: 'arrange',
                  label: 'Verschieben',
                  // Without another open entry there is nowhere to go.
                  disabled:
                    pickedIds.length === 0 || !entries.some((e) => e.doneAt === null && e.item.id !== source),
                  dialog: (state) => (
                    <PhotoTargetDialog
                      {...state}
                      view={view}
                      source={source}
                      onPick={(entry) => {
                        endPicking();
                        void movePhotos(db, pickedIds, entry);
                      }}
                    />
                  ),
                },
                {
                  kind: 'view',
                  label: 'Alle auswählen',
                  icon: IconSelect,
                  disabled: pickedIds.length === photoIds.length,
                  onSelect: () => pick(photoIds, true),
                },
                {
                  kind: 'destructive',
                  label: pickedIds.length > 0 ? `${fmtPhotos(pickedIds.length)} löschen` : 'Fotos löschen',
                  disabled: pickedIds.length === 0,
                  onSelect: async () => {
                    endPicking();
                    await removePhotos(db, pickedIds);
                  },
                },
              ]}
            />
            <SelectionClose onClose={endPicking} />
          </>
        ) : (
          <HeadMenu
            label="Aktionen für die Liste"
            size="page"
            working={sorting}
            items={[
              aiItem(null),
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
              photoIds.length > 0 && {
                kind: 'view',
                label: 'Fotos auswählen',
                icon: IconLibrary,
                onSelect: () => {
                  finish();
                  setUnfolded(new Set(withPhotos.map((e) => e.item.id)));
                  startPicking();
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
        ((!selecting && !picking) || naming) && (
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
              field.editing !== null ||
              (writesNew
                ? !waiting.reading && (field.text.trim() !== '' || waiting.photos.length > 0)
                : field.text.trim() !== '' && selected.length > 0)
            }
            // Unsent photos wait aside while something is changed.
            photos={writesNew ? waiting.photos : undefined}
            onRemovePhoto={waiting.remove}
            menu={[
              { label: 'Fotos', icon: IconLibrary, onSelect: () => library.current?.click() },
              { label: 'Kamera', icon: IconCamera, onSelect: () => camera.current?.click() },
              { label: 'Dateien', icon: IconFile, onSelect: () => files.current?.click() },
              {
                label: 'Suchen',
                icon: IconSearch,
                onSelect: () =>
                  void navigate({
                    to: '/add',
                    search: { date: today(), meal: 0, into: formatInto({ kind: 'shopping', listId }) },
                  }),
              },
            ]}
            onCancel={writesNew ? undefined : cancel}
          />
        )
      }
    >
      {selecting || picking ? (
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
        unfolded={unfolded}
        onUnfold={unfold}
        picking={picking}
        picked={picked}
        onPick={pick}
        onStartPicking={startPicking}
        onEndPicking={endPicking}
      />
      <FileInput ref={library} accept="image/*" multiple onFiles={waiting.add} />
      <FileInput ref={camera} accept="image/*" capture="environment" onFiles={waiting.add} />
      <FileInput ref={files} accept={IMAGE_FILES} multiple onFiles={waiting.add} />
    </Page>
  );
}
