import { useEffect, useRef, useState } from 'react';
import { useSent } from '../goals/useSent';

/**
 * A typed value that applies as soon as its field is left (`commit`; also when the page goes away), never on the way to it.
 * While it is typed a value from another device or tab waits; without a draft the field shows the stored one. `onSave`
 * answers whether it was saved.
 */
export function useDraft<T>(
  stored: T,
  valid: (value: T) => boolean,
  onSave: (value: T) => Promise<boolean>,
): { value: T; typed: boolean; change: (value: T) => void; commit: () => void; cancel: () => void } {
  const [draft, setDraft] = useState<{ v: T } | null>(null);
  const [current, send] = useSent(stored);
  const latest = useRef<() => void>(() => {});
  useEffect(() => {
    latest.current = () => {
      if (!draft || !valid(draft.v)) return;
      setDraft(null);
      send(draft.v, onSave);
    };
  });
  useEffect(() => () => latest.current(), []);
  return {
    value: draft ? draft.v : current,
    typed: draft !== null,
    change: (v) => setDraft({ v }),
    commit: () => latest.current(),
    cancel: () => setDraft(null),
  };
}
