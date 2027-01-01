import { useCallback, useSyncExternalStore } from 'react';

const second = () => Math.floor(Date.now() / 1000) * 1000;

/** The time to the second; follows it only while `running`. */
export function useNow(running: boolean): number {
  const subscribe = useCallback(
    (tick: () => void) => {
      if (!running) return () => {};
      const timer = window.setInterval(tick, 500);
      return () => window.clearInterval(timer);
    },
    [running],
  );
  return useSyncExternalStore(subscribe, second);
}
