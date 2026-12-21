/**
 * What lies at the bottom of a page: the tab bar and the page footer. Toasts stand above them
 * (`placeToasts` in `lib/notify.ts`), menus keep them free (`DropdownMenuContent`), the assistant's button
 * avoids them (`features/assistant/AssistantButton.tsx`). Its own module, so tests that mock `lib/notify`
 * keep the menus working.
 */
export const BOTTOM_BARS = 'nav[aria-label="Hauptnavigation"], [data-page-footer]';

/**
 * How much the bottom bars take from the bottom of the layout viewport: up to the highest bar that stands
 * in the lower half of the screen (tab bar, page footer), else the home indicator. Pure, for the tests.
 */
export function bottomBarsPx(
  viewportHeight: number,
  safeBottom: number,
  bars: readonly { top: number; height: number }[],
): number {
  let floor = viewportHeight - safeBottom;
  for (const r of bars) {
    if (r.height > 0 && r.top > viewportHeight / 2) floor = Math.min(floor, r.top);
  }
  return Math.max(0, viewportHeight - floor);
}

/** `bottomBarsPx` of the page as it is now (0 outside a browser). */
export function bottomBarsInset(): number {
  if (typeof document === 'undefined') return 0;
  const root = document.documentElement;
  const safeBottom = parseFloat(getComputedStyle(root).getPropertyValue('--safe-bottom')) || 0;
  const bars = [...document.querySelectorAll(BOTTOM_BARS)].map((el) => el.getBoundingClientRect());
  return bottomBarsPx(window.innerHeight, safeBottom, bars);
}
