import { useCallback, useEffect, useState } from 'react';

/** So long the cards above may still grow (their data comes from the device and the server). */
const FOLLOW_MS = 700;
const MARK_MS = 2000;

/** Scrolls to a card and marks it for a moment (`desktop.css`, `data-found`). Answers how to do it once more. */
export function useJump(card: string | null): () => void {
  const [nr, setNr] = useState(0);
  useEffect(() => {
    if (!card) return;
    const start = performance.now();
    let frame = 0;
    let found: Element | null = null;
    const follow = () => {
      const at = document.querySelector(`[data-column-card="${card}"]`);
      at?.scrollIntoView({ block: 'nearest' });
      if (!found) at?.setAttribute('data-found', '');
      found ??= at;
      if (performance.now() - start < FOLLOW_MS) frame = requestAnimationFrame(follow);
    };
    const stop = () => cancelAnimationFrame(frame);
    frame = requestAnimationFrame(follow);
    for (const type of ['wheel', 'keydown', 'mousedown'] as const)
      window.addEventListener(type, stop, { once: true, passive: true, capture: true });
    const end = window.setTimeout(() => found?.removeAttribute('data-found'), MARK_MS);
    return () => {
      stop();
      for (const type of ['wheel', 'keydown', 'mousedown'] as const)
        window.removeEventListener(type, stop, { capture: true });
      clearTimeout(end);
      found?.removeAttribute('data-found');
    };
  }, [card, nr]);
  return useCallback(() => setNr((n) => n + 1), []);
}
