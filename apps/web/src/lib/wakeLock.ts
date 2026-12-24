/** How long the screen stays on without a tick or a scroll. */
export const AWAKE_MS = 3 * 60 * 1000;

/**
 * Keeps the screen on, for a while after each `renew` (`hooks/useWakeLock.ts`). The system takes the lock away with the page in
 * the background; in Safari it needs https, and the first request a tap. Refused (low battery), the next `renew` tries again.
 */
export class Awake {
  private lock: WakeLockSentinel | null = null;
  private asking = false;
  private on = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Arrow functions: handed out as listeners. */
  readonly renew = () => {
    if (document.visibilityState !== 'visible') return;
    this.on = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(this.release, AWAKE_MS);
    void this.ask();
  };

  readonly release = () => {
    this.on = false;
    clearTimeout(this.timer);
    this.lock?.release().catch(() => {});
    this.lock = null;
  };

  private async ask() {
    // Missing without https and in older systems, whatever the types say.
    const api = (navigator as { wakeLock?: WakeLock }).wakeLock;
    if (!api || this.lock || this.asking) return;
    this.asking = true;
    try {
      const lock = await api.request('screen');
      if (!this.on) return void lock.release().catch(() => {});
      this.lock = lock;
      lock.addEventListener('release', () => {
        if (this.lock === lock) this.lock = null;
      });
    } catch {
      // Not now.
    } finally {
      this.asking = false;
    }
  }
}
