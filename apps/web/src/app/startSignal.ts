/**
 * The app's half of the start guard (`public/start-guard.js`): once React committed its first frame the
 * app marks itself mounted, so the guard stands down, and a reload mark the guard (or its "Neu laden"
 * button) left behind becomes one line in the device error log.
 */
import { recordError } from '@/lib/errorLog';

export const START_GUARD_KEY = 'ft.startGuard';
export const MOUNTED_ATTR = 'data-app-mounted';

export function startGuardMessage(raw: string): string {
  let by: unknown = null;
  try {
    by = (JSON.parse(raw) as { by?: unknown }).by;
  } catch {
    // An unreadable mark still means a blank start happened.
  }
  return by === 'button'
    ? 'Blank start twice: reloaded with the button of the start guard'
    : 'Blank start: reloaded once by the start guard';
}

/** Called once after the first commit (StrictMode may call it twice: the second call finds no mark). */
export function signalAppMounted(): void {
  document.documentElement.setAttribute(MOUNTED_ATTR, '');
  let mark: string | null;
  try {
    mark = sessionStorage.getItem(START_GUARD_KEY);
    if (mark !== null) sessionStorage.removeItem(START_GUARD_KEY);
  } catch {
    return;
  }
  if (mark !== null) recordError(startGuardMessage(mark), 'start');
}
