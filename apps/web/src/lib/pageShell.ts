/** The scrolling box of a `Page followKeyboard` (`components/PageShell.tsx`). */
export const PAGE_SHELL = '[data-page-shell]';

export const pageShell = () => document.querySelector<HTMLElement>(PAGE_SHELL);

/**
 * Leaves the room of the head and the footer, which stand over the box, at its top and bottom (`PageShell`, `--head-h`,
 * `--foot-h`). `PageShell` calls it whenever one of them changes its height; who scrolls in the same breath as the footer
 * changes calls it before. The footer's lower padding is left out: it follows the keyboard in CSS (`--foot-pad`), at once and on
 * both sides, or the list would be cut short for a moment and lose its place at the end.
 */
export function fitPageShell(shell: HTMLElement) {
  const { previousElementSibling: head, nextElementSibling: foot } = shell;
  const height = (el: Element | null) => el?.getBoundingClientRect().height ?? 0;
  const pad = foot ? parseFloat(getComputedStyle(foot).paddingBottom) || 0 : 0;
  shell.style.setProperty('--head-h', `${height(head)}px`);
  shell.style.setProperty('--foot-h', `${Math.max(0, height(foot) - pad)}px`);
}

/**
 * The ground of a `PageFooter`, over the pattern and what scrolls behind it. `PageShell` goes on with it below the page,
 * behind the bar iOS lays over the keyboard.
 */
export const FOOT_GROUND = 'bg-background/90 backdrop-blur-md';
