import { test, type Page } from '@playwright/test';

export type Finger = {
  down: (x: number, y: number) => Promise<void>;
  move: (x: number, y: number) => Promise<void>;
  up: (x: number, y: number) => Promise<void>;
  /** The system takes the touch (a call, the notification centre). */
  cancel: (x: number, y: number) => Promise<void>;
};

/**
 * One finger. Chromium sends real touch events (CDP). WebKit gets no touch moves from Playwright, so there the same
 * finger is a sequence of `TouchEvent`s on the element under it: the touch sensor and the layout of the
 * iPhone's engine, without the system's own gestures.
 */
export async function finger(page: Page): Promise<Finger> {
  if (test.info().project.name.startsWith('chromium')) {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', x: number, y: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }],
      });
    return {
      down: (x, y) => send('touchStart', x, y).then(() => undefined),
      move: (x, y) => send('touchMove', x, y).then(() => undefined),
      up: (x, y) => send('touchEnd', x, y).then(() => undefined),
      cancel: (x, y) => send('touchCancel', x, y).then(() => undefined),
    };
  }
  const fire = (type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', x: number, y: number) =>
    page.evaluate(
      ([type, x, y]) => {
        type TouchDoc = Document & {
          createTouch(...a: unknown[]): Touch;
          createTouchList(...t: Touch[]): TouchList;
        };
        const doc = document as TouchDoc;
        const w = window as unknown as { __finger?: Element };
        // Touch events stay with the element first touched, as on the device.
        if (type === 'touchstart') w.__finger = document.elementFromPoint(x, y)!;
        const target = w.__finger!;
        const t = doc.createTouch(window, target, 1, x + scrollX, y + scrollY, x, y);
        const touches =
          type === 'touchend' || type === 'touchcancel' ? doc.createTouchList() : doc.createTouchList(t);
        target.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches: touches as unknown as Touch[],
            targetTouches: touches as unknown as Touch[],
            changedTouches: doc.createTouchList(t) as unknown as Touch[],
          }),
        );
      },
      [type, x, y] as const,
    );
  return {
    down: (x, y) => fire('touchstart', x, y),
    move: (x, y) => fire('touchmove', x, y),
    up: (x, y) => fire('touchend', x, y),
    cancel: (x, y) => fire('touchcancel', x, y),
  };
}
