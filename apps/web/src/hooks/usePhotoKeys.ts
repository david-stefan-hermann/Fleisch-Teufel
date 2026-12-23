import { useEffect, type RefObject } from 'react';

/** Something above the viewer (a dialog, a menu) has the keys. */
const coveredBy = (viewer: Element | null) =>
  [...document.querySelectorAll('[role=dialog], [role=menu]')].some((layer) => !layer.contains(viewer));

/**
 * The keys of a big photo (`PhotoViewer`, `PhotoStack`): the arrows left and right, and Escape where no layer around it
 * takes it. A missing action leaves the key alone.
 */
export function usePhotoKeys(
  viewer: RefObject<Element | null>,
  keys: { onPrev: (() => void) | false; onNext: (() => void) | false; onEscape?: () => void },
) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || coveredBy(viewer.current)) return;
      const target = e.target as HTMLElement | null;
      // A field or slider beside the photo has the keys.
      if (target?.closest('input, textarea, select, [role=slider]')) return;
      const act = { ArrowLeft: keys.onPrev, ArrowRight: keys.onNext, Escape: keys.onEscape }[e.key];
      if (!act) return;
      act();
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
}
