import { MAX_SHOPPING_GROUP_NAME, MAX_SHOPPING_TEXT, type ShoppingListView } from '@ft/shared';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useDb } from '@/app/session';
import type { EntryComposerHandle } from '@/components/EntryComposer';
import {
  editShoppingEntry,
  renameShoppingGroup,
  sendShoppingDraft,
  writeShoppingDraftText,
} from '@/db/shopping';
import { fmt0 } from '@/lib/format';
import { attempt, notifyDone } from './actions';
import { entriesOf } from './useShoppingList';

/** What the one field of the list writes. */
export type FieldTarget =
  { for: 'new' } | { for: 'entry'; id: string } | { for: 'group'; id: string } | { for: 'newGroup' };

interface Change {
  target: FieldTarget;
  text: string;
}

const NEW: Change = { target: { for: 'new' }, text: '' };

const WORDS = {
  new: 'Neuer Eintrag',
  entry: 'Eintrag ändern',
  group: 'Gruppe ändern',
  newGroup: 'Neue Gruppe',
} as const;

const MAX_LENGTH = {
  new: undefined,
  entry: MAX_SHOPPING_TEXT,
  group: MAX_SHOPPING_GROUP_NAME,
  newGroup: MAX_SHOPPING_GROUP_NAME,
} as const;

const idOf = (target: FieldTarget) => ('id' in target ? target.id : null);

function isThere(target: FieldTarget, view: ShoppingListView): boolean {
  if (target.for === 'entry') return entriesOf(view).some((e) => e.item.id === target.id);
  if (target.for === 'group') return view.allGroups.some((g) => g.id === target.id);
  return true;
}

/**
 * The state of the one field at the foot of a list: a new entry (its text is the draft kept in `kv`), or a change of
 * an entry, of a group's name, or the name of a new group. While something is changed the draft waits and comes back
 * with `cancel` and after sending. Opening another entry or group, starting a selection and leaving the page write the
 * change; only the X drops it. The functions are stable, except `submit`.
 */
export function useEntryField({
  composer,
  listId,
  start,
  view,
  onNewGroup,
}: {
  composer: RefObject<EntryComposerHandle | null>;
  listId: string;
  /** The draft as the page opened. */
  start: string;
  view: ShoppingListView;
  onNewGroup: (name: string) => void;
}) {
  const db = useDb();
  const [draft, setDraft] = useState(start);
  const [change, setChange] = useState(NEW);
  /** The change for the stable functions, written with every `put`. */
  const latest = useRef(NEW);
  /** The entry added last: the page keeps it in sight. */
  const [added, setAdded] = useState<string | null>(null);

  const put = useCallback((next: Change) => {
    latest.current = next;
    setChange(next);
  }, []);

  const save = useCallback(() => {
    const { target, text } = latest.current;
    if (target.for === 'entry')
      void attempt(() => editShoppingEntry(db, target.id, text)).then((undo) =>
        notifyDone(db, 'Eintrag geändert', undo),
      );
    if (target.for === 'group')
      void attempt(() => renameShoppingGroup(db, target.id, text)).then((undo) =>
        notifyDone(db, 'Umbenannt', undo),
      );
  }, [db]);

  // Leaving the page keeps what was typed into a change.
  useEffect(() => save, [save]);

  /** Brings a text into the field, inside the tap: iOS opens the keyboard only then. */
  const open = useCallback(
    (target: FieldTarget, text: string) => {
      if (idOf(target) === null || idOf(target) !== idOf(latest.current.target)) {
        save();
        flushSync(() => put({ target, text }));
      }
      composer.current?.focus();
    },
    [composer, save, put],
  );
  const cancel = useCallback(() => put(NEW), [put]);
  const finish = useCallback(() => {
    save();
    put(NEW);
  }, [save, put]);
  /** What the field changes is being deleted. */
  const forget = useCallback(
    (ids: readonly string[]) => {
      const id = idOf(latest.current.target);
      if (id !== null && ids.includes(id)) put(NEW);
    },
    [put],
  );

  // Deleted on another device meanwhile: the field is for new entries again.
  const live = isThere(change.target, view) ? change : NEW;
  const { target } = live;
  const writesNew = target.for === 'new';

  async function send() {
    const text = draft;
    setDraft('');
    const sent = await attempt(() => sendShoppingDraft(db, listId, text));
    // Not stored: the text comes back, unless something new is being typed.
    if (!sent) return setDraft((now) => now || text);
    setAdded(sent.ids.at(-1) ?? null);
    if (sent.ids.length > 1) notifyDone(db, `${fmt0(sent.ids.length)} Einträge hinzugefügt`, sent.undo);
  }

  function submit() {
    if (writesNew) void send();
    else if (target.for === 'newGroup') onNewGroup(live.text);
    else finish();
  }

  return {
    target,
    /** The id of the entry or group being changed. */
    editing: idOf(target),
    added,
    setAdded,
    label: WORDS[target.for],
    maxLength: MAX_LENGTH[target.for],
    text: writesNew ? draft : live.text,
    onChange: (text: string) => {
      if (!writesNew) return put({ target, text });
      setDraft(text);
      void attempt(() => writeShoppingDraftText(db, listId, text));
    },
    open,
    submit,
    cancel,
    finish,
    forget,
  };
}
