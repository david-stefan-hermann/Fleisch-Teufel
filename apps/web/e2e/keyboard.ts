import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The iOS keyboard, which no Playwright browser has: a script puts an own `window.visualViewport` in place before
 * the app loads and plays what iOS reports, frame by frame and in fractions of a pixel. The layout viewport stays as it
 * is, as on the iPhone, so everything `sticky` and `fixed` is placed by the real engine.
 */

/** One state of the visual viewport: how much the keyboard covers and how far the page is shifted under it. */
export interface KeyboardFrame {
  /** Pixels the keyboard covers. */
  covered: number;
  offsetTop: number;
}

/** What the page looks like in one frame, in the coordinates of the layout viewport. */
export interface Seen {
  top: number;
  bottom: number;
  headTop: number;
  headBottom: number;
  footTop: number;
  footBottom: number;
  fieldTop: number;
  fieldBottom: number;
  sideways: number;
}

interface FakeKeyboard {
  set: (frame: KeyboardFrame) => void;
}

export async function fakeKeyboard(page: Page) {
  await page.context().addInitScript(() => {
    const state = { covered: 0, offsetTop: 0 };
    class FakeViewport extends EventTarget {
      readonly scale = 1;
      readonly offsetLeft = 0;
      get width() {
        return document.documentElement.clientWidth;
      }
      get height() {
        return document.documentElement.clientHeight - state.covered;
      }
      get offsetTop() {
        return state.offsetTop;
      }
      get pageTop() {
        return window.scrollY + state.offsetTop;
      }
      get pageLeft() {
        return window.scrollX;
      }
    }
    const viewport = new FakeViewport();
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport });
    (window as unknown as { __keyboard: FakeKeyboard }).__keyboard = {
      set(next) {
        const resized = next.covered !== state.covered;
        const shifted = next.offsetTop !== state.offsetTop;
        Object.assign(state, next);
        if (resized) viewport.dispatchEvent(new Event('resize'));
        if (shifted) viewport.dispatchEvent(new Event('scroll'));
      },
    };
    // Which element has the focus once every handler of a click has run: iOS opens the keyboard only for a
    // focus set inside the touch.
    window.addEventListener('click', () => {
      (window as unknown as { __focusInTap: string }).__focusInTap = document.activeElement?.tagName ?? '';
    });
  });
}

/**
 * Plays the frames and returns what stood where in each. All in one task: the app moves its bars inside the events and
 * reading a box lays the page out, while a drawn frame takes software WebKit up to a second under load, and a keyboard
 * that stands still that long has come to rest for the app (`KEYBOARD_SETTLE_MS`).
 */
export function play(page: Page, frames: KeyboardFrame[]): Promise<Seen[]> {
  return page.evaluate(async (list) => {
    const { __keyboard } = window as unknown as { __keyboard: FakeKeyboard };
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const out: Seen[] = [];
    for (const frame of list) {
      __keyboard.set(frame);
      const vv = window.visualViewport!;
      const [head, foot, field] = [
        box('[data-page-head]'),
        box('[data-page-footer]'),
        box('main ~ * textarea'),
      ];
      out.push({
        top: vv.offsetTop,
        bottom: vv.offsetTop + vv.height,
        headTop: head.top,
        headBottom: head.bottom,
        footTop: foot.top,
        footBottom: foot.bottom,
        fieldTop: field.top,
        fieldBottom: field.bottom,
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      });
    }
    await new Promise((r) => requestAnimationFrame(r));
    return out;
  }, frames);
}

/** The keyboard sliding from one state to the other in fractional steps (iOS: about 250 ms). */
export function slide(from: KeyboardFrame, to: KeyboardFrame, steps = 9): KeyboardFrame[] {
  return Array.from({ length: steps }, (_, i) => {
    // Eased like the keyboard, never a whole number on the way.
    const f = i === steps - 1 ? 1 : Math.sin(((i + 1) / steps) * (Math.PI / 2));
    const covered = from.covered + (to.covered - from.covered) * f;
    // On the way the visible part never leaves the layout viewport (only a value left behind does).
    const offsetTop = from.offsetTop + (to.offsetTop - from.offsetTop) * f;
    return { covered, offsetTop: i === steps - 1 ? offsetTop : Math.min(covered, offsetTop) };
  });
}

/** Head and foot stand at the edges of the visible area, the field is whole between them, nothing scrolls sideways. */
export function expectAtEdges(seen: Seen[], what: string) {
  seen.forEach((s, i) => {
    const at = `${what}, frame ${i + 1} of ${seen.length}: ${JSON.stringify(s)}`;
    expect(Math.abs(s.headTop - s.top), `head at the top, ${at}`).toBeLessThanOrEqual(1);
    expect(Math.abs(s.footBottom - s.bottom), `foot at the bottom, ${at}`).toBeLessThanOrEqual(1);
    expect(s.fieldTop, `field below the head, ${at}`).toBeGreaterThanOrEqual(s.headBottom - 1);
    expect(s.fieldBottom, `field above the keyboard, ${at}`).toBeLessThanOrEqual(s.bottom + 1);
    expect(s.sideways, `nothing scrolls sideways, ${at}`).toBeLessThanOrEqual(0);
  });
}

/**
 * Taps with a finger once the element has come to rest under it: the finger must hit the element there, and the person
 * must be able to see the place.
 */
export async function touch(page: Page, target: Locator) {
  let point = { x: 0, y: 0 };
  await expect
    .poll(async () => {
      const box = await target.boundingBox();
      if (!box) return 'not there';
      point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      return target.evaluate((el, { x, y }) => {
        const vv = window.visualViewport!;
        if (y < vv.offsetTop || y > vv.offsetTop + vv.height) return 'behind the keyboard';
        const over = document.elementFromPoint(x, y);
        return over && el.contains(over) ? 'hit' : `covered by ${over?.outerHTML.slice(0, 120)}`;
      }, point);
    })
    .toBe('hit');
  await page.touchscreen.tap(point.x, point.y);
}
