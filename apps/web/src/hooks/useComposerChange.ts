import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import type { EntryComposerHandle } from '@/components/EntryComposer';

/** What is being changed (`id` null: the name of something new) and its text so far. */
export interface ComposerChange<K extends string> {
  kind: K;
  id: string | null;
  text: string;
  /** The text it began with. */
  base: string;
}

const isSame = <K extends string>(a: ComposerChange<K> | null, kind: K, id: string | null) =>
  a !== null && a.kind === kind && a.id === id;

/**
 * Changing something of the page in its one `EntryComposer`: an entry, the name of a group or a list. `open` brings a text
 * into the field and the focus with it, inside the tap (iOS opens the keyboard only then); the composer may appear with
 * it. `save` writes a change: `finish` (the arrow) calls it, so does opening another one and leaving the page; only
 * `cancel` (the X) drops it. A `finish` that worked closes the keyboard; `save` answering `false` (a failed write) keeps
 * the change, the field and the keyboard. `cancel` leaves the keyboard as it was before: closed when `open` opened it.
 * `keep` hears of every step (null: nothing is changed any more), so the page can hold the text on the device; `start` is
 * what it held when the app was ended: it stands in the field again, without the keyboard. Leaving the page before anything
 * was done with it writes nothing, it waits on. The functions are stable while `save` and `keep` are.
 */
export function useComposerChange<K extends string>(
  composer: RefObject<EntryComposerHandle | null>,
  save: (change: ComposerChange<K>) => void | boolean | Promise<boolean | void>,
  {
    start = null,
    keep,
  }: { start?: ComposerChange<K> | null; keep?: (change: ComposerChange<K> | null) => void } = {},
) {
  const [change, setChange] = useState(start);
  const [held] = useState(start);
  /** For the stable functions, written with every `put`. */
  const latest = useRef(start);
  const wasTyping = useRef(false);

  const put = useCallback(
    (next: ComposerChange<K> | null) => {
      latest.current = next;
      setChange(next);
      keep?.(next);
    },
    [keep],
  );
  const store = useCallback(() => {
    if (latest.current) save(latest.current);
  }, [save]);

  // Leaving the page keeps what was typed into a change.
  useEffect(
    () => () => {
      if (latest.current !== held) store();
    },
    [store, held],
  );

  const open = useCallback(
    (kind: K, id: string | null, text: string) => {
      if (!isSame(latest.current, kind, id)) {
        if (!latest.current) wasTyping.current = composer.current?.isFocused() ?? false;
        store();
        flushSync(() => put({ kind, id, text, base: text }));
      }
      composer.current?.focus();
    },
    [composer, store, put],
  );
  const setText = useCallback(
    (text: string) => {
      if (latest.current) put({ ...latest.current, text });
    },
    [put],
  );
  const cancel = useCallback(() => {
    if (!latest.current) return;
    if (!wasTyping.current) composer.current?.blur();
    put(null);
  }, [composer, put]);
  const finishing = useRef(false);
  const finish = useCallback(async () => {
    const mine = latest.current;
    // A second tap while the first is still writing sends nothing twice.
    if (!mine || finishing.current) return;
    finishing.current = true;
    try {
      if ((await save(mine)) === false || latest.current !== mine) return;
    } finally {
      finishing.current = false;
    }
    put(null);
    composer.current?.sent();
  }, [save, put, composer]);
  /** What is being changed is deleted. */
  const forget = useCallback(
    (ids: readonly string[]) => {
      const id = latest.current?.id;
      if (id && ids.includes(id)) cancel();
    },
    [cancel],
  );
  return { change, open, setText, cancel, finish, forget };
}
