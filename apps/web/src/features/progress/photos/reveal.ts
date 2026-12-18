import { useSyncExternalStore } from 'react';

/**
 * Whether the progress photos on the phone are shown sharp ("aufgedeckt"): one state for the progress
 * page, "Fotos hochladen", "Alle Fotos" and the trash. It goes back to blurred whenever the app is
 * hidden (switched away, locked), so a photo never waits sharp on the screen for the next look.
 */
let revealed = false;
const listeners = new Set<() => void>();

function set(value: boolean) {
  if (revealed === value) return;
  revealed = value;
  for (const l of [...listeners]) l();
}

export const isRevealed = () => revealed;
export const setRevealed = set;
export const toggleRevealed = () => set(!revealed);

function onVisibility() {
  if (document.visibilityState === 'hidden') set(false);
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);

export function subscribeRevealed(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useRevealed(): boolean {
  return useSyncExternalStore(subscribeRevealed, isRevealed, () => false);
}
