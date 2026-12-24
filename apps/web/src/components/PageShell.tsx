import { useEffect, useRef, type ReactNode } from 'react';
import { closeKeyboard, hasMarkedText, isTyping, keepFocus, onKeyboardRest } from '@/lib/keyboard';
import { FOOT_GROUND } from '@/lib/pageShell';
import { cn } from '@/lib/utils';
import { visibleArea } from '@/lib/viewport';

/** The finger has to be this far on its way before it counts as a pull, and this far to pull a list from its top. */
const AXIS_PX = 8;
const PULL_PX = 56;

/**
 * The box a `Page followKeyboard` scrolls in: as high as what the keyboard leaves of the screen (`#root` in `index.css`,
 * `lib/keyboard.ts`). The document itself never scrolls, so there is nothing iOS could push the page's head off the
 * screen with, and the head (`sticky` in this box) stands still whatever the keyboard does.
 *
 * - A pull downwards ends typing, as in a messenger: once the finger reaches the keyboard, from the list or from the
 *   field, or when the list already stands at its top. Before that the list scrolls as always.
 * - A tap on a control (a tick, a photo, a group's head) leaves the field its focus: the keyboard would close between the
 *   press and the click, the list move away under the finger and the click be lost. A tap beside every control ends typing.
 * - Only the page and the finger move the list: no scroll anchoring by the browser when a row comes or goes.
 * - Below the box the ground of the footer goes on to the end of the screen and beyond: the bar iOS lays over the keyboard
 *   is see-through and floats, behind it stood the page's pattern. It moves with the box, so there is no gap on the way.
 * - No text in it can be selected and nothing opens the text menu of iOS (rows are held and dragged), except in a field.
 */
export function PageShell({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current!;
    let start: { x: number; y: number; top: boolean; field: Element | null } | null = null;
    /** The finger draws up or down (not along a row). */
    let pulling = false;

    const down = (e: TouchEvent) => {
      const t = e.touches[0]!;
      start = null;
      pulling = false;
      if (e.touches.length !== 1 || !isTyping()) return;
      const field = (e.target as Element).closest('[data-composer-field]');
      start = { x: t.clientX, y: t.clientY, top: box.scrollTop <= AXIS_PX, field };
    };
    const move = (e: TouchEvent) => {
      // A row that is dragged or swiped has claimed the finger.
      if (!start || e.defaultPrevented || !isTyping()) return void (start = null);
      const t = e.touches[0]!;
      const [dx, dy] = [t.clientX - start.x, t.clientY - start.y];
      const { field } = start;
      // With nothing to scroll here iOS would move the whole page under the keyboard instead.
      const scrolls =
        box.scrollHeight > box.clientHeight + 1 || (field && field.scrollHeight > field.clientHeight + 1);
      if (!scrolls && e.cancelable && Math.abs(dy) >= Math.abs(dx)) e.preventDefault();
      if (!pulling) {
        if (Math.hypot(dx, dy) < AXIS_PX) return;
        if (Math.abs(dy) <= Math.abs(dx)) return void (start = null);
        pulling = true;
      }
      // Text marked in the field: the finger is on one of its handles.
      if (dy <= 0 || (field && hasMarkedText(field))) return;
      const inFoot = (e.target as Element).closest('[data-page-footer]') !== null;
      if (t.clientY >= visibleArea().bottom - 4 || (start.top && !inFoot && dy >= PULL_PX)) {
        start = null;
        closeKeyboard();
      }
    };
    const press = (e: MouseEvent) => {
      if (isTyping() && (e.target as Element).closest('button, a')) keepFocus(e);
    };
    /** Whatever iOS shifted all the same goes back. */
    const settle = () => {
      const inside = document.activeElement?.closest('[data-page-shell]') === box || !isTyping();
      if (inside && (window.scrollY > 0 || (window.visualViewport?.offsetTop ?? 0) > 0))
        window.scrollTo(0, 0);
    };

    settle();
    const unlisten = onKeyboardRest(settle);
    box.addEventListener('touchstart', down, { passive: true });
    box.addEventListener('touchmove', move, { passive: false });
    box.addEventListener('mousedown', press);
    window.visualViewport?.addEventListener('scroll', settle);
    window.visualViewport?.addEventListener('resize', settle);
    return () => {
      unlisten();
      box.removeEventListener('touchstart', down);
      box.removeEventListener('touchmove', move);
      box.removeEventListener('mousedown', press);
      window.visualViewport?.removeEventListener('scroll', settle);
      window.visualViewport?.removeEventListener('resize', settle);
    };
  }, []);
  return (
    <>
      <div
        ref={ref}
        data-page-shell=""
        data-scroll-restoration-id="page"
        className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-none [overflow-anchor:none] select-none [-webkit-touch-callout:none]"
      >
        {children}
      </div>
      <div
        aria-hidden
        data-keyboard-ground=""
        className={cn(
          'pointer-events-none fixed inset-x-0 top-[calc(100dvh-var(--kb-height,0px))] h-lvh',
          FOOT_GROUND,
        )}
      />
    </>
  );
}
