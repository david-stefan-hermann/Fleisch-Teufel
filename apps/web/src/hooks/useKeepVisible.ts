import { useEffect } from 'react';
import { scrollIntoBody } from '@/hooks/useVisualViewport';
import { TOAST_GAP } from '@/lib/notify';

/** What the toast in front covers above the footer, measured by its height: it may still be sliding in. */
function toastRoom(): number {
  const toast = document.querySelector<HTMLElement>(
    '[data-sonner-toast][data-front="true"]:not([data-removed="true"])',
  );
  return toast ? toast.offsetHeight + 2 * TOAST_GAP : 0;
}

/**
 * Scrolls the page just as far as the row needs to stand whole between the page's head and its footer, above a toast
 * where there is room. `onlyFromToast`: only a row that stands there already comes out from under the toast.
 */
function keepVisible(key: string, onlyFromToast = false) {
  const row = document.querySelector(`[data-entry="${CSS.escape(key)}"]`);
  const head = document.querySelector('[data-page-head]');
  const foot = document.querySelector('[data-page-footer]');
  if (!row || !head || !foot) return;
  const box = row.getBoundingClientRect();
  const top = head.getBoundingClientRect().bottom;
  const bottom = foot.getBoundingClientRect().top;
  if (onlyFromToast && (box.top < top - 1 || box.bottom > bottom + 1.5)) return;
  const above = bottom - toastRoom();
  const by = scrollIntoBody({ top, bottom: above - top < box.height ? bottom : above }, box);
  if (by !== 0) window.scrollBy(0, by);
}

/**
 * Keeps the row marked `data-entry={key}` in sight on a `Page followKeyboard`: the entry being changed, or the
 * last one written. It scrolls when the key changes, when the keyboard has moved the footer, when the field
 * grows and when a toast would cover the row, never while the person scrolls.
 */
export function useKeepVisible(key: string | null) {
  useEffect(() => {
    if (key === null) return;
    let frame = 0;
    // A frame later: `useVisualViewport` has moved head and footer by then.
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => keepVisible(key));
    };
    later();
    let toastFrame = 0;
    const toasts = new MutationObserver((changes) => {
      const isToast = (n: Node) => n instanceof Element && n.matches('[data-sonner-toast]');
      if (!changes.some((c) => [...c.addedNodes].some(isToast))) return;
      cancelAnimationFrame(toastFrame);
      toastFrame = requestAnimationFrame(() => keepVisible(key, true));
    });
    toasts.observe(document.body, { childList: true, subtree: true });
    const foot = document.querySelector('[data-page-footer]');
    const grows = foot && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(later) : null;
    if (foot) grows?.observe(foot);
    window.addEventListener('resize', later);
    window.visualViewport?.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(toastFrame);
      toasts.disconnect();
      grows?.disconnect();
      window.removeEventListener('resize', later);
      window.visualViewport?.removeEventListener('resize', later);
    };
  }, [key]);
}
