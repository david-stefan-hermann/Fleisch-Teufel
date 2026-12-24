import { useEffect, useEffectEvent } from 'react';
import { watchShake } from '@/lib/shake';

/** Calls `onShake` when the phone is shaken while the component is on the screen (`lib/shake.ts`). */
export function useShake(onShake: () => void): void {
  const shaken = useEffectEvent(onShake);
  useEffect(() => watchShake(() => shaken()), []);
}
