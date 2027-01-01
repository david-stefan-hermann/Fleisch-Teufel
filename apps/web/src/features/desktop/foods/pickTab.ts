import { deskKey } from '@/lib/deskStore';

/** Which draft of marked foods belongs to this browser tab, so that two tabs never write one. */
export interface PickTab {
  /** Its meal; '' none any more, null: this tab never had one. */
  read(): string | null;
  write(mealId: string): void;
  /** Takes the draft for this tab until `release` or its end; false when another tab has it. `own`: it was this tab's. */
  claim(mealId: string, own: boolean): Promise<boolean>;
  release(): void;
}

const KEY = 'foods.pick';
/** After a reload the page before may still hold its lock for a moment. */
const OWN_WAIT_MS = 2000;

/** The tab's meal lies in `sessionStorage`, a Web Lock says that the tab lives. Without locks the storage alone counts. */
export function pickTab(): PickTab {
  let wanted: string | null = null;
  let end: (() => void) | null = null;
  const release = () => {
    wanted = null;
    end?.();
    end = null;
  };
  return {
    read() {
      try {
        return sessionStorage.getItem(deskKey(KEY));
      } catch {
        return null;
      }
    },
    write(mealId) {
      try {
        sessionStorage.setItem(deskKey(KEY), mealId);
      } catch {
        // Storage blocked: the marks last until the reload.
      }
    },
    claim(mealId, own) {
      release();
      wanted = mealId;
      if (!('locks' in navigator)) return Promise.resolve(true);
      return new Promise((done) => {
        const options = own ? { signal: AbortSignal.timeout(OWN_WAIT_MS) } : { ifAvailable: true };
        navigator.locks
          .request(`ft.foodPick.${mealId}`, options, (lock) => {
            done(lock !== null);
            if (!lock || wanted !== mealId) return;
            return new Promise<void>((resolve) => (end = resolve));
          })
          .catch(() => done(false));
      });
    },
    release,
  };
}
