import { useEffect, useRef, useState } from 'react';
import { useSent } from '../goals/useSent';

/**
 * A typed value on its way while the page goes away: a reload can end the write before it happens, so the value also
 * lies in the tab until it is saved. `was`: what was stored then; anything newer wins over it.
 */
const parked = <T>(key: string) => ({
  put: (v: T, was: T) => quietly(() => sessionStorage.setItem(key, JSON.stringify({ v, was }))),
  drop: () => quietly(() => sessionStorage.removeItem(key)),
  take: () =>
    quietly(() => {
      const text = sessionStorage.getItem(key);
      sessionStorage.removeItem(key);
      return text === null ? null : (JSON.parse(text) as { v: T; was: T });
    }),
});
/** Storage may be blocked: then only the write itself is left. */
function quietly<R>(run: () => R): R | null {
  try {
    return run();
  } catch {
    return null;
  }
}

/**
 * A typed value that applies as soon as its field is left (`commit`; also when the component or the page goes away, a
 * reload or a hidden tab included), never on the way to it. While it is typed a value from another device or tab waits;
 * without a draft the field shows the stored one. `onSave` answers whether it was saved. `key`: names the value, also
 * apart from that of another account.
 */
export function useDraft<T>(
  key: string,
  stored: T,
  valid: (value: T) => boolean,
  onSave: (value: T) => Promise<boolean>,
): { value: T; typed: boolean; change: (value: T) => void; commit: () => void; cancel: () => void } {
  const [draft, setDraft] = useState<{ v: T } | null>(null);
  const [current, send] = useSent(stored);
  const latest = useRef<(leaving?: boolean) => void>(() => {});
  useEffect(() => {
    latest.current = (leaving) => {
      if (!draft || !valid(draft.v)) return;
      // Once: a page that goes away says so twice, before anything is drawn anew.
      latest.current = () => {};
      setDraft(null);
      const park = parked<T>(key);
      if (leaving) park.put(draft.v, stored);
      send(draft.v, async (v) => {
        const saved = await onSave(v);
        if (saved) park.drop();
        return saved;
      });
    };
  });
  /** What the reload before left behind unsaved. */
  const resume = useRef(() => {});
  useEffect(() => {
    resume.current = () => {
      const left = parked<T>(key).take();
      if (left && left.was === stored && valid(left.v)) send(left.v, onSave);
    };
  });
  useEffect(() => {
    resume.current();
    const gone = () => latest.current(true);
    const hidden = () => {
      if (document.visibilityState === 'hidden') gone();
    };
    window.addEventListener('pagehide', gone);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', gone);
      document.removeEventListener('visibilitychange', hidden);
      latest.current();
    };
  }, []);
  return {
    value: draft ? draft.v : current,
    typed: draft !== null,
    change: (v) => setDraft({ v }),
    commit: () => latest.current(),
    cancel: () => setDraft(null),
  };
}
