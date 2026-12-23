import { expect, test, type Locator, type Page } from '@playwright/test';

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

/** What hangs on the finger while a row of a `SortableList` is dragged. */
export const preview = (page: Page) => page.locator('[data-drag-preview]');

export async function middle(target: Locator) {
  const b = (await target.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, top: b.y, bottom: b.y + b.height };
}

/** What shows that a finger rested long enough: the row or photo is chosen (`SortableList onHold`), or it lifts. */
const heldMark = (page: Page) =>
  page.locator(
    '[data-drag-preview], [role=checkbox][aria-checked=true][aria-label$="auswählen"], [aria-pressed=true]',
  );

/** The row in the middle of the screen, then a finger on it (left, on the text) that rests until it holds the row. */
export async function lift(
  page: Page,
  target: Locator,
  scroll = true,
): Promise<{ f: Finger; x: number; y: number }> {
  if (scroll) await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(100);
  const box = (await target.boundingBox())!;
  const at = { x: box.x + Math.min(100, box.width / 2), y: box.y + Math.min(28, box.height / 2) };
  const f = await finger(page);
  await f.down(at.x, at.y);
  // A resting finger still trembles.
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(50);
    await f.move(at.x + (i % 2), at.y + (i % 3) * 0.6);
  }
  await expect(heldMark(page).first()).toBeAttached();
  return { f, ...at };
}

export async function glide(
  page: Page,
  f: Finger,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  for (let i = 1; i <= 10; i++) {
    await f.move(from.x + ((to.x - from.x) * i) / 10, from.y + ((to.y - from.y) * i) / 10);
    await page.waitForTimeout(16);
  }
  // The rows have made room.
  await page.waitForTimeout(250);
}

/** Lifts `target`, drags it to where `to` says and lets go. */
export async function drag(
  page: Page,
  target: Locator,
  to: () => Promise<{ x: number; y: number }>,
  during?: () => Promise<void>,
) {
  const { f, x, y } = await lift(page, target);
  const end = await to();
  await glide(page, f, { x, y }, end);
  await during?.();
  await f.up(end.x, end.y);
  await expect(preview(page)).toHaveCount(0);
}

export type At = readonly [x: number, y: number];

/**
 * Several fingers for a view that listens to pointer events: `down` and `up` name all fingers on the glass afterwards.
 * Chromium sends real touch events (CDP). WebKit gets `PointerEvent`s on the element under each finger, without the
 * system's own gestures and without a click at the end.
 */
export async function fingers(page: Page) {
  if (test.info().project.name.startsWith('chromium')) {
    const cdp = await page.context().newCDPSession(page);
    const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', at: readonly At[]) =>
      void (await cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: at.map(([x, y], id) => ({ x, y, id })),
      }));
    return {
      down: (...at: At[]) => send('touchStart', at),
      move: (...at: At[]) => send('touchMove', at),
      up: (...left: At[]) => send('touchEnd', left),
      cancel: () => send('touchCancel', []),
    };
  }
  await page.evaluate(() => {
    // A made-up pointer cannot be captured.
    Element.prototype.setPointerCapture = () => {};
  });
  let on: readonly At[] = [];
  const fire = (type: string, id: number, [x, y]: At) =>
    page.evaluate(
      ([type, id, x, y]) => {
        const w = window as unknown as { __on?: Record<number, Element> };
        w.__on ??= {};
        if (type === 'pointerdown') w.__on[id] = document.elementFromPoint(x, y)!;
        w.__on[id]!.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 100 + id,
            pointerType: 'touch',
            isPrimary: id === 0,
            clientX: x,
            clientY: y,
          }),
        );
      },
      [type, id, x, y] as const,
    );
  const end = async (type: string, left: readonly At[]) => {
    for (let id = on.length - 1; id >= left.length; id--) await fire(type, id, on[id]!);
    on = left;
  };
  return {
    down: async (...at: At[]) => {
      for (let id = on.length; id < at.length; id++) await fire('pointerdown', id, at[id]!);
      on = at;
    },
    move: async (...at: At[]) => {
      for (const [id, p] of at.entries()) await fire('pointermove', id, p);
      on = at;
    },
    up: (...left: At[]) => end('pointerup', left),
    cancel: () => end('pointercancel', []),
  };
}
