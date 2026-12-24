import { useEffect, useRef } from 'react';
import { scrollIntoBody } from '@/hooks/useVisualViewport';
import { onKeyboardMove } from '@/lib/keyboard';
import { fitPageShell, pageShell } from '@/lib/pageShell';

/**
 * Scrolls the page just as far as the row needs to stand whole between the page's head and its footer.
 */
function show(shell: HTMLElement, key: string) {
  const row = shell.querySelector(`[data-entry="${CSS.escape(key)}"]`);
  const head = document.querySelector('[data-page-head]');
  const foot = document.querySelector('[data-page-footer]');
  if (!row || !head || !foot) return;
  fitPageShell(shell);
  const box = row.getBoundingClientRect();
  const top = head.getBoundingClientRect().bottom;
  const bottom = foot.getBoundingClientRect().top;
  const by = scrollIntoBody({ top, bottom }, box);
  if (by !== 0) shell.scrollTop += by;
}

/** How long the list may still be growing after an entry was added. */
const SETTLE_MS = 600;

/** Whether the list still stands at `put`, or at its end when it cannot reach that far any more. */
const standsAt = (shell: HTMLElement, put: number) =>
  Math.abs(shell.scrollTop - Math.min(put, shell.scrollHeight - shell.clientHeight)) <= 1;

/**
 * Keeps a row (`data-entry`) in sight on a `Page followKeyboard`, without ever moving the list while the person types:
 *
 * - `editing`, what is being changed in the field: shown when the change begins and when the keyboard has moved the
 *   footer. When it ends, the list goes back to where it stood before, unless the person scrolled meanwhile.
 * - `added`, the entry written last: shown when it appears, and again when the list grows in the moment after (its group opens for
 *   it, other new rows arrive above it), unless the person has scrolled.
 */
export function useKeepVisible({ editing, added }: { editing: string | null; added: string | null }) {
  /** Where the list stood when the change began, and where it was put since. */
  const place = useRef<{ before: number; put: number } | null>(null);

  useEffect(() => {
    const shell = pageShell();
    if (!shell) return;
    if (editing === null) {
      const was = place.current;
      place.current = null;
      if (was && standsAt(shell, was.put)) shell.scrollTop = was.before;
      return;
    }
    place.current ??= { before: shell.scrollTop, put: shell.scrollTop };
    const here = place.current;
    const bring = () => {
      if (!standsAt(shell, here.put)) return;
      show(shell, editing);
      here.put = shell.scrollTop;
    };
    // Another one was tapped after scrolling: from here on the list stands where the person put it.
    if (!standsAt(shell, here.put)) here.before = here.put = shell.scrollTop;
    bring();
    return onKeyboardMove(bring);
  }, [editing]);

  useEffect(() => {
    const shell = pageShell();
    if (added === null || !shell) return;
    show(shell, added);
    if (typeof ResizeObserver === 'undefined') return;
    let put = shell.scrollTop;
    const observer = new ResizeObserver(() => {
      if (!standsAt(shell, put)) return;
      show(shell, added);
      put = shell.scrollTop;
    });
    observer.observe(shell.firstElementChild!);
    const timer = setTimeout(() => observer.disconnect(), SETTLE_MS);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [added]);
}
