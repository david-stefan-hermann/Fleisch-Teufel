import { useEffect, useRef, type ReactNode } from 'react';
import { FOOT_GROUND, PAGE_SHELL } from '@/lib/pageShell';
import { cn } from '@/lib/utils';

/**
 * Sticky bottom bar for a page's primary action ("… eintragen", "Speichern"). Rendered by `Page`
 * (`footer` prop) after `<main>`, so it sits at the bottom of short pages too and sticks while
 * scrolling long ones. Pages with a footer have no tab bar.
 *
 * `followKeyboard` (through `Page`): the page's box ends at the keyboard while one is open (`PageShell`), then the footer
 * goes without the room for the home indicator the keyboard covers: only 4 px stay
 * under it (the bar iOS lays over the keyboard brings its own space), and `PageShell` goes on with the same ground
 * (`FOOT_GROUND`) behind that bar. It stands over the box the list scrolls in, its line on the last line of the list
 * (`fitPageShell`), so the two never show as a double one. While the whole page fits nothing scrolls behind the footer and it
 * draws no line: a list may end a few pixels above it.
 */
export function PageFooter({
  children,
  className,
  followKeyboard = false,
}: {
  children: ReactNode;
  className?: string;
  followKeyboard?: boolean;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    const box = el?.parentElement?.querySelector(PAGE_SHELL);
    const page = box?.firstElementChild;
    if (!followKeyboard || !el || !page || !box || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      el.toggleAttribute('data-page-fits', box.scrollHeight <= box.clientHeight + 1);
    };
    measure();
    // The page is as high as its box at least and grows with its content.
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    // Not its padding, which follows this footer (`fitPageShell`): the two observers would chase each other.
    observer.observe(box, { box: 'border-box' });
    return () => observer.disconnect();
  }, [followKeyboard]);
  return (
    <div
      ref={bar}
      data-page-footer
      className={cn(
        'z-20 border-t border-border/70 pt-3',
        FOOT_GROUND,
        followKeyboard
          ? 'absolute inset-x-0 bottom-0 data-page-fits:border-transparent data-page-fits:bg-clip-padding pb-[var(--foot-pad)]'
          : 'sticky bottom-0 pb-[calc(var(--safe-bottom)+0.75rem)]',
      )}
    >
      <div className={cn('mx-auto grid w-full max-w-xl gap-2 px-4', className)}>{children}</div>
    </div>
  );
}
