/** The scrolling box of a `Page followKeyboard` (`components/PageShell.tsx`). */
export const PAGE_SHELL = '[data-page-shell]';

export const pageShell = () => document.querySelector<HTMLElement>(PAGE_SHELL);

/**
 * The ground of a `PageFooter`, over the pattern and what scrolls behind it. `PageShell` goes on with it below the page,
 * behind the bar iOS lays over the keyboard.
 */
export const FOOT_GROUND = 'bg-background/90 backdrop-blur-md';
