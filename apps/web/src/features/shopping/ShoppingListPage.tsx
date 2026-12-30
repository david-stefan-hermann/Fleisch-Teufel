import { allEntries, placedEntries, shoppingListName, UNNAMED_SHOPPING_LIST } from '@ft/shared';
import { useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { EntryComposer, type EntryComposerHandle } from '@/components/EntryComposer';
import { FileInput } from '@/components/FileInput';
import { HeadName } from '@/components/HeadName';
import { HeadMenu, type HeadMenuItem } from '@/components/HeadMenu';
import {
  IconCamera,
  IconFile,
  IconHide,
  IconLibrary,
  IconSearch,
  IconSelect,
  IconShopping,
} from '@/components/icons';
import { NotFoundPage } from '@/components/NotFoundPage';
import { EmptyState, Page } from '@/components/Page';
import { SelectionActions } from '@/components/SelectionActions';
import { SelectionClose } from '@/components/SelectionClose';
import { UndoButton } from '@/components/UndoButton';
import {
  createShoppingGroup,
  deleteDoneShoppingEntries,
  deleteShoppingLists,
  hideDoneShoppingEntries,
  readShoppingField,
  type ShoppingFieldStart,
} from '@/db/shopping';
import { useAiStatus } from '@/hooks/useAiStatus';
import { useKeepVisible } from '@/hooks/useKeepVisible';
import { useSelection } from '@/hooks/useSelection';
import { useSelectionBack } from '@/hooks/useSelectionBack';
import { useUnfolded } from '@/hooks/useUnfolded';
import { useWakeLock } from '@/hooks/useWakeLock';
import { today } from '@/lib/day';
import { setGroupExpanded, SHOPPING_CLOSED } from '@/lib/expandedGroups';
import { fmtShoppingEntries } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { formatInto } from '@/lib/into';
import {
  ALL_LISTS,
  attempt,
  movedMessage,
  movePhotos,
  remember,
  removeEntries,
  removePhotos,
  tickEntries,
} from './actions';
import { PhotoTargetDialog } from './PhotoTargetDialog';
import { showProblem } from './problem';
import { ProblemNote } from './ProblemNote';
import { ShoppingEntries } from './ShoppingEntries';
import { sortableItems, sortWithAi } from './sortWithAi';
import { changeProps, useEntryField } from './useEntryField';
import { useLeaveShoppingList, useShoppingList, type OpenShoppingList } from './useShoppingList';
import { useOpenList } from './useOpenList';
import { useSuggestions } from './useSuggestions';
import { useShoppingUndo } from './useShoppingUndo';
import { useWaitingPhotos } from './useWaitingPhotos';

/** What "Dateien" offers: named by their endings, so a system with a file app opens that and not the photo library. */
const IMAGE_FILES = '.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.avif';

/** One shopping list, also a new one that is only its draft. */
export function ShoppingListPage() {
  const { listId } = useParams({ from: '/authed/shopping/$listId' });
  const db = useDb();
  useLeaveShoppingList(listId);
  const found = useShoppingList(listId);
  const start = useLiveQuery(() => readShoppingField(db, listId), [db, listId]);
  // Read from the device: nothing while it reads.
  if (found === undefined || start === undefined) return null;
  if (!found) return <NotFoundPage title="Einkaufsliste" what="Einkaufsliste nicht gefunden" />;
  return <ListView key={listId} listId={listId} {...found} waiting={start} />;
}

/**
 * The open list: its name in the head (a tap renames), the entries (`ShoppingEntries`) and the one field at its foot
 * (`useEntryField`), which writes new entries, changes an entry, the name of a group or of the list and names a new
 * group. While selecting the field gives way to "Löschen" and "Abhaken", the ⋯ beside the X holds the other actions;
 * photos are chosen the same way, never together with entries. Back ends a selection first (`useSelectionBack`). The arrow
 * beside the ⋯ takes back what was done last (`UndoButton`); a selection has the ⋯ and the X in its place.
 */
function ListView({
  listId,
  list,
  view,
  waiting: waitingText,
}: OpenShoppingList & { listId: string; waiting: ShoppingFieldStart }) {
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
  useOpenList(listId);
  const stayAwake = useWakeLock();
  const waiting = useWaitingPhotos(listId);
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const { unfolded, toggle: unfold, unfoldAll } = useUnfolded(picking);
  const ai = useAiStatus();
  const [sorting, setSorting] = useState(false);
  const [moving, setMoving] = useState(false);
  const entries = allEntries(view);
  const placed = placedEntries(view);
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
  const field = useEntryField({ composer, listId, start: waitingText, view });
  const { change, open, cancel, finish, setAdded } = field;
  const taking = useShoppingUndo(listId, field.show);
  const suggest = useSuggestions(view, field.draft, waitingText.known);
  const naming = change?.kind === 'newGroup';
  const editing = change?.id ?? null;
  const addedIsEntry = entries.some((e) => e.item.id === field.added);
  const addedIsGroup = view.groups.some((g) => g.group.id === field.added);
  // The title is an entry of the page as well, but it never moves the list.
  useKeepVisible({
    editing: change?.kind === 'list' ? null : editing,
    added: addedIsEntry || addedIsGroup ? field.added : null,
  });

  /** Ends the selection, also while its new group waits for a name (the keyboard goes with the field). */
  const endSelection = useCallback(() => {
    cancel();
    end();
  }, [end, cancel]);
  const name = list ? shoppingListName(list) : UNNAMED_SHOPPING_LIST;
  const back = useSelectionBack(selected.length > 0 || pickedIds.length > 0, () => {
    endSelection();
    endPicking();
  });
  /** With only ticked entries chosen the button takes their ticks back. */
  const untick = selected.length > 0 && selected.every((e) => e.doneAt !== null);
  const tickedPlaced = placed.filter((e) => e.doneAt !== null);
  const ticked = [...tickedPlaced, ...view.hidden];

  async function newGroup(text: string) {
    const made = await attempt(listId, () => createShoppingGroup(db, listId, text, selectedIds));
    // Failed: the selection, the name and the keyboard stay.
    if (!made?.id) return;
    end();
    void finish();
    // One that came back may have been closed when it was emptied.
    setGroupExpanded(made.id, false, SHOPPING_CLOSED);
    setAdded(made.id);
    remember(db, listId, `„${text.trim()}“ angelegt`, made.undo);
  }

  async function removeDone() {
    field.forget(ticked.map((e) => e.item.id));
    const undo = await attempt(listId, () => deleteDoneShoppingEntries(db, listId));
    remember(db, listId, `${fmtShoppingEntries(ticked.map((e) => e.item.text))} gelöscht`, undo);
  }

  async function hideDone() {
    const undo = await attempt(listId, () => hideDoneShoppingEntries(db, listId));
    remember(db, listId, movedMessage(tickedPlaced, 'Erledigt'), undo);
  }

  async function removeList() {
    cancel();
    const undo = await attempt(listId, () => deleteShoppingLists(db, [listId]));
    if (!undo) return;
    remember(db, ALL_LISTS, `„${name}“ gelöscht`, undo);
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
        showProblem(listId, null);
        void attempt(listId, () => sortWithAi(db, listId, only && new Set(only))).finally(() =>
          setSorting(false),
        );
      },
    };

  return (
    <Page
      title={
        <HeadName
          name={name}
          editing={change?.kind === 'list'}
          onRename={selecting || picking ? undefined : () => open('list', listId, list?.name ?? '')}
        />
      }
      docTitle={name}
      back="/shopping"
      onBack={back}
      withTabBar={false}
      followKeyboard
      rubberBand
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
                    toField: true,
                    onSelect: () => open('newGroup', null, ''),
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
                  kind: 'view',
                  label: 'Alle auswählen',
                  icon: IconSelect,
                  disabled: pickedIds.length === photoIds.length,
                  onSelect: () => pick(photoIds, true),
                },
              ]}
            />
            <SelectionClose onClose={endPicking} />
          </>
        ) : (
          <>
            <UndoButton {...taking} />
            <HeadMenu
              label="Aktionen für die Liste"
              size="page"
              working={sorting}
              items={[
                aiItem(null),
                entries.length > 0 && {
                  kind: 'view',
                  label: 'Auswählen',
                  icon: IconSelect,
                  onSelect: () => {
                    void finish();
                    start();
                  },
                },
                photoIds.length > 0 && {
                  kind: 'view',
                  label: 'Fotos auswählen',
                  icon: IconLibrary,
                  onSelect: () => {
                    void finish();
                    unfoldAll(withPhotos.map((e) => e.item.id));
                    startPicking();
                  },
                },
                {
                  kind: 'arrange',
                  label: 'Abgehakte ausblenden',
                  icon: IconHide,
                  disabled: tickedPlaced.length === 0,
                  onSelect: hideDone,
                },
                {
                  kind: 'destructive',
                  label: 'Alle abgehakten Einträge löschen',
                  disabled: ticked.length === 0,
                  onSelect: removeDone,
                },
                // A new list has nothing to delete yet.
                list && { kind: 'destructive', label: 'Liste löschen', onSelect: removeList },
              ]}
            />
          </>
        )
      }
      footer={
        <>
          <ProblemNote scope={listId} />
          {selecting && !naming ? (
            <SelectionActions
              disabled={selected.length === 0}
              onDelete={() => {
                endSelection();
                void removeEntries(db, listId, selected);
              }}
              main={{
                label: untick ? 'Haken entfernen' : 'Abhaken',
                onSelect: () => {
                  endSelection();
                  stayAwake();
                  void tickEntries(db, listId, selected, !untick);
                },
              }}
            />
          ) : picking ? (
            <SelectionActions
              disabled={pickedIds.length === 0}
              onDelete={() => {
                endPicking();
                void removePhotos(db, listId, pickedIds);
              }}
              main={{
                label: 'Verschieben',
                // Without another entry in its place there is nowhere to go.
                disabled: !placed.some((e) => e.item.id !== source),
                onSelect: () => setMoving(true),
              }}
            />
          ) : (
            <EntryComposer
              ref={composer}
              {...(change
                ? {
                    ...changeProps(change, field),
                    onSubmit: naming ? () => void newGroup(change.text) : () => void finish(),
                    // A change that was emptied is sent as well: it changes nothing and closes.
                    canSubmit: !naming || (change.text.trim() !== '' && selected.length > 0),
                  }
                : {
                    label: 'Neuer Eintrag',
                    placeholder: 'Neuer Eintrag',
                    submitLabel: 'Eintrag anlegen',
                    value: field.draft,
                    onChange: field.onDraft,
                    onSubmit: () => void field.send(),
                    canSubmit: !waiting.reading && (field.draft.trim() !== '' || waiting.photos.length > 0),
                    suggest,
                    // Unsent photos wait aside while something is changed.
                    photos: waiting.photos,
                    onRemovePhoto: waiting.remove,
                    menu: [
                      { label: 'Fotos', icon: IconLibrary, onSelect: () => library.current?.click() },
                      { label: 'Kamera', icon: IconCamera, onSelect: () => camera.current?.click() },
                      { label: 'Dateien', icon: IconFile, onSelect: () => files.current?.click() },
                      {
                        label: 'Suchen',
                        icon: IconSearch,
                        onSelect: () =>
                          void navigate({
                            to: '/add',
                            search: {
                              date: today(),
                              meal: 0,
                              into: formatInto({ kind: 'shopping', listId }),
                            },
                          }),
                      },
                    ],
                  })}
            />
          )}
        </>
      }
    >
      {entries.length === 0 && <EmptyState icon={<IconShopping />} title="Noch keine Einträge" />}
      <ShoppingEntries
        listId={listId}
        view={view}
        editing={editing ?? field.twin}
        naming={naming}
        made={addedIsEntry || addedIsGroup ? field.added : null}
        onEdit={open}
        onForget={field.forget}
        onFinish={finish}
        onTick={stayAwake}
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
      <PhotoTargetDialog
        open={moving}
        onOpenChange={setMoving}
        view={view}
        source={source}
        onPick={(entry) => {
          endPicking();
          void movePhotos(db, listId, pickedIds, entry);
        }}
      />
      <FileInput ref={library} accept="image/*" multiple onFiles={waiting.add} />
      <FileInput ref={camera} accept="image/*" capture="environment" onFiles={waiting.add} />
      <FileInput ref={files} accept={IMAGE_FILES} multiple onFiles={waiting.add} />
    </Page>
  );
}
