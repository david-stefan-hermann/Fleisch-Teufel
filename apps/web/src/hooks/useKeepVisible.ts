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

/** Whether the list still stands at `put`, or at its end when it cannot reach that far any more. */
const standsAt = (shell: HTMLElement, put: number) =>
  Math.abs(shell.scrollTop - Math.min(put, shell.scrollHeight - shell.clientHeight)) <= 1;

/**
 * Keeps a row (`data-entry`) in sight on a `Page followKeyboard`, without ever moving the list while the person types:
 *
 * - `editing`, what is being changed in the field: shown when the change begins and when the keyboard has moved the
 *   footer. When it ends, the list goes back to where it stood before, unless the person scrolled meanwhile.
 * - `added`, the entry written last: shown once when it appears.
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
    if (added !== null && shell) show(shell, added);
  }, [added]);
}
