import type { KeyboardEvent, ReactNode, Ref } from 'react';

/**
 * The screen a page of the phone's app stands on inside a window of the desktop variant (`PhoneWindow`): as high as its
 * content, scrolling in itself. `desktop.css` knows it by `data-phone`.
 */
export function PhoneScreen({
  path,
  scroller,
  enterSaves,
  onTyped,
  children,
}: {
  /** The address of the page, for the rules of single pages. */
  path: string;
  /** What scrolls. */
  scroller: Ref<HTMLDivElement>;
  /** Enter in a field outside a form presses the last button of the page's footer. */
  enterSaves: boolean;
  onTyped: () => void;
  children: ReactNode;
}) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    // Keys from menus and questions of the page come by here too, though they stand elsewhere in the document.
    if (!enterSaves || e.defaultPrevented || e.key !== 'Enter' || !e.currentTarget.contains(t)) return;
    if (!t.matches('input') || t.closest('form')) return;
    e.preventDefault();
    // The field hands over its value first (`blur`), then it is saved.
    t.blur();
    const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-page-footer] button');
    requestAnimationFrame(() => [...buttons].at(-1)?.click());
  };
  return (
    <div
      data-phone=""
      data-phone-fit=""
      data-phone-path={path}
      className="relative min-h-0 overflow-hidden contain-layout"
      onKeyDown={onKeyDown}
      onInput={onTyped}
    >
      <div
        ref={scroller}
        data-phone-scroll=""
        className="max-h-[calc(100dvh-1.625rem)] overflow-y-auto overscroll-contain"
      >
        {children}
      </div>
    </div>
  );
}
