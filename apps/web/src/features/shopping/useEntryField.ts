import {
  allEntries,
  MAX_SHOPPING_GROUP_NAME,
  MAX_SHOPPING_LIST_NAME,
  type ShoppingListView,
  UNNAMED_SHOPPING_LIST,
} from '@ft/shared';
import { useCallback, useRef, useState, type RefObject } from 'react';
import { useDb } from '@/app/session';
import type { EntryComposerHandle } from '@/components/EntryComposer';
import {
  editShoppingEntry,
  renameShoppingGroup,
  renameShoppingList,
  sendShoppingDraft,
  writeShoppingDraftText,
} from '@/db/shopping';
import { useComposerChange, type ComposerChange } from '@/hooks/useComposerChange';
import { fmt0 } from '@/lib/format';
import { addedLabel, attempt, remember } from './actions';

/** What the field of the shopping pages changes; without a change it writes new entries. */
export type ShoppingChange = 'entry' | 'group' | 'list' | 'newGroup';

const WORDS: Record<ShoppingChange, { label: string; maxLength?: number }> = {
  // Every line is an entry, so a long text is never refused.
  entry: { label: 'Eintrag ändern' },
  group: { label: 'Gruppe ändern', maxLength: MAX_SHOPPING_GROUP_NAME },
  list: { label: 'Liste ändern', maxLength: MAX_SHOPPING_LIST_NAME },
  newGroup: { label: 'Neue Gruppe', maxLength: MAX_SHOPPING_GROUP_NAME },
};

/** The composer while something is changed: its words, one line for a name, the X. */
export function changeProps(
  change: ComposerChange<ShoppingChange>,
  { setText, cancel }: Pick<ReturnType<typeof useShoppingChange>, 'setText' | 'cancel'>,
) {
  const { label, maxLength } = WORDS[change.kind];
  return {
    label,
    // A list without a name is shown with this one.
    placeholder: change.kind === 'list' ? UNNAMED_SHOPPING_LIST : label,
    maxLength,
    singleLine: change.kind !== 'entry',
    submitLabel: 'Speichern',
    value: change.text,
    onChange: setText,
    onCancel: cancel,
  };
}

/**
 * Changing entries and the names of groups and lists in the page's field, each written with its undo (`scope`: the page's,
 * `useShoppingUndo`).
 */
export function useShoppingChange(composer: RefObject<EntryComposerHandle | null>, scope: string) {
  const db = useDb();
  const save = useCallback(
    ({ kind, id, text }: ComposerChange<ShoppingChange>) => {
      if (id === null) return true;
      if (kind === 'entry')
        return attempt(() => editShoppingEntry(db, id, text)).then((done) => {
          if (!done) return false;
          remember(
            db,
            scope,
            done.ids.length > 0
              ? `Eintrag geändert, ${fmt0(done.ids.length)} hinzugefügt`
              : 'Eintrag geändert',
            done.undo,
          );
          return true;
        });
      return attempt(() =>
        kind === 'group' ? renameShoppingGroup(db, id, text) : renameShoppingList(db, id, text),
      ).then((undo) => {
        if (!undo) return false;
        remember(db, scope, kind === 'group' ? 'Gruppe umbenannt' : 'Liste umbenannt', undo);
        return true;
      });
    },
    [db, scope],
  );
  return useComposerChange<ShoppingChange>(composer, save);
}

function isThere({ kind, id }: ComposerChange<ShoppingChange>, view: ShoppingListView): boolean {
  if (kind === 'entry') return allEntries(view).some((e) => e.item.id === id);
  if (kind === 'group') return view.allGroups.some((g) => g.id === id);
  return true;
}

/**
 * The one field at the foot of a list: new entries (the text is the draft kept in `kv`) or a change
 * (`useShoppingChange`). While something is changed the draft waits and comes back afterwards.
 */
export function useEntryField({
  composer,
  listId,
  start,
  view,
}: {
  composer: RefObject<EntryComposerHandle | null>;
  listId: string;
  /** The draft as the page opened. */
  start: string;
  view: ShoppingListView;
}) {
  const db = useDb();
  const [draft, setDraft] = useState(start);
  /** The entry or group added last: the page brings it into sight. */
  const [added, setAdded] = useState<string | null>(null);
  const changing = useShoppingChange(composer, listId);
  // Deleted on another device meanwhile: the field is for new entries again.
  const change = changing.change && isThere(changing.change, view) ? changing.change : null;

  const sending = useRef(false);
  async function send() {
    // A second tap while the first is still writing sends nothing twice.
    if (sending.current) return;
    sending.current = true;
    const text = draft;
    setDraft('');
    const sent = await attempt(() => sendShoppingDraft(db, listId, text)).finally(() => {
      sending.current = false;
    });
    // Not stored: the text comes back, unless something new is being typed.
    if (!sent) return setDraft((now) => now || text);
    // Closed first: the newest entry is then brought into sight above the footer where it will stand.
    if (sent.ids.length > 0) composer.current?.sent();
    setAdded(sent.ids.at(-1) ?? null);
    if (sent.ids.length > 0) remember(db, listId, addedLabel(text, sent.ids.length), sent.undo);
  }

  return {
    ...changing,
    change,
    added,
    setAdded,
    draft,
    onDraft: (text: string) => {
      setDraft(text);
      void attempt(() => writeShoppingDraftText(db, listId, text));
    },
    send,
  };
}
