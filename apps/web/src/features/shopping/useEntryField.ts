import {
  allEntries,
  holdBackTwins,
  isPutAway,
  MAX_SHOPPING_GROUP_NAME,
  MAX_SHOPPING_LIST_NAME,
  shoppingCheckId,
  shoppingTextKey,
  splitEntries,
  type ShoppingListView,
  UNNAMED_SHOPPING_LIST,
} from '@ft/shared';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useDb } from '@/app/session';
import type { EntryComposerHandle } from '@/components/EntryComposer';
import {
  editShoppingEntry,
  finishShoppingChange,
  readShoppingList,
  renameShoppingGroup,
  renameShoppingList,
  sendShoppingDraft,
  writeShoppingDraftChange,
  writeShoppingDraftText,
  type ShoppingDraftChange,
  type ShoppingFieldStart,
} from '@/db/shopping';
import { useComposerChange, type ComposerChange } from '@/hooks/useComposerChange';
import { setGroupExpanded, SHOPPING_CLOSED } from '@/lib/expandedGroups';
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
 * `useShoppingUndo`). On the page of a list (`onList`) a change that is not finished waits on the device, in case iOS ends
 * the app: `start`, what waited there. Never the name of a new group, whose selection would be gone.
 */
export function useShoppingChange(
  composer: RefObject<EntryComposerHandle | null>,
  scope: string,
  onList?: { start: ShoppingDraftChange | null },
) {
  const db = useDb();
  const save = useCallback(
    ({ kind, id, text }: ComposerChange<ShoppingChange>) => {
      if (id === null) return true;
      if (kind === 'entry')
        return attempt(scope, () =>
          finishShoppingChange(db, scope, () => editShoppingEntry(db, id, text)),
        ).then((done) => {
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
      return attempt(scope, () =>
        finishShoppingChange(db, scope, () =>
          kind === 'group' ? renameShoppingGroup(db, id, text) : renameShoppingList(db, id, text),
        ),
      ).then((undo) => {
        if (!undo) return false;
        remember(db, scope, kind === 'group' ? 'Gruppe umbenannt' : 'Liste umbenannt', undo);
        return true;
      });
    },
    [db, scope],
  );
  const keeps = onList !== undefined;
  const keep = useCallback(
    (change: ComposerChange<ShoppingChange> | null) => {
      if (!keeps) return;
      const waits =
        change && change.kind !== 'newGroup' && change.id !== null && change.text !== change.base
          ? { kind: change.kind, id: change.id, text: change.text, base: change.base }
          : null;
      void attempt(scope, () => writeShoppingDraftChange(db, scope, waits));
    },
    [db, scope, keeps],
  );
  return useComposerChange<ShoppingChange>(composer, save, { start: onList?.start, keep });
}

function isThere({ kind, id }: ComposerChange<ShoppingChange>, view: ShoppingListView): boolean {
  if (kind === 'entry') return allEntries(view).some((e) => e.item.id === id);
  if (kind === 'group') return view.allGroups.some((g) => g.id === id);
  return true;
}

/** The texts that say something, one below the other. */
const joined = (...texts: string[]) => texts.filter((t) => t.trim()).join('\n');

/** The second tap of a double tap is no answer to what the first one showed. */
const HINT_MS = 500;

/**
 * The one field at the foot of a list: new entries (the text is the draft kept in `kv`) or a change
 * (`useShoppingChange`). While something is changed the draft waits and comes back afterwards.
 *
 * A line that stands open on the list already is not sent at once: the entry is shown and marked (`twin`), the line stays in
 * the field, the others go. Sending again adds it all the same.
 */
export function useEntryField({
  composer,
  listId,
  start,
  view,
  into = null,
}: {
  composer: RefObject<EntryComposerHandle | null>;
  listId: string;
  /** What waited as the page opened. */
  start: ShoppingFieldStart;
  view: ShoppingListView;
  /** The group new entries go into (the desktop's choice); null: their usual one. */
  into?: string | null;
}) {
  const db = useDb();
  const [draft, setDraftState] = useState(start.text);
  /** `draft` without waiting for the render: a second Enter may come before it. */
  const typed = useRef(start.text);
  const setDraft = useCallback((text: string) => {
    typed.current = text;
    setDraftState(text);
  }, []);
  /** Texts sent while an earlier one was still being written, in their order. */
  const queue = useRef<string[]>([]);
  /** The entry or group added last: the page brings it into sight. */
  const [added, setAdded] = useState<string | null>(null);
  const changing = useShoppingChange(composer, listId, { start: start.change });
  // The text of a change that lost its entry is a draft from now on.
  const { moved, text: startText } = start;
  useEffect(() => {
    if (moved) void attempt(listId, () => writeShoppingDraftText(db, listId, startText));
  }, [db, listId, moved, startText]);
  // Deleted on another device meanwhile: the field is for new entries again.
  const change = changing.change && isThere(changing.change, view) ? changing.change : null;

  const [twin, setTwin] = useState<string | null>(null);
  /** The lines (their keys) in the field whose twin was shown. */
  const warned = useRef<ReadonlySet<string>>(new Set());
  const shownAt = useRef(-HINT_MS);
  /** Brings an entry or a group into sight, out of a closed group or "Erledigt" too. */
  async function bring(ids: readonly string[]) {
    for (const item of await db.shoppingItems.bulkGet([...ids]))
      if (item?.groupId) setGroupExpanded(item.groupId, false, SHOPPING_CLOSED);
    for (const check of await db.shoppingChecks.bulkGet(ids.map(shoppingCheckId)))
      if (check && isPutAway(check)) setGroupExpanded(`done:${listId}`, false, SHOPPING_CLOSED);
    setAdded(ids.at(-1) ?? null);
  }

  const sending = useRef(false);
  async function send() {
    if (performance.now() - shownAt.current < HINT_MS) return;
    const text = typed.current;
    if (sending.current) {
      // Enter again while the first still writes: this text waits its turn, the field is free for the next one. A
      // second tap finds it empty and sends nothing twice.
      if (text.trim()) {
        queue.current.push(text);
        setDraft('');
      }
      return;
    }
    sending.current = true;
    try {
      let stored = await sendText(text, view, true);
      while (stored && queue.current.length > 0) {
        // The page may not have drawn the entries just written yet.
        const fresh = (await readShoppingList(db, listId))?.view ?? view;
        stored = await sendText(queue.current.shift()!, fresh, false);
      }
    } finally {
      sending.current = false;
    }
  }

  /** `inField`: the text still stands in the field, else it waited in the queue. False: it could not be stored. */
  async function sendText(text: string, shown: ShoppingListView, inField: boolean): Promise<boolean> {
    const { now, rest, keys, twin: same, first } = holdBackTwins(shown, text, warned.current);
    warned.current = new Set(inField ? keys : [...warned.current, ...keys]);
    if (same || inField) setTwin(same);
    /** What was typed since; a text in the field is all there is. */
    const since = inField ? '' : typed.current;
    if (same) {
      shownAt.current = performance.now();
      if (!now) {
        if (!inField) {
          setDraft(joined(text, since));
          await attempt(listId, () =>
            writeShoppingDraftText(db, listId, joined(text, ...queue.current, since)),
          );
        }
        await bring([same]);
        return true;
      }
    }
    const left = joined(rest, since);
    setDraft(left);
    const sent = await attempt(listId, () =>
      sendShoppingDraft(
        db,
        listId,
        now,
        { text: joined(rest, ...queue.current, since), photos: first },
        into,
      ),
    );
    // Not stored: the text comes back, unless something new is being typed; what waited is never dropped.
    if (!sent) {
      const waited = queue.current.splice(0);
      if (typed.current === left) setDraft(joined(text, ...waited, since));
      else if (waited.length > 0) setDraft(joined(text, ...waited, typed.current));
      return false;
    }
    if (sent.ids.length > 0) remember(db, listId, addedLabel(now, sent.ids.length), sent.undo);
    // The rest is still there to be answered, and so is the keyboard.
    if (same) {
      await bring([same]);
      return true;
    }
    // Closed first: the newest entry is then brought into sight above the footer where it will stand.
    if (sent.ids.length > 0) composer.current?.sent();
    await bring(sent.ids);
    return true;
  }

  return {
    ...changing,
    change,
    added,
    setAdded,
    /** For `useShoppingUndo`: what was taken back; null at the tap. */
    show: (id: string | null) => (id === null ? setAdded(null) : bring([id])),
    draft,
    /** The entry a line in the field is the same as. */
    twin,
    onDraft: (text: string) => {
      setDraft(text);
      setTwin(null);
      setAdded(null);
      const lines = new Set(splitEntries(text).map(shoppingTextKey));
      warned.current = new Set([...warned.current].filter((key) => lines.has(key)));
      void attempt(listId, () => writeShoppingDraftText(db, listId, joined(...queue.current, text)));
    },
    send,
  };
}
