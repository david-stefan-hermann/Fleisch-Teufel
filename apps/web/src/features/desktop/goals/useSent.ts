import { useState } from 'react';

/**
 * A stored value that is changed at once: what was sent last counts until the stored one moves, so going back to the value
 * before is a change as well while the first one is still being written. Answers the value and how to send another one;
 * `save` says whether it was saved.
 */
export function useSent<T>(stored: T): [value: T, send: (v: T, save: (v: T) => Promise<boolean>) => void] {
  const [sent, setSent] = useState<{ v: T; was: T } | null>(null);
  if (sent && sent.was !== stored) setSent(null);
  const value = sent && sent.was === stored ? sent.v : stored;
  const send = (v: T, save: (v: T) => Promise<boolean>) => {
    if (v === value) return;
    const mine = { v, was: stored };
    setSent(mine);
    void save(v).then((saved) => {
      if (!saved) setSent((now) => (now === mine ? null : now));
    });
  };
  return [value, send];
}
