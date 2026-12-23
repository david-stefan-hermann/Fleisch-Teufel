import { useEffect } from 'react';
import { layoutHeight } from '@/lib/viewport';

/** What `useVisualViewport` last wrote: `--vvh` and `--vvt` in whole pixels. */
export interface ViewportVarValues {
  vvh: number;
  vvt: number;
}

/**
 * The CSS variables for the visual viewport, or null when nothing moved by more than a pixel since `prev`.
 * iOS reports fractional heights and offsets while the keyboard slides in and repeats nearly equal values;
 * writing each of them re-lays-out every dialog that sits on the variables, so a dialog would shiver.
 */
export function viewportVars(
  prev: ViewportVarValues | null,
  vv: { height: number; offsetTop: number },
): ViewportVarValues | null {
  const next = { vvh: Math.round(vv.height), vvt: Math.max(0, Math.round(vv.offsetTop)) };
  if (prev && Math.abs(next.vvh - prev.vvh) <= 1 && Math.abs(next.vvt - prev.vvt) <= 1) return null;
  return next;
}

/** What the keyboard takes from the layout viewport: above and below the visible part, and its whole height. */
export interface KeyboardInsets {
  top: number;
  bottom: number;
  height: number;
}

const NO_KEYBOARD: KeyboardInsets = { top: 0, bottom: 0, height: 0 };

/**
 * The insets for a page that follows the keyboard. The visible part cannot be shifted further than the
 * keyboard is high: an `offsetTop` that iOS leaves behind after closing (WebKit bug 297779) counts for nothing.
 */
export function keyboardInsets(layout: number, vv: { height: number; offsetTop: number }): KeyboardInsets {
  const height = Math.max(0, layout - vv.height);
  const top = Math.min(height, Math.max(0, vv.offsetTop));
  return { top, bottom: height - top, height };
}

/** Whether `next` differs enough from what was written (whole pixels) to write again; no shiver from fractions. */
const moved = (written: KeyboardInsets, next: KeyboardInsets) =>
  (['top', 'bottom', 'height'] as const).some((side) => Math.abs(written[side] - next[side]) > 0.75);

/**
 * After the field lost the focus the values still count until the viewport has not moved for this long: the
 * keyboard slides away meanwhile. A leftover is smaller than any keyboard (`KEYBOARD_MIN_PX`): as long as more is
 * covered, the keyboard is still there, however late iOS reports the next step.
 */
export const KEYBOARD_SETTLE_MS = 500;
const KEYBOARD_MIN_PX = 100;

const NO_KEYBOARD_INPUTS =
  '[type=checkbox], [type=radio], [type=file], [type=date], [type=time], [type=button], [type=submit], [type=range], [type=hidden]';

/** Whether the focus is in a field that opens the keyboard. */
function typing(): boolean {
  const el = document.activeElement;
  return (
    el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !el.matches(NO_KEYBOARD_INPUTS))
  );
}

/**
 * How far `body` (a dialog's scrolling middle part) has to scroll so `field` is fully inside it: negative
 * up, positive down, 0 when it is visible. A field taller than the body shows its top.
 */
export function scrollIntoBody(
  body: { top: number; bottom: number },
  field: { top: number; bottom: number },
): number {
  if (field.top < body.top) return field.top - body.top;
  if (field.bottom > body.bottom) return Math.min(field.bottom - body.bottom, field.top - body.top);
  return 0;
}

/**
 * Mirrors the visual viewport (`--vvh` height, `--vvt` offset from the layout viewport's top) as CSS
 * variables on `<html>`. iOS keeps the layout viewport (and `100dvh`) when the keyboard opens and only
 * shrinks and shifts the visual viewport; dialogs use the variables to stay above the keyboard.
 * Without `visualViewport` the CSS fallbacks (`100dvh`, `0px`) apply.
 *
 * `--kb-top`, `--kb-bottom` and `--kb-height` (`keyboardInsets`) are for a page whose head and footer follow the
 * keyboard (`Page followKeyboard`). They count only while a text field has the focus and until the viewport has
 * come to rest after it (`KEYBOARD_SETTLE_MS`), else they are 0: what iOS leaves behind after closing never
 * moves a bar.
 */
export function useVisualViewport(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const style = document.documentElement.style;
    let last: ViewportVarValues | null = null;
    let insets = NO_KEYBOARD;
    let following = false;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const writeInsets = (next: KeyboardInsets) => {
      if (!moved(insets, next)) return;
      insets = {
        top: Math.round(next.top),
        bottom: Math.round(next.bottom),
        height: Math.round(next.height),
      };
      style.setProperty('--kb-top', `${insets.top}px`);
      style.setProperty('--kb-bottom', `${insets.bottom}px`);
      style.setProperty('--kb-height', `${insets.height}px`);
    };
    const follow = () => {
      clearTimeout(settle);
      if (typing()) following = true;
      else if (following && layoutHeight() - vv.height < KEYBOARD_MIN_PX)
        settle = setTimeout(() => {
          following = false;
          writeInsets(NO_KEYBOARD);
        }, KEYBOARD_SETTLE_MS);
      if (following) writeInsets(keyboardInsets(layoutHeight(), vv));
    };
    const update = () => {
      follow();
      const next = viewportVars(last, vv);
      if (!next) return;
      last = next;
      style.setProperty('--vvh', `${next.vvh}px`);
      style.setProperty('--vvt', `${next.vvt}px`);
    };
    const resize = () => {
      update();
      // Keep a focused dialog field visible once the keyboard has shrunk the dialog: scroll only the
      // dialog's middle part. `scrollIntoView` would also scroll the viewport, iOS would pan it, and the
      // dialog (which follows `--vvt`) would move a second time.
      const active = document.activeElement;
      const body = active instanceof HTMLElement ? active.closest('[data-slot=dialog-body]') : null;
      if (!active || !body) return;
      const by = scrollIntoBody(body.getBoundingClientRect(), active.getBoundingClientRect());
      if (by !== 0) body.scrollTop += by;
    };
    update();
    vv.addEventListener('resize', resize);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    document.addEventListener('focusin', follow);
    document.addEventListener('focusout', follow);
    return () => {
      clearTimeout(settle);
      vv.removeEventListener('resize', resize);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('focusin', follow);
      document.removeEventListener('focusout', follow);
      for (const name of ['--vvh', '--vvt', '--kb-top', '--kb-bottom', '--kb-height'])
        style.removeProperty(name);
    };
  }, []);
}

/** Renders nothing; mounts `useVisualViewport` once for the signed-in area. */
export function ViewportVars(): null {
  useVisualViewport();
  return null;
}
