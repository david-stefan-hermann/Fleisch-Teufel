import { useEffect, useRef, type ReactNode } from 'react';
import { PAGE_SHELL } from '@/lib/pageShell';
import { cn } from '@/lib/utils';

/**
 * Sticky bottom bar for a page's primary action ("… eintragen", "Speichern"). Rendered by `Page`
 * (`footer` prop) after `<main>`, so it sits at the bottom of short pages too and sticks while
 * scrolling long ones. Pages with a footer have no tab bar.
 *
 * `followKeyboard` (through `Page`): the page's box ends at the keyboard while one is open (`PageShell`), then the footer
 * goes without the room for the home indicator the keyboard covers. Its line lies on the last line of the list above it
 * (`-mt-px`), so the two never show as a double one. While the whole page fits nothing scrolls behind the footer and it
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
    const page = el?.parentElement;
    const box = el?.closest(PAGE_SHELL);
    if (!followKeyboard || !el || !page || !box || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      el.toggleAttribute('data-page-fits', box.scrollHeight <= box.clientHeight + 1);
    };
    measure();
    // The page is as high as its box at least and grows with its content.
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    observer.observe(box);
    return () => observer.disconnect();
  }, [followKeyboard]);
  return (
    <div
      ref={bar}
      data-page-footer
      className={cn(
        'sticky bottom-0 z-20 border-t border-border/70 bg-background/90 pt-3 backdrop-blur-md',
        followKeyboard
          ? '-mt-px data-page-fits:border-transparent data-page-fits:bg-clip-padding pb-[calc(max(0px,var(--safe-bottom)-var(--kb-height,0px))+0.75rem)]'
          : 'pb-[calc(var(--safe-bottom)+0.75rem)]',
      )}
    >
      <div className={cn('mx-auto grid w-full max-w-xl gap-2 px-4', className)}>{children}</div>
    </div>
  );
}
