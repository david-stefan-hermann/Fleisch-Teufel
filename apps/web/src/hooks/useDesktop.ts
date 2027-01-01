import { useState } from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';

/** A computer: a mouse or touchpad is the main pointer. A phone and a tablet never match. */
const COMPUTER_QUERY = '(hover: hover) and (pointer: fine)';
/** A computer with a window wide enough for the desktop variant (docs/plans/2026-12-desktop-stage-1.md). */
export const DESKTOP_QUERY = `(min-width: 1024px) and ${COMPUTER_QUERY}`;

let computer: boolean | undefined;
/**
 * Whether the desktop variant can show in this browser at all, whatever the window's width is now. Decided as the page loads
 * and kept until it loads anew: the frame around the pages comes and goes with it, and a tablet that gets a mouse, or a
 * convertible that is folded, would lose what was typed. Leaving a page also makes Chromium's touch emulation say "mouse".
 */
const isComputer = () => (computer ??= !!window.matchMedia?.(COMPUTER_QUERY).matches);
export const useComputer = (): boolean => useState(isComputer)[0];

/** Whether the desktop variant shows, live: a narrow window of a computer has the phone's layout. */
export const useDesktop = (): boolean => {
  const wide = useMediaQuery(DESKTOP_QUERY);
  return useComputer() && wide;
};

/** The same as `useDesktop`, read once (route guards). */
export const isDesktopNow = (): boolean => isComputer() && !!window.matchMedia?.(DESKTOP_QUERY).matches;

/**
 * Keeps `html[data-desktop]` up to date, which every rule of `desktop.css` hangs on. Called before the app renders, so the
 * attribute is there at the first paint and changes before the components do. Returns the end, for tests.
 */
export function startDesktop(): () => void {
  const list = window.matchMedia?.(DESKTOP_QUERY);
  const apply = () =>
    document.documentElement.toggleAttribute('data-desktop', isComputer() && !!list?.matches);
  apply();
  list?.addEventListener('change', apply);
  return () => {
    list?.removeEventListener('change', apply);
    document.documentElement.removeAttribute('data-desktop');
  };
}
