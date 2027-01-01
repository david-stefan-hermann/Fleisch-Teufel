import { isTyping } from '@/lib/keyboard';
import { layoutHeight, visibleArea } from '@/lib/viewport';

/**
 * What lies at the bottom of a page: the tab bar and the page footer. Toasts stand above them
 * (`placeToasts` in `lib/notify.ts`), menus keep them free (`DropdownMenuContent`), the assistant's button
 * avoids them (`features/assistant/AssistantButton.tsx`). Its own module, so tests that mock `lib/notify`
 * keep the menus working. The footer of a page in a window (`features/desktop/frame/PhoneWindow.tsx`) is none of them.
 */
export const BOTTOM_BARS = 'nav[aria-label="Hauptnavigation"], [data-page-footer]:not([data-phone-scroll] *)';

/**
 * How much the bottom bars take from the bottom of the layout viewport: up to the highest bar that stands
 * below the first third of what is visible (tab bar, page footer), else the home indicator; never less than
 * what the keyboard covers. A third, not half: above a keyboard a tall `EntryComposer` (waiting photos, several
 * lines) starts higher, and a toast still fits between it and the head. Pure, for the tests.
 */
export function bottomBarsPx(
  viewportHeight: number,
  safeBottom: number,
  bars: readonly { top: number; height: number }[],
  visible: { top: number; bottom: number } = { top: 0, bottom: viewportHeight },
): number {
  let floor = Math.min(viewportHeight - safeBottom, visible.bottom);
  const from = visible.top + (visible.bottom - visible.top) / 3;
  for (const r of bars) {
    if (r.height > 0 && r.top > from) floor = Math.min(floor, r.top);
  }
  return Math.max(0, viewportHeight - floor);
}

/** `bottomBarsPx` of the page as it is now: from the bottom of the layout viewport (what is `fixed`). */
export function bottomBarsNow(): number {
  const root = document.documentElement;
  const safeBottom = parseFloat(getComputedStyle(root).getPropertyValue('--safe-bottom')) || 0;
  const bars = [...document.querySelectorAll(BOTTOM_BARS)].map((el) => el.getBoundingClientRect());
  // Without a field in the focus the keyboard is on its way out, which iOS reports only once it is gone.
  return bottomBarsPx(layoutHeight(), safeBottom, bars, isTyping() ? visibleArea() : undefined);
}

/** The same from the bottom of the visible area, which menus are placed in (0 outside a browser). */
export function bottomBarsInset(): number {
  if (typeof document === 'undefined') return 0;
  return Math.max(0, bottomBarsNow() - (layoutHeight() - visibleArea().bottom));
}
