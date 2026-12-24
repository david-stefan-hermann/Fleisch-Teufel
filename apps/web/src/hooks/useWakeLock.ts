import { useEffect, useState } from 'react';
import { pageShell } from '@/lib/pageShell';
import { Awake } from '@/lib/wakeLock';

/**
 * The screen stays on while this page (`Page followKeyboard`) is worked with: from opening it on, and for three minutes after every
 * scroll of its list, every call of the returned function and every return to the app. Never after a mere touch: in a
 * pocket it would stay on.
 */
export function useWakeLock(): () => void {
  const [awake] = useState(() => new Awake());
  useEffect(() => {
    const shell = pageShell();
    const turned = () => (document.visibilityState === 'visible' ? awake.renew() : awake.release());
    awake.renew();
    shell?.addEventListener('scroll', awake.renew, { passive: true });
    document.addEventListener('visibilitychange', turned);
    return () => {
      awake.release();
      shell?.removeEventListener('scroll', awake.renew);
      document.removeEventListener('visibilitychange', turned);
    };
  }, [awake]);
  return awake.renew;
}
