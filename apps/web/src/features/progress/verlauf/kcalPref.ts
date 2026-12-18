import { useSyncExternalStore } from 'react';

/** Per device: whether the kcal chart of the history view shows weeks (default) or single days. */
const KEY = 'ft.verlauf.kcal';

export type KcalMode = 'week' | 'day';

function read(): KcalMode {
  try {
    return localStorage.getItem(KEY) === 'day' ? 'day' : 'week';
  } catch {
    return 'week';
  }
}

let current = read();
const listeners = new Set<() => void>();

function set(mode: KcalMode) {
  current = mode;
  try {
    if (mode === 'day') localStorage.setItem(KEY, 'day');
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode or blocked storage: the switch holds for this session.
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useKcalMode(): [KcalMode, (mode: KcalMode) => void] {
  return [useSyncExternalStore(subscribe, () => current), set];
}
