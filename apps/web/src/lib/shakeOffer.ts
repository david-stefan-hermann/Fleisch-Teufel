import { isMotionAsked, requestMotion } from '@/lib/shake';

/**
 * When the person is asked for shaking (`components/ShakeUndo.tsx`). The app asks once on a device, at the first
 * deletion: there is something to take back then. iOS forgets its own answer when the app is closed; who wants to shake
 * is asked by the system once in every run of the app, again at the first deletion and never before.
 * A no, to the app or to the system, is final: "Rückgängig" in the ⋯ stays.
 */
const KEY = 'ft.shake';
type Wanted = 'on' | 'off' | null;

let wanted: Wanted | undefined;
let open = false;
/** The system is being asked or gave its answer in this run. */
let settled = false;
const listeners = new Set<() => void>();

function read(): Wanted {
  if (wanted !== undefined) return wanted;
  try {
    const kept = localStorage.getItem(KEY);
    return (wanted = kept === 'on' || kept === 'off' ? kept : null);
  } catch {
    return null;
  }
}

function write(next: 'on' | 'off') {
  wanted = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* private mode: asked again in the next run */
  }
}

function show(next: boolean) {
  open = next;
  listeners.forEach((l) => l());
}

function askSystem() {
  settled = true;
  void requestMotion().then((answer) => {
    // Asked outside a tap: the next deletion tries again.
    if (answer === 'open') settled = false;
    if (answer === 'denied') write('off');
  });
}

export const shakeOffer = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  isOpen: () => open,
  /** The answer to the app's question, inside its tap: a yes goes on to the system at once. */
  answer(yes: boolean) {
    if (!open) return;
    write(yes ? 'on' : 'off');
    show(false);
    if (yes) askSystem();
  },
};

/** Call it inside the tap that did something worth taking back, before anything is awaited. */
export function offerShake(): void {
  if (settled || !isMotionAsked()) return;
  const now = read();
  if (now === null) show(true);
  else if (now === 'on') askSystem();
}
