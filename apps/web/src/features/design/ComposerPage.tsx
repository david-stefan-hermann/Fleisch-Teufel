import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CheckItemRow } from '@/components/CheckItemRow';
import { EntryComposer, type EntryComposerHandle } from '@/components/EntryComposer';
import { HeadMenu, type HeadMenuDialogState } from '@/components/HeadMenu';
import { IconFile, IconLibrary, IconSelect, IconUngroup } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Page } from '@/components/Page';
import type { StripPhoto } from '@/components/PhotoStrip';
import { PhotoThumbs, PhotoThumbsToggle } from '@/components/PhotoThumbs';
import { PhotoViewerOverlay } from '@/components/PhotoViewer';
import { RecordTitle } from '@/components/RecordTitle';
import { SelectionClose } from '@/components/SelectionClose';
import { SortableHead, SortableList, type SortDrop } from '@/components/Sortable';
import type { SortSection } from '@/components/sortOrder';
import { SectionToggle, TextLink } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useKeepVisible } from '@/hooks/useKeepVisible';
import { useSelection } from '@/hooks/useSelection';
import { notify } from '@/lib/notify';
import { usePictures } from './pictures';

interface Entry {
  id: string;
  text: string;
  group: string | null;
  done: boolean;
  photos: readonly string[];
}

interface Group {
  id: string;
  name: string;
}

/** What the one field writes. */
type Field =
  { for: 'new' } | { for: 'entry'; id: string } | { for: 'group'; id: string } | { for: 'newGroup' };

const GROUPS: Group[] = [
  { id: 'g1', name: 'Kühlregal' },
  { id: 'g2', name: 'Vorräte' },
];
const ENTRIES: Entry[] = Array.from({ length: 40 }, (_, i) => ({
  id: `e${i + 1}`,
  text:
    i === 6
      ? 'Hähnchenbrust, die große Packung, wenn sie im Angebot ist, sonst zwei kleine'
      : `Eintrag ${i + 1}`,
  group: i < 12 ? null : i < 26 ? 'g1' : 'g2',
  done: i >= 37,
  photos: i === 3 ? ['p1', 'p2', 'p3'] : i === 5 ? ['p4'] : [],
}));
const WORDS = {
  new: 'Neuer Eintrag',
  entry: 'Eintrag ändern',
  group: 'Gruppe ändern',
  newGroup: 'Neue Gruppe',
} as const;

const oneLine = (text: string) =>
  text
    .trim()
    .split(/\s*\n\s*/)
    .join(' ');

/**
 * The page of the gallery (`/design/composer`) where the entry field is at home: `Page followKeyboard` with
 * `EntryComposer`, a long list of `CheckItemRow`s, two groups, changing an entry and a group's name, a selection and a
 * new group from it, waiting photos and a toast, dragging (`SortableList`) and the photos of an entry. Everything lives
 * in memory. The keyboard tests (`e2e/composer-keyboard.spec.ts`), the touch tests (`e2e/sortable-touch.spec.ts`) and
 * the check on the iPhone run here.
 */
export function ComposerPage() {
  const [entries, setEntries] = useState(ENTRIES);
  const [groups, setGroups] = useState(GROUPS);
  const [photos, setPhotos] = useState<StripPhoto[]>([]);
  const [field, setField] = useState<Field>({ for: 'new' });
  // The text of a new entry waits here while the field changes something else.
  const [draft, setDraft] = useState('');
  const [change, setChange] = useState('');
  const [last, setLast] = useState<string | null>(null);
  const composer = useRef<EntryComposerHandle>(null);
  const count = useRef(0);
  const selection = useSelection();
  const chosen = entries.filter((e) => selection.chosen.has(e.id));
  const picture = usePictures();
  const picking = useSelection();
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(() => new Set());
  const [big, setBig] = useState<{ entry: string; photo: string } | null>(null);
  const entryOf = (photo: string) => entries.find((e) => e.photos.includes(photo));
  const pickedPhotos = [...picking.chosen].filter((p) => entryOf(p));
  const target = field.for === 'entry' || field.for === 'group' ? field.id : null;
  useKeepVisible(target ?? last);

  const newId = (kind: string) => `${kind}-new-${++count.current}`;

  /** Writes what the field holds; an empty text changes nothing. */
  function save() {
    const text = oneLine(change);
    if (!text) return;
    if (field.for === 'entry') setEntries((all) => all.map((e) => (e.id === field.id ? { ...e, text } : e)));
    if (field.for === 'group')
      setGroups((all) => all.map((g) => (g.id === field.id ? { ...g, name: text } : g)));
  }

  /** Brings a text into the field, inside the tap: iOS opens the keyboard only then. */
  function edit(next: Field, text: string) {
    flushSync(() => {
      save();
      setField(next);
      setChange(text);
    });
    composer.current?.focus();
  }

  function submit() {
    if (field.for === 'new') {
      const texts = draft.split('\n').flatMap((line) => (line.trim() ? [line.trim()] : []));
      const added = (texts.length > 0 ? texts : ['Fotos']).map((text) => ({
        id: newId('entry'),
        text,
        group: null,
        done: false,
        photos: [],
      }));
      setEntries((all) => [...all, ...added]);
      setLast(added.at(-1)!.id);
      setDraft('');
      setPhotos([]);
      return;
    }
    if (field.for === 'newGroup') {
      const id = newId('group');
      setGroups((all) => [...all, { id, name: oneLine(change) }]);
      const ids = new Set(chosen.map((e) => e.id));
      setEntries((all) => all.map((e) => (ids.has(e.id) ? { ...e, group: id } : e)));
      setLast(id);
      selection.end();
    } else save();
    setField({ for: 'new' });
  }

  function moveTo(group: string | null) {
    const ids = new Set(chosen.map((e) => e.id));
    setEntries((all) => all.map((e) => (ids.has(e.id) ? { ...e, group } : e)));
    selection.end();
  }

  function remove(ids: readonly string[]) {
    const before = entries;
    setEntries((all) => all.filter((e) => !ids.includes(e.id)));
    selection.end();
    notify.undo(
      ids.length === 1
        ? `„${before.find((e) => e.id === ids[0])?.text}“ gelöscht`
        : `${ids.length} Einträge gelöscht`,
      () => setEntries(before),
    );
  }

  /** The entries in the order of a drop, each in the group whose head stands before it. */
  function move({ order, moved, head }: SortDrop) {
    const before = { entries, groups };
    const byId = new Map(entries.map((e) => [e.id, e]));
    let group: string | null = null;
    const placed = new Map<string, Entry>();
    for (const key of order) {
      const entry = byId.get(key);
      if (entry) placed.set(key, { ...entry, group });
      else group = key;
    }
    // What a closed group hides stays before what was dropped into it.
    setEntries([...entries.filter((e) => !placed.has(e.id)), ...placed.values()]);
    setGroups(order.flatMap((key) => groups.find((g) => g.id === key) ?? []));
    if (moved.length > 1) selection.end();
    const name = groups.find((g) => g.id === head)?.name;
    const changed = moved.some((key) => byId.has(key) && byId.get(key)!.group !== head);
    notify.undo(
      !changed ? 'Reihenfolge geändert' : name ? `Zu ${name} verschoben` : 'Aus der Gruppe genommen',
      () => {
        setEntries(before.entries);
        setGroups(before.groups);
      },
    );
  }

  function movePhotos(photos: readonly string[], entry: string) {
    const before = entries;
    setEntries((all) =>
      all.map((e) => ({
        ...e,
        photos: [
          ...e.photos.filter((p) => e.id === entry || !photos.includes(p)),
          ...(e.id === entry ? photos.filter((p) => !e.photos.includes(p)) : []),
        ],
      })),
    );
    picking.end();
    notify.undo(photos.length === 1 ? 'Foto verschoben' : `${photos.length} Fotos verschoben`, () =>
      setEntries(before),
    );
  }

  function removePhotos(photos: readonly string[]) {
    const before = entries;
    setEntries((all) => all.map((e) => ({ ...e, photos: e.photos.filter((p) => !photos.includes(p)) })));
    picking.end();
    notify.undo(photos.length === 1 ? 'Foto gelöscht' : `${photos.length} Fotos gelöscht`, () =>
      setEntries(before),
    );
  }

  const flip = (set: ReadonlySet<string>, id: string) => {
    const next = new Set(set);
    if (!next.delete(id)) next.add(id);
    return next;
  };

  const rows = (list: Entry[], label: string) => (
    <ItemList onPage lines="all" label={label}>
      {list.map((e) => (
        <CheckItemRow
          key={e.id}
          data-entry={e.id}
          sortKey={e.done ? undefined : e.id}
          text={e.text}
          done={e.done}
          onDone={(done) => setEntries((all) => all.map((o) => (o.id === e.id ? { ...o, done } : o)))}
          onOpen={() => edit({ for: 'entry', id: e.id }, e.text)}
          editing={target === e.id}
          resting={picking.active}
          onDelete={() => remove([e.id])}
          leading={
            e.photos.length > 0 && (
              <PhotoThumbsToggle
                photos={e.photos.map(picture)}
                name={e.text}
                open={unfolded.has(e.id)}
                onToggle={() => setUnfolded((all) => flip(all, e.id))}
                controls={`photos-${e.id}`}
              />
            )
          }
          details={
            e.photos.length > 0 &&
            unfolded.has(e.id) && (
              <PhotoThumbs
                id={`photos-${e.id}`}
                photos={e.photos.map(picture)}
                name={e.text}
                onOpen={(photo) => setBig({ entry: e.id, photo })}
                draggable={!e.done && !selection.active}
                select={{
                  active: picking.active,
                  chosen: picking.chosen,
                  onCheck: (key, on) => picking.toggle([key], on),
                }}
              />
            )
          }
          select={{
            active: selection.active,
            checked: selection.chosen.has(e.id),
            onCheck: (on) => selection.toggle([e.id], on),
            label: `„${e.text}“ auswählen`,
          }}
        />
      ))}
    </ItemList>
  );

  const open = entries.filter((e) => !e.done);
  const done = entries.filter((e) => e.done);
  const naming = field.for === 'newGroup';
  const writesNew = field.for === 'new';
  const sections = useMemo((): SortSection[] => {
    const inside = (group: string | null) =>
      entries.filter((e) => !e.done && e.group === group).map((e) => e.id);
    return [
      { head: null, rows: inside(null) },
      ...groups
        .map((g) => ({ head: g.id, rows: inside(g.id), closed: closed.has(g.id) }))
        .filter((s) => s.rows.length > 0),
    ];
  }, [entries, groups, closed]);
  const groupHead = (g: Group, own: Entry[]) => {
    const all = own.every((e) => selection.chosen.has(e.id));
    return (
      <SectionToggle
        onPage
        data-entry={g.id}
        count={closed.has(g.id) ? own.length : undefined}
        onName={
          selection.active || picking.active ? undefined : () => edit({ for: 'group', id: g.id }, g.name)
        }
        editing={target === g.id}
        action={
          selection.active ? (
            <TextLink
              tone="quiet"
              aria-label={`${g.name} ${all ? 'abwählen' : 'auswählen'}`}
              onClick={() =>
                selection.toggle(
                  own.map((e) => e.id),
                  !all,
                )
              }
            >
              {all ? 'Keine' : 'Alle'}
            </TextLink>
          ) : (
            <HeadMenu
              label={`Aktionen für ${g.name}`}
              items={[
                {
                  kind: 'arrange',
                  label: 'Gruppe auflösen',
                  icon: IconUngroup,
                  onSelect: () =>
                    setEntries((list) => list.map((e) => (e.group === g.id ? { ...e, group: null } : e))),
                },
              ]}
            />
          )
        }
      >
        {g.name}
      </SectionToggle>
    );
  };
  const byKeys = (keys: readonly string[]) => keys.flatMap((key) => open.find((e) => e.id === key) ?? []);
  const viewed = big && entries.find((e) => e.id === big.entry);

  return (
    <Page
      title="Eingabefeld"
      back="/design"
      withTabBar={false}
      followKeyboard
      actions={
        selection.active ? (
          !naming && (
            <>
              <HeadMenu
                label="Aktionen für die Auswahl"
                size="page"
                items={[
                  { kind: 'ai', label: 'Mit KI gruppieren und sortieren', disabled: true, note: 'Offline' },
                  {
                    kind: 'arrange',
                    label: 'Gruppieren',
                    disabled: chosen.length === 0,
                    dialog: (state) => (
                      <GroupDialog
                        {...state}
                        groups={groups}
                        onPick={moveTo}
                        onNew={() => {
                          flushSync(() => {
                            setField({ for: 'newGroup' });
                            setChange('');
                          });
                          composer.current?.focus();
                        }}
                      />
                    ),
                  },
                  {
                    kind: 'view',
                    label: 'Alle auswählen',
                    icon: IconSelect,
                    onSelect: () =>
                      selection.toggle(
                        entries.map((e) => e.id),
                        true,
                      ),
                  },
                  {
                    kind: 'destructive',
                    label:
                      chosen.length === 1
                        ? '1 Eintrag löschen'
                        : `${chosen.length || ''} Einträge löschen`.trim(),
                    disabled: chosen.length === 0,
                    onSelect: () => remove(chosen.map((e) => e.id)),
                  },
                ]}
              />
              <SelectionClose onClose={selection.end} />
            </>
          )
        ) : picking.active ? (
          <>
            <HeadMenu
              label="Aktionen für die Fotos"
              size="page"
              items={[
                {
                  kind: 'destructive',
                  label:
                    pickedPhotos.length === 1
                      ? '1 Foto löschen'
                      : `${pickedPhotos.length || ''} Fotos löschen`.trim(),
                  disabled: pickedPhotos.length === 0,
                  onSelect: () => removePhotos(pickedPhotos),
                },
              ]}
            />
            <SelectionClose onClose={picking.end} />
          </>
        ) : (
          <HeadMenu
            label="Aktionen für die Liste"
            size="page"
            items={[
              {
                kind: 'view',
                label: 'Auswählen',
                icon: IconSelect,
                onSelect: () => {
                  save();
                  setField({ for: 'new' });
                  selection.start();
                },
              },
              {
                kind: 'view',
                label: 'Fotos auswählen',
                icon: IconLibrary,
                onSelect: () => {
                  setUnfolded(new Set(entries.filter((e) => e.photos.length > 0).map((e) => e.id)));
                  picking.start();
                },
              },
              {
                kind: 'destructive',
                label: 'Erledigte löschen',
                disabled: done.length === 0,
                onSelect: () => remove(done.map((e) => e.id)),
              },
            ]}
          />
        )
      }
      footer={
        ((!selection.active && !picking.active) || naming) && (
          <EntryComposer
            ref={composer}
            label={WORDS[field.for]}
            placeholder={WORDS[field.for]}
            value={writesNew ? draft : change}
            onChange={writesNew ? setDraft : setChange}
            onSubmit={submit}
            canSubmit={writesNew ? draft.trim() !== '' || photos.length > 0 : change.trim() !== '' || !naming}
            onCancel={writesNew ? undefined : () => setField({ for: 'new' })}
            photos={writesNew ? photos : []}
            onRemovePhoto={(key) => setPhotos((all) => all.filter((p) => p.key !== key))}
            menu={[
              {
                label: 'Fotos',
                icon: IconLibrary,
                onSelect: () => setPhotos((all) => [...all, { key: newId('photo'), blob: null }]),
              },
              { label: 'Dateien', icon: IconFile, onSelect: () => notify('Nur ein Beispiel') },
            ]}
          />
        )
      }
    >
      <RecordTitle onList name="Beispielliste" />
      <SortableList
        sections={sections}
        chosen={selection.active ? selection.chosen : undefined}
        disabled={picking.active}
        onMove={move}
        onHold={(id) => {
          if (!entries.some((e) => e.id === id)) return;
          save();
          setField({ for: 'new' });
          selection.start();
          selection.toggle([id], !selection.chosen.has(id));
        }}
        photos={{
          chosen: picking.active ? picking.chosen : undefined,
          entryOf: (photo) => entryOf(photo)?.id,
          onDrop: movePhotos,
          onHold: (photo) => {
            picking.start();
            picking.toggle([photo], !picking.chosen.has(photo));
          },
        }}
      >
        {(shown) =>
          shown.map(({ head, rows: keys }) => {
            const group = groups.find((g) => g.id === head);
            const own = byKeys(keys);
            // Without open entries nothing shows, neither the list nor the head of a group.
            if (own.length === 0) return null;
            if (!group) return <div key="none">{rows(own, 'Ohne Gruppe')}</div>;
            return (
              <Collapsible
                key={group.id}
                open={!closed.has(group.id)}
                onOpenChange={() => setClosed((all) => flip(all, group.id))}
              >
                <SortableHead id={group.id} name={group.name} closed={closed.has(group.id)}>
                  {groupHead(group, own)}
                </SortableHead>
                <CollapsibleContent>{rows(own, group.name)}</CollapsibleContent>
              </Collapsible>
            );
          })
        }
      </SortableList>
      {done.length > 0 && (
        <Collapsible defaultOpen>
          <SectionToggle onPage count={done.length}>
            Erledigt
          </SectionToggle>
          <CollapsibleContent>{rows(done, 'Erledigt')}</CollapsibleContent>
        </Collapsible>
      )}
      {big && viewed && (
        <PhotoViewerOverlay
          title={viewed.text}
          photos={viewed.photos.map(picture)}
          shown={big.photo}
          onShow={(photo) => setBig({ ...big, photo })}
          onClose={() => setBig(null)}
          onDelete={(photo) => removePhotos([photo])}
        />
      )}
    </Page>
  );
}

/** Where the chosen entries go. "Neue Gruppe" hands the focus to the field, so the dialog must not take it back. */
function GroupDialog({
  open,
  onOpenChange,
  groups,
  onPick,
  onNew,
}: HeadMenuDialogState & { groups: Group[]; onPick: (group: string | null) => void; onNew: () => void }) {
  const toField = useRef(false);
  const pick = (group: string | null) => {
    onOpenChange(false);
    onPick(group);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton
        onCloseAutoFocus={(e) => {
          if (toField.current) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Gruppieren</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <ItemList label="Gruppen" className="-mx-4">
            <ItemRow
              title="Neue Gruppe"
              onOpen={() => {
                toField.current = true;
                onNew();
              }}
            />
            {groups.map((g) => (
              <ItemRow key={g.id} title={g.name} onOpen={() => pick(g.id)} />
            ))}
            <ItemRow title="Ohne Gruppe" onOpen={() => pick(null)} />
          </ItemList>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
