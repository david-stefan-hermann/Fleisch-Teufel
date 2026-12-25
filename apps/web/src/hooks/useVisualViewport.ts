import { useEffect } from 'react';
import { watchKeyboard } from '@/lib/keyboard';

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
 * The keyboard's own variables (`--kb-height`, for `Page followKeyboard`): `lib/keyboard.ts`.
 */
export function useVisualViewport(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const style = document.documentElement.style;
    let last: ViewportVarValues | null = null;
    const update = () => {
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
    const unwatch = watchKeyboard();
    return () => {
      unwatch();
      vv.removeEventListener('resize', resize);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      style.removeProperty('--vvh');
      style.removeProperty('--vvt');
    };
  }, []);
}

/** Renders nothing; mounts `useVisualViewport` once for the signed-in area. */
export function ViewportVars(): null {
  useVisualViewport();
  return null;
}
