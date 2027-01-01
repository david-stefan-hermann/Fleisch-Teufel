import { useEffect, useRef } from 'react';

/**
 * Left and right for the photos of a page. A field, a slider or a switch with the focus keeps them, unless the mouse is
 * on a photo (`over`). Windows and menus come first.
 */
export function useArrowKeys(over: { current: boolean }, step: (by: 1 | -1) => void) {
  const latest = useRef(step);
  useEffect(() => {
    latest.current = step;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : null;
      if (!by || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (document.querySelector('[role=dialog], [role=menu], [role=listbox]')) return;
      const at = e.target instanceof Element ? e.target : null;
      if (at?.closest('input, textarea, select')) return;
      // Who stands on a control with the keyboard means the control, also while the mouse rests on a photo.
      if (at?.closest('[role=slider], [role=radio]') && (!over.current || at.matches(':focus-visible')))
        return;
      e.preventDefault();
      e.stopPropagation();
      latest.current(by);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [over]);
}
