import { useEffect } from 'react';
import { scrollIntoBody } from '@/hooks/useVisualViewport';

/** Scrolls the page just as far as the row needs to stand whole between the page's head and its footer. */
function keepVisible(key: string) {
  const row = document.querySelector(`[data-entry="${CSS.escape(key)}"]`);
  const head = document.querySelector('[data-page-head]');
  const foot = document.querySelector('[data-page-footer]');
  if (!row || !head || !foot) return;
  const by = scrollIntoBody(
    { top: head.getBoundingClientRect().bottom, bottom: foot.getBoundingClientRect().top },
    row.getBoundingClientRect(),
  );
  if (by !== 0) window.scrollBy(0, by);
}

/**
 * Keeps the row marked `data-entry={key}` in sight on a `Page followKeyboard`: the entry being changed, or the
 * last one written. It scrolls when the key changes, when the keyboard has moved the footer and when the field
 * grows, never while the person scrolls.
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
    const foot = document.querySelector('[data-page-footer]');
    const grows = foot && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(later) : null;
    if (foot) grows?.observe(foot);
    window.addEventListener('resize', later);
    window.visualViewport?.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(frame);
      grows?.disconnect();
      window.removeEventListener('resize', later);
      window.visualViewport?.removeEventListener('resize', later);
    };
  }, [key]);
}
