import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CheckItemRow } from '@/components/CheckItemRow';
import { EntryComposer, type EntryComposerHandle } from '@/components/EntryComposer';
import { HeadMenu, type HeadMenuDialogState } from '@/components/HeadMenu';
import { IconFile, IconLibrary, IconSelect, IconUngroup } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Page } from '@/components/Page';
import type { StripPhoto } from '@/components/PhotoStrip';
import { RecordTitle } from '@/components/RecordTitle';
import { SelectionClose } from '@/components/SelectionClose';
import { SectionToggle, TextLink } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useKeepVisible } from '@/hooks/useKeepVisible';
import { useSelection } from '@/hooks/useSelection';
import { notify } from '@/lib/notify';

interface Entry {
  id: string;
  text: string;
  group: string | null;
  done: boolean;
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
 * new group from it, waiting photos and a toast. Everything lives in memory. The keyboard tests
 * (`e2e/composer-keyboard.spec.ts`) and the check on the iPhone run here.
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

  const rows = (list: Entry[], label: string) => (
    <ItemList onPage lines="all" label={label}>
      {list.map((e) => (
        <CheckItemRow
          key={e.id}
          data-entry={e.id}
          text={e.text}
          done={e.done}
          onDone={(done) => setEntries((all) => all.map((o) => (o.id === e.id ? { ...o, done } : o)))}
          onOpen={() => edit({ for: 'entry', id: e.id }, e.text)}
          editing={target === e.id}
          onDelete={() => remove([e.id])}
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
        (!selection.active || naming) && (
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
      {rows(
        open.filter((e) => e.group === null),
        'Ohne Gruppe',
      )}
      {groups.map((g) => {
        const own = open.filter((e) => e.group === g.id);
        if (own.length === 0) return null;
        const all = own.every((e) => selection.chosen.has(e.id));
        return (
          <Collapsible key={g.id} defaultOpen>
            <SectionToggle
              onPage
              data-entry={g.id}
              onName={selection.active ? undefined : () => edit({ for: 'group', id: g.id }, g.name)}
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
                          setEntries((list) =>
                            list.map((e) => (e.group === g.id ? { ...e, group: null } : e)),
                          ),
                      },
                    ]}
                  />
                )
              }
            >
              {g.name}
            </SectionToggle>
            <CollapsibleContent>{rows(own, g.name)}</CollapsibleContent>
          </Collapsible>
        );
      })}
      {done.length > 0 && (
        <Collapsible defaultOpen>
          <SectionToggle onPage count={done.length}>
            Erledigt
          </SectionToggle>
          <CollapsibleContent>{rows(done, 'Erledigt')}</CollapsibleContent>
        </Collapsible>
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
