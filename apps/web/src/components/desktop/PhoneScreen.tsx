import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';

/**
 * The screen a page of the phone's app stands on inside a window of the desktop variant (`PhoneWindow`): as high as its
 * content, scrolling in itself; with `fills` as high as the place it stands in (the right column of the diary). `desktop.css` knows it by `data-phone`.
 */
export function PhoneScreen({
  path,
  scroller,
  fills = false,
  enterSaves,
  onTyped,
  children,
}: {
  /** The address of the page, for the rules of single pages. */
  path: string;
  /** What scrolls. */
  scroller: Ref<HTMLDivElement>;
  /** It fills its place in the page instead of a window. */
  fills?: boolean;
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
      data-phone-fit={fills ? undefined : ''}
      data-phone-path={path}
      className={cn('relative min-h-0 overflow-hidden contain-layout', fills && 'h-full')}
      onKeyDown={onKeyDown}
      onInput={onTyped}
    >
      <div
        ref={scroller}
        data-phone-scroll=""
        className={cn(
          'overflow-y-auto overscroll-contain',
          fills ? 'absolute inset-0' : 'max-h-[calc(100dvh-1.625rem)]',
        )}
      >
        {children}
      </div>
    </div>
  );
}
