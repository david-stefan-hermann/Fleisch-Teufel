/**
 * Shaking the phone. Knows nothing of what a shake is for: `watchShake` calls back, `useShake` (`hooks/useShake.ts`) is
 * the same for a component. Asking for "Rückgängig" is `components/ShakeUndo.tsx`.
 *
 * The browser gives motion only over https. iOS asks the person first (`DeviceMotionEvent.requestPermission`), only
 * inside a tap, and forgets the answer with the app's process (WebKit keeps it in memory,
 * `WebDeviceOrientationAndMotionAccessController`): it asks again after each new start, never twice in one run. Without a
 * tap the same call tells whether the answer is still there. Everywhere else motion simply comes, or never.
 */

import { isIos } from '@/app/pwa';

/** Stronger than walking or putting the phone down (m/s², without gravity). */
export const SHAKE_FORCE = 14;
/** This many changes of direction within the time are a shake. */
const TURNS = 3;
const WINDOW_MS = 1000;
/** Afterwards it rests: one shake, one call. */
const REST_MS = 1500;

/** Pure, for the tests: gets every motion (time in ms, m/s² without gravity) and says when it was a shake. */
export function shakeDetector() {
  let last: readonly [number, number, number] | null = null;
  let turns: number[] = [];
  let restUntil = 0;
  return (at: number, x: number, y: number, z: number): boolean => {
    if (at < restUntil || Math.hypot(x, y, z) < SHAKE_FORCE) return false;
    if (last && last[0] * x + last[1] * y + last[2] * z < 0) turns.push(at);
    last = [x, y, z];
    turns = turns.filter((t) => at - t <= WINDOW_MS);
    if (turns.length < TURNS) return false;
    last = null;
    turns = [];
    restUntil = at + REST_MS;
    return true;
  };
}

type Ask = () => Promise<'granted' | 'denied'>;

function askOf(): Ask | null {
  if (typeof DeviceMotionEvent === 'undefined') return null;
  const { requestPermission } = DeviceMotionEvent as unknown as { requestPermission?: Ask };
  return requestPermission ? () => requestPermission.call(DeviceMotionEvent) : null;
}

/** Whether this browser can report motion at all: never over plain http. */
export const hasMotion = () => window.isSecureContext && typeof DeviceMotionEvent !== 'undefined';

/** Whether the person has to be asked before motion comes: only on iOS (newer Chrome has the call too and just says yes). */
export const isMotionAsked = () => isIos() && hasMotion() && askOf() !== null;

/**
 * Asks the system for motion: its dialog shows only inside a tap. `open`: it could not be asked now (no tap) or needs to be.
 */
export async function requestMotion(): Promise<'granted' | 'denied' | 'open'> {
  const ask = hasMotion() ? askOf() : null;
  if (!ask) return hasMotion() ? 'granted' : 'denied';
  try {
    return await ask();
  } catch {
    return 'open';
  }
}

/** Calls back for every shake until the returned function is called. Nothing comes before the system allowed it. */
export function watchShake(onShake: () => void): () => void {
  if (!hasMotion()) return () => {};
  const isShake = shakeDetector();
  let down: [number, number, number] | null = null;
  const moved = (e: DeviceMotionEvent) => {
    let { acceleration: a } = e;
    const g = e.accelerationIncludingGravity;
    if (a?.x == null && g?.x != null) {
      // No gyroscope: gravity is what stays the same.
      const now: [number, number, number] = [g.x, g.y ?? 0, g.z ?? 0];
      down = down ? ([0, 1, 2].map((i) => down![i]! * 0.9 + now[i]! * 0.1) as typeof now) : now;
      a = { x: now[0] - down[0], y: now[1] - down[1], z: now[2] - down[2] };
    }
    if (a?.x != null && isShake(e.timeStamp, a.x, a.y ?? 0, a.z ?? 0)) onShake();
  };
  window.addEventListener('devicemotion', moved);
  return () => window.removeEventListener('devicemotion', moved);
}
