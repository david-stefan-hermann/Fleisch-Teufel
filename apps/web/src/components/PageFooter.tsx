import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Sticky bottom bar for a page's primary action ("… eintragen", "Speichern"). Rendered by `Page`
 * (`footer` prop) after `<main>`, so it sits at the bottom of short pages too and sticks while
 * scrolling long ones. Pages with a footer have no tab bar.
 *
 * `followKeyboard` (through `Page`): it stands on the keyboard while one is open (`--kb-bottom`,
 * `useVisualViewport`), then without the room for the home indicator the keyboard covers. Its line lies on
 * the last line of the list above it (`-mt-px`), so the two never show as a double one. While the whole page fits on
 * the screen nothing scrolls behind the footer and it draws no line: a list may end a few pixels above it.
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
    if (!followKeyboard || !el || !page || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const { scrollHeight, clientHeight } = document.documentElement;
      el.toggleAttribute('data-page-fits', scrollHeight <= clientHeight + 1);
    };
    measure();
    // The page is as high as the screen at least and grows with its content, also by the room for the keyboard.
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [followKeyboard]);
  return (
    <div
      ref={bar}
      data-page-footer
      className={cn(
        'sticky z-20 border-t border-border/70 bg-background/90 pt-3 backdrop-blur-md',
        followKeyboard
          ? 'bottom-(--kb-bottom,0px) -mt-px data-page-fits:border-transparent data-page-fits:bg-clip-padding pb-[calc(max(0px,var(--safe-bottom)-var(--kb-height,0px))+0.75rem)]'
          : 'bottom-0 pb-[calc(var(--safe-bottom)+0.75rem)]',
      )}
    >
      <div className={cn('mx-auto grid w-full max-w-xl gap-2 px-4', className)}>{children}</div>
    </div>
  );
}
