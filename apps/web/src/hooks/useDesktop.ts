import { useSyncExternalStore } from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';

/** A computer: a mouse or touchpad is the main pointer. A phone and a tablet never match. */
const COMPUTER_QUERY = '(hover: hover) and (pointer: fine)';
/** A computer with a window wide enough for the desktop variant (docs/plans/2026-12-desktop-stage-1.md). */
export const DESKTOP_QUERY = `(min-width: 1024px) and ${COMPUTER_QUERY}`;

/** Whether the desktop variant shows, live: a narrow window of a computer has the phone's layout. */
export const useDesktop = (): boolean => useMediaQuery(DESKTOP_QUERY);

let computer = false;
const isComputer = () => (computer ||= !!window.matchMedia?.(COMPUTER_QUERY).matches);
function onComputer(onChange: () => void) {
  const list = window.matchMedia?.(COMPUTER_QUERY);
  list?.addEventListener('change', onChange);
  return () => list?.removeEventListener('change', onChange);
}

/**
 * Whether the desktop variant can show in this browser at all, whatever the window's width is now. Once true it stays true
 * until the page loads anew: a convertible that is folded to a tablet keeps its frame, and with it what was typed.
 */
export const useComputer = (): boolean => useSyncExternalStore(onComputer, isComputer, () => false);

/** The same as `useDesktop`, read once (route guards). */
export const isDesktopNow = (): boolean => !!window.matchMedia?.(DESKTOP_QUERY).matches;

/**
 * Keeps `html[data-desktop]` up to date, which every rule of `desktop.css` hangs on. Called before the app renders, so the
 * attribute is there at the first paint and changes before the components do. Returns the end, for tests.
 */
export function startDesktop(): () => void {
  const list = window.matchMedia?.(DESKTOP_QUERY);
  const apply = () => document.documentElement.toggleAttribute('data-desktop', !!list?.matches);
  apply();
  list?.addEventListener('change', apply);
  return () => {
    list?.removeEventListener('change', apply);
    document.documentElement.removeAttribute('data-desktop');
  };
}
