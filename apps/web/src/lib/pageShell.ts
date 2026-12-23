/** The scrolling box of a `Page followKeyboard` (`components/PageShell.tsx`). */
export const PAGE_SHELL = '[data-page-shell]';

export const pageShell = () => document.querySelector<HTMLElement>(PAGE_SHELL);
