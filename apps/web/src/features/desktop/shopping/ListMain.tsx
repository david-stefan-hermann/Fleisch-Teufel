import {
  allEntries,
  MAX_SHOPPING_GROUP_NAME,
  MAX_SHOPPING_LIST_NAME,
  placedEntries,
  shoppingListName,
  UNNAMED_SHOPPING_LIST,
  type ShoppingEntry,
  type ShoppingGroup,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { useEscape } from '@/components/desktop/escape';
import { InlineName } from '@/components/desktop/InlineName';
import { usePick, pickedOf } from '@/components/desktop/pick';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { SteadyColumns } from '@/components/desktop/SteadyColumns';
import type { HeadMenuItem } from '@/components/HeadMenu';
import {
  IconCheck,
  IconClose,
  IconHide,
  IconLibrary,
  IconNotDone,
  IconPrint,
  IconSelect,
  IconUngroup,
} from '@/components/icons';
import { Section, SectionTextAction } from '@/components/Page';
import { PhotoViewerOverlay } from '@/components/PhotoViewer';
import {
  createShoppingGroup,
  deleteDoneShoppingEntries,
  deleteShoppingLists,
  dissolveShoppingGroup,
  editShoppingEntry,
  hideDoneShoppingEntries,
  moveShoppingRows,
  readShoppingField,
  renameShoppingGroup,
  renameShoppingList,
  writeShoppingDraftChange,
  type ShoppingDraftChange,
} from '@/db/shopping';
import { useAiStatus } from '@/hooks/useAiStatus';
import { useUnfolded } from '@/hooks/useUnfolded';
import {
  ALL_LISTS,
  attempt,
  movedMessage,
  movePhotos,
  remember,
  removeEntries,
  removePhotos,
  tickEntries,
} from '@/features/shopping/actions';
import { PhotoTargetDialog } from '@/features/shopping/PhotoTargetDialog';
import { showProblem } from '@/features/shopping/problem';
import { sortableItems, sortWithAi } from '@/features/shopping/sortWithAi';
import { useShoppingUndo } from '@/features/shopping/useShoppingUndo';
import type { OpenShoppingList } from '@/features/shopping/useShoppingList';
import { useOpenList } from '@/features/shopping/useOpenList';
import { copyText } from '@/lib/copyText';
import { fmt0, fmtShoppingEntries } from '@/lib/format';
import { AddCard } from './AddCard';
import { EntryRows, stripOf, type RowActions } from './EntryRows';
import { GroupCard } from './GroupCard';
import { dragEntries, dragGroup, dragPhoto } from './shopDrag';
import { listAsText, orderAfterGroup, orderAfterRows, type ShopDrop } from './shopOrder';
import { useEntryKeys } from './useShoppingKeys';

const NONE: ReadonlySet<string> = new Set();
/** How long the head says that something was copied; the shopping pages have no toasts. */
const COPIED_MS = 2000;

/** The chosen list: its head with the actions, the field, its groups side by side and "Erledigt". */
export function ListMain({
  listId,
  list,
  view,
  seen,
  onSeen,
  renaming,
  onRenaming,
  onDeleted,
  onHolds,
}: OpenShoppingList & {
  listId: string;
  /** The row to bring into sight: what was added, taken back or changed. */
  seen: string | null;
  onSeen: (id: string | null) => void;
  /** The name of the list stands as a field. */
  renaming: boolean;
  onRenaming: (on: boolean) => void;
  onDeleted: (listId: string) => void;
  /** Whether something of the list is marked or chosen: Delete then means that. */
  onHolds: (holds: boolean) => void;
}) {
  const db = useDb();
  useOpenList(listId);
  const start = useLiveQuery(() => readShoppingField(db, listId), [db, listId]);
  const ai = useAiStatus();
  const [marked, setMarked] = useState<ReadonlySet<string>>(NONE);
  const [single, setSingle] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [twin, setTwin] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(NONE);
  const [groupField, setGroupField] = useState<string | null>(null);
  /** The entries the new group of the field takes; empty: a group of its own. */
  const [naming, setNaming] = useState<readonly string[] | null>(null);
  /** The change a narrow window did not finish: it stands in its field again. Undefined until it is read. */
  const [waiting, setWaiting] = useState<ShoppingDraftChange | null>();
  if (waiting === undefined && start) setWaiting(start.change);
  /** Groups made here that have no entry yet: the phone hides them, this page shows them until it is left. */
  const [fresh, setFresh] = useState<ReadonlySet<string>>(NONE);
  const [moving, setMoving] = useState(false);
  const [big, setBig] = useState<{ entry: string; photo: string } | null>(null);
  const [sorting, setSorting] = useState(false);
  const [copied, setCopied] = useState(false);
  const { unfolded, toggle: unfold, unfoldAll } = useUnfolded(picking);

  const entries = allEntries(view);
  const placed = placedEntries(view);
  const byId = new Map(entries.map((e) => [e.item.id, e]));
  // Deleted on another device meanwhile: it drops out by itself.
  const selection = entries.filter((e) => marked.has(e.item.id));
  const one = selection.length === 0 && single !== null && byId.has(single) ? single : null;
  const acting = entries.filter((e) => pickedOf(marked, one).has(e.item.id));
  const withPhotos = entries.filter((e) => e.photos.length > 0);
  const photoIds = withPhotos.flatMap((e) => e.photos.map((p) => p.id));
  const pickedIds = photoIds.filter((id) => picked.has(id));
  const holders = withPhotos.filter((e) => e.photos.some((p) => picked.has(p.id)));
  const source = holders.length === 1 ? holders[0]!.item.id : null;
  const ticked = entries.filter((e) => e.doneAt !== null);
  const tickedPlaced = placed.filter((e) => e.doneAt !== null);
  const emptied = view.allGroups.filter(
    (g) => fresh.has(g.id) && !view.groups.some((s) => s.group.id === g.id),
  );
  const shownGroups: readonly ShoppingGroup[] = [...view.groups.map((g) => g.group), ...emptied];
  const emptyIds = emptied.map((g) => g.id);
  const name = list ? shoppingListName(list) : UNNAMED_SHOPPING_LIST;

  const holds = acting.length > 0 || pickedIds.length > 0;
  useEffect(() => {
    onHolds(holds);
    return () => onHolds(false);
  }, [holds, onHolds]);

  const endPicking = () => {
    setPicking(false);
    setPicked(NONE);
  };
  const pick = usePick({ selected: marked, onChange: setMarked, chosen: one });
  useEscape(one !== null, () => setSingle(null));
  useEscape(picking, endPicking);

  /** What was brought into sight already: a later change of the list leaves the page where it is. */
  const brought = useRef<string | null>(null);
  useEffect(() => {
    if (seen === brought.current) return;
    // Not there yet: the next view of the list has it.
    const row = seen === null ? null : document.querySelector(`[data-entry="${CSS.escape(seen)}"]`);
    row?.scrollIntoView({ block: 'nearest' });
    if (seen === null || row) brought.current = seen;
  }, [seen, view]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const draftOf = (kind: ShoppingDraftChange['kind'], id: string) =>
    waiting?.kind === kind && waiting.id === id ? waiting.text : undefined;
  /** The waiting change was saved or dropped. */
  const settle = (kind: ShoppingDraftChange['kind'], id: string) => {
    if (draftOf(kind, id) === undefined) return;
    setWaiting(null);
    void attempt(listId, () => writeShoppingDraftChange(db, listId, null));
  };

  const clear = () => {
    setMarked(NONE);
    setSingle(null);
  };

  async function copy(text: string) {
    if (await copyText(text)) setCopied(true);
    else showProblem(listId, 'Kopieren nicht möglich');
  }
  const copyEntries = (of: readonly ShoppingEntry[]) => copy(of.map((e) => e.item.text).join('\n'));

  async function remove(gone: readonly ShoppingEntry[]) {
    clear();
    await removeEntries(db, listId, gone);
  }

  async function save(id: string, text: string) {
    settle('entry', id);
    const done = await attempt(listId, () => editShoppingEntry(db, id, text));
    if (done)
      remember(
        db,
        listId,
        done.ids.length > 0 ? `Eintrag geändert, ${fmt0(done.ids.length)} hinzugefügt` : 'Eintrag geändert',
        done.undo,
      );
  }

  async function write(order: readonly string[], moved: readonly string[], label: string): Promise<void> {
    const undo = await attempt(listId, () => moveShoppingRows(db, listId, order, moved));
    remember(db, listId, label, undo);
  }

  function dropEntries(ids: readonly string[], to: ShopDrop) {
    const next = orderAfterRows(view, ids, to, emptyIds);
    if (!next) return;
    const rows = next.moved.flatMap((id) => byId.get(id) ?? []);
    const group = shownGroups.find((g) => g.id === to.groupId)?.name ?? null;
    const same = rows.every((e) => (e.item.groupId ?? null) === to.groupId);
    void write(next.order, next.moved, same ? 'Reihenfolge geändert' : movedMessage(rows, group));
  }

  async function newGroup(text: string, ids: readonly string[]) {
    const made = await attempt(listId, () => createShoppingGroup(db, listId, text, ids));
    if (!made?.id) return;
    const id = made.id;
    setFresh((now) => new Set([...now, id]));
    clear();
    onSeen(id);
    remember(db, listId, `„${text.trim()}“ angelegt`, made.undo);
  }

  async function removeList() {
    const undo = await attempt(listId, () => deleteShoppingLists(db, [listId]));
    if (!undo) return;
    remember(db, ALL_LISTS, `„${name}“ gelöscht`, undo);
    onDeleted(listId);
  }

  async function removeDone() {
    const undo = await attempt(listId, () => deleteDoneShoppingEntries(db, listId));
    remember(db, listId, `${fmtShoppingEntries(ticked.map((e) => e.item.text))} gelöscht`, undo);
  }

  async function hideDone() {
    const undo = await attempt(listId, () => hideDoneShoppingEntries(db, listId));
    remember(db, listId, movedMessage(tickedPlaced, 'Erledigt'), undo);
  }

  const [undo, redo] = useShoppingUndo(listId, onSeen);

  /** The one AI action, for the whole list or the marked entries; the page goes on meanwhile. */
  const aiItem = (only: readonly ShoppingEntry[] | null): HeadMenuItem | false =>
    ai !== 'off' && {
      kind: 'ai',
      label: 'Mit KI gruppieren und sortieren',
      disabled:
        ai !== 'on' ||
        sorting ||
        !sortableItems(view).some((item) => !only || only.some((e) => e.item.id === item.id)),
      note: ai === 'offline' ? 'Offline' : sorting ? 'Läuft' : undefined,
      onSelect: () => {
        const ids = only && new Set(only.map((e) => e.item.id));
        clear();
        setSorting(true);
        showProblem(listId, null);
        void attempt(listId, () => sortWithAi(db, listId, ids)).finally(() => setSorting(false));
      },
    };

  const untick = acting.length > 0 && acting.every((e) => e.doneAt !== null);
  const selectionItems: (HeadMenuItem | false)[] = picking
    ? [
        {
          kind: 'arrange',
          label: 'Verschieben',
          disabled: pickedIds.length === 0 || !placed.some((e) => e.item.id !== source),
          onSelect: () => setMoving(true),
        },
        {
          kind: 'destructive',
          label: 'Ausgewählte Fotos löschen',
          disabled: pickedIds.length === 0,
          onSelect: () => {
            endPicking();
            void removePhotos(db, listId, pickedIds);
          },
        },
      ]
    : [
        {
          kind: 'view',
          icon: untick ? IconNotDone : IconCheck,
          label: untick ? 'Haken entfernen' : 'Abhaken',
          onSelect: () => {
            clear();
            void tickEntries(db, listId, acting, !untick);
          },
        },
        {
          kind: 'arrange',
          label: 'Gruppieren',
          toField: true,
          onSelect: () => setNaming(acting.map((e) => e.item.id)),
        },
        aiItem(acting),
        { kind: 'copy', label: 'Auswahl kopieren', onSelect: () => copyEntries(acting) },
        { kind: 'destructive', label: 'Ausgewählte löschen', onSelect: () => remove(acting) },
      ];

  const all = () => setMarked(new Set(entries.map((e) => e.item.id)));
  const tileItems: (HeadMenuItem | false | null)[] = picking
    ? [
        {
          kind: 'view',
          icon: IconSelect,
          label: 'Alle auswählen',
          disabled: pickedIds.length === photoIds.length,
          onSelect: () => setPicked(new Set(photoIds)),
        },
        { kind: 'view', icon: IconClose, label: 'Auswahl beenden', onSelect: endPicking },
      ]
    : [
        undo,
        redo,
        { kind: 'add', label: 'Neue Gruppe', toField: true, onSelect: () => setNaming([]) },
        { kind: 'edit', label: 'Umbenennen', toField: true, onSelect: () => onRenaming(true) },
        {
          kind: 'copy',
          label: 'Als Text kopieren',
          disabled: placed.length === tickedPlaced.length,
          onSelect: () => copy(listAsText(view)),
        },
        entries.length > 0 && {
          kind: 'view',
          icon: IconSelect,
          label: 'Alle auswählen',
          disabled: selection.length === entries.length,
          onSelect: all,
        },
        photoIds.length > 0 && {
          kind: 'view',
          icon: IconLibrary,
          label: 'Fotos auswählen',
          onSelect: () => {
            clear();
            unfoldAll(withPhotos.map((e) => e.item.id));
            setPicking(true);
          },
        },
        { kind: 'view', icon: IconPrint, label: 'Drucken', onSelect: () => window.print() },
        acting.length === 0 && aiItem(null),
        {
          kind: 'arrange',
          icon: IconHide,
          label: 'Abgehakte ausblenden',
          disabled: tickedPlaced.length === 0,
          onSelect: hideDone,
        },
        {
          kind: 'destructive',
          label: 'Alle abgehakten Einträge löschen',
          disabled: ticked.length === 0,
          onSelect: removeDone,
        },
        list !== null && { kind: 'destructive', label: 'Liste löschen', onSelect: removeList },
      ];

  useEntryKeys({
    all: () => {
      if (picking || entries.length === 0) return false;
      all();
      return true;
    },
    copy: () => {
      if (acting.length === 0) return false;
      void copyEntries(acting);
      return true;
    },
    remove: () => {
      if (picking) {
        if (pickedIds.length === 0) return false;
        endPicking();
        void removePhotos(db, listId, pickedIds);
        return true;
      }
      if (acting.length === 0) return false;
      void remove(acting);
      return true;
    },
  });

  const actions: RowActions = {
    marked,
    chosen: one,
    editing: editing ?? (waiting?.kind === 'entry' ? waiting.id : null),
    draft: waiting?.kind === 'entry' ? waiting.text : undefined,
    twin,
    picking,
    picked,
    unfolded,
    onUnfold: unfold,
    onDone: (entry, done) => void tickEntries(db, listId, [entry], done),
    onEdit: (id) => {
      if (id === null && waiting?.kind === 'entry') settle('entry', waiting.id);
      setEditing(id);
    },
    onSave: (id, text) => void save(id, text),
    onRemove: (entry) => void remove([entry]),
    onCopy: (entry) => void copyEntries([entry]),
    onPhoto: (entry, photo) => setBig({ entry: entry.item.id, photo }),
    onPickPhoto: (photo, on) =>
      setPicked((now) => {
        const next = new Set(now);
        if (on) next.add(photo);
        else next.delete(photo);
        return next;
      }),
    onPress: (e, id, row) => {
      const thumb = (e.target as Element).closest<HTMLElement>('[data-photo]');
      if (thumb) {
        const photo = thumb.dataset.photo!;
        const ids = picking && picked.has(photo) ? pickedIds : [photo];
        dragPhoto(e, thumb, {
          count: ids.length,
          source: id,
          onDrop: (to) => {
            const target = byId.get(to);
            endPicking();
            if (target) void movePhotos(db, listId, ids, target.item);
          },
        });
        return;
      }
      if (picking) return;
      pick.press(e, id);
      const entry = byId.get(id)!;
      if (view.hidden.includes(entry)) return;
      const ids = marked.has(id) ? placed.filter((p) => marked.has(p.item.id)).map((p) => p.item.id) : [id];
      dragEntries(e, row, {
        name: ids.length === 1 ? entry.item.text : fmtShoppingEntries(ids.map((i) => byId.get(i)!.item.text)),
        ids,
        free: false,
        onDrop: (to) => dropEntries(ids, to),
      });
    },
    onClick: (e, id) => {
      if (picking) return;
      if (pick.click(e, id)) return;
      if ((e.target as Element).closest('button, input, textarea, a, [data-photo]')) return;
      pick.from(id);
      setSingle(id);
    },
    onKey: (e, entry) => {
      const id = entry.item.id;
      if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) pick.toggle(id);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        setEditing(id);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (!e.repeat) void remove(marked.has(id) ? acting : [entry]);
      }
    },
  };

  const groupMenu = (group: ShoppingGroup, own: readonly ShoppingEntry[]): HeadMenuItem[] => [
    { kind: 'edit', label: 'Umbenennen', toField: true, onSelect: () => setGroupField(group.id) },
    {
      kind: 'view',
      icon: IconSelect,
      label: 'Alle auswählen',
      disabled: own.length === 0,
      onSelect: () => setMarked(new Set([...marked, ...own.map((e) => e.item.id)])),
    },
    {
      kind: 'arrange',
      icon: IconUngroup,
      label: 'Gruppe auflösen',
      onSelect: async () => {
        const undo = await attempt(listId, () => dissolveShoppingGroup(db, group.id));
        setFresh((now) => new Set([...now].filter((g) => g !== group.id)));
        remember(db, listId, `„${group.name}“ aufgelöst`, undo);
      },
    },
  ];

  const card = (group: ShoppingGroup | null, own: readonly ShoppingEntry[]) => ({
    key: group?.id ?? 'none',
    size: own.length,
    node: (
      <GroupCard
        key={group?.id ?? 'none'}
        groupId={group?.id ?? null}
        name={group ? group.name : shownGroups.length ? 'Ohne Gruppe' : 'Einträge'}
        entries={own}
        actions={actions}
        menu={group ? groupMenu(group, own) : undefined}
        renaming={group !== null && (groupField === group.id || draftOf('group', group.id) !== undefined)}
        draft={group ? draftOf('group', group.id) : undefined}
        onRenamed={() => {
          settle('group', group!.id);
          setGroupField(null);
        }}
        onRename={async (next) => {
          settle('group', group!.id);
          const undo = await attempt(listId, () => renameShoppingGroup(db, group!.id, next));
          remember(db, listId, 'Gruppe umbenannt', undo);
        }}
        onDrag={
          group
            ? (e, el) =>
                dragGroup(e, el, group.name, (target, after) => {
                  const next = orderAfterGroup(view, group.id, target, after, emptyIds);
                  if (next) void write(next.order, next.moved, 'Reihenfolge geändert');
                })
            : undefined
        }
      />
    ),
  });

  // Without a group first, as on the phone.
  const cards = [
    ...(view.ungrouped.length > 0 || shownGroups.length === 0 ? [card(null, view.ungrouped)] : []),
    ...view.groups.map((g) => card(g.group, g.entries)),
    ...emptied.map((g) => card(g, [])),
    ...(naming === null
      ? []
      : [
          {
            key: 'new',
            size: 0,
            node: (
              <Section
                key="new"
                className="mb-0"
                title={
                  <InlineName
                    label="Name der neuen Gruppe"
                    name=""
                    placeholder="Name der neuen Gruppe"
                    maxLength={MAX_SHOPPING_GROUP_NAME}
                    onSave={(text) => void newGroup(text, naming)}
                    onClose={() => setNaming(null)}
                  />
                }
              >
                <p className="min-h-11 px-4 py-2 text-sm text-muted-foreground">
                  {naming.length === 0
                    ? 'Noch nichts drin'
                    : fmtShoppingEntries(naming.flatMap((id) => byId.get(id)?.item.text ?? []))}
                </p>
              </Section>
            ),
          },
        ]),
  ];

  const viewed = big && byId.get(big.entry);
  return (
    <div className="min-w-0 print:hidden">
      <Section
        title={
          renaming || draftOf('list', listId) !== undefined ? (
            <InlineName
              label="Name der Liste"
              draft={draftOf('list', listId)}
              name={list?.name ?? ''}
              placeholder={UNNAMED_SHOPPING_LIST}
              maxLength={MAX_SHOPPING_LIST_NAME}
              onSave={async (next) => {
                settle('list', listId);
                const undo = await attempt(listId, () => renameShoppingList(db, listId, next));
                remember(db, listId, 'Liste umbenannt', undo);
              }}
              onClose={() => {
                settle('list', listId);
                onRenaming(false);
              }}
            />
          ) : (
            name
          )
        }
        meta={
          <span className="tabular text-xs text-muted-foreground" aria-live="polite">
            {copied ? 'Kopiert' : `${fmt0(ticked.length)} von ${fmt0(entries.length)} erledigt`}
          </span>
        }
        action={
          <SelectionMenu
            count={picking ? pickedIds.length : selection.length}
            single={picking || one !== null}
            onClear={picking ? endPicking : clear}
            items={selectionItems}
            tile={{ label: `Aktionen für ${name}`, items: tileItems, working: sorting }}
          />
        }
      >
        {start && (
          <AddCard
            listId={listId}
            view={view}
            start={start}
            groups={shownGroups}
            onAdded={onSeen}
            onTwin={setTwin}
          />
        )}
      </Section>
      <SteadyColumns items={cards} />
      {view.hidden.length > 0 && (
        <Section
          title="Erledigt"
          className="mb-0"
          action={<SectionTextAction onClick={() => void remove(view.hidden)}>Entfernen</SectionTextAction>}
        >
          <EntryRows
            entries={view.hidden}
            label="Erledigt"
            className="[&>ul]:grid [&>ul]:grid-cols-2 [&>ul]:gap-x-4 2xl:[&>ul]:grid-cols-3"
            actions={actions}
          />
        </Section>
      )}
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
      {big && viewed && (
        <PhotoViewerOverlay
          title={viewed.item.text}
          photos={stripOf(viewed)}
          shown={big.photo}
          onShow={(photo) => setBig({ ...big, photo })}
          onClose={() => setBig(null)}
        />
      )}
    </div>
  );
}
