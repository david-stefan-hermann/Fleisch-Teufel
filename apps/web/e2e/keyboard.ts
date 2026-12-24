import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The iOS keyboard, which no Playwright browser has: a script puts an own `window.visualViewport` in place before the
 * app loads and does what WebKit does on an iPhone (`WKWebViewIOS.mm`, `WKContentViewInteraction.mm`; compared with the
 * simulator, `docs/plans/2026-12-einkaufsliste.md`):
 *
 * - The layout viewport stays as it is, so everything `sticky` and `fixed` is placed by the real engine.
 * - A field that gets the focus by a tap, or by `focus()` without `preventScroll`, is scrolled to the middle of what the
 *   keyboard leaves, the page with it (`offsetTop`), before any event says that a keyboard is there. The last `focus()`
 *   before the keyboard counts, also one on the field that has the focus already.
 * - The app that comes back focuses its field anew, without `preventScroll` (`comeBack`).
 * - `resize` and `scroll` come `late`, or never (a connected keyboard has none to report: `height` 0).
 * - `window.scrollTo(0, 0)` takes the shift back.
 *
 * Every drawn frame is measured, so a jump of one frame shows.
 */

export interface Phone {
  width: number;
  height: number;
  safeTop: number;
  safeBottom: number;
  /** What the keyboard covers with its bar; iOS reports fractions. */
  keyboard: number;
}

/** What one drawn frame looks like, from the top of the layout viewport. */
export interface Seen {
  /** The visible part. */
  top: number;
  bottom: number;
  headTop: number;
  headBottom: number;
  footTop: number | null;
  footBottom: number | null;
  /** The footer's ground behind the bar of the keyboard. */
  groundTop: number | null;
  fieldTop: number | null;
  fieldBottom: number | null;
  scrolled: number;
}

interface FakeKeyboard {
  options: { height: number; late: number };
  /** Sets what is reported at once (the app in the background, rotation). */
  set: (covered: number, offsetTop?: number) => void;
  /** The app comes back to the front with a field in the focus. */
  comeBack: () => void;
  frames: Seen[];
}
type KeyboardWindow = Window & { __keyboard: FakeKeyboard; __focusInTap: string };

export async function fakeKeyboard(page: Page, height = 335.67, late = 120) {
  await page.context().addInitScript(
    (options) => {
      const w = window as unknown as KeyboardWindow;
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
      const set = (covered: number, offsetTop = 0) => {
        const resized = covered !== state.covered;
        const shifted = offsetTop !== state.offsetTop;
        Object.assign(state, { covered, offsetTop });
        if (resized) viewport.dispatchEvent(new Event('resize'));
        if (shifted) viewport.dispatchEvent(new Event('scroll'));
      };
      let gentle = false;
      /** How far iOS moves the page to have this field in the middle. */
      const shiftFor = (el: Element) => {
        const box = el.getBoundingClientRect();
        const { height } = keyboard.options;
        const middle = (document.documentElement.clientHeight - height) / 2;
        return gentle ? 0 : Math.max(0, Math.min(height, box.top + box.height / 2 - middle));
      };
      const comeBack = () => {
        const field = document.activeElement!;
        gentle = false;
        field.dispatchEvent(new FocusEvent('focus'));
        gentle = false;
        setTimeout(() => set(keyboard.options.height, shiftFor(field)), keyboard.options.late);
      };
      const keyboard: FakeKeyboard = { options, set, comeBack, frames: [] };
      w.__keyboard = keyboard;

      const scrollTo = window.scrollTo.bind(window) as (...a: unknown[]) => void;
      window.scrollTo = ((...a: unknown[]) => {
        scrollTo(...a);
        if (a[0] === 0 && a[1] === 0 && state.offsetTop > 0) setTimeout(() => set(state.covered, 0), 16);
      }) as typeof window.scrollTo;

      const focus = HTMLElement.prototype.focus;
      HTMLElement.prototype.focus = function (o?: FocusOptions) {
        gentle = o?.preventScroll === true;
        focus.call(this, o);
      };
      let timer: ReturnType<typeof setTimeout>;
      document.addEventListener('focusin', (e) => {
        if (!(e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement)) return;
        clearTimeout(timer);
        const { height, late } = keyboard.options;
        if (height === 0) return;
        state.offsetTop = shiftFor(e.target);
        timer = setTimeout(() => {
          // The shift shows first and is only now reported.
          const { offsetTop } = state;
          set(height, offsetTop);
          if (offsetTop > 0) viewport.dispatchEvent(new Event('scroll'));
        }, late);
      });
      document.addEventListener('focusout', () => {
        gentle = false;
        clearTimeout(timer);
        timer = setTimeout(() => {
          const el = document.activeElement;
          if (!(el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)) set(0);
        }, keyboard.options.late);
      });

      // Which element has the focus once every handler of a tap has run: iOS opens the keyboard only for a focus set
      // inside the touch.
      for (const type of ['click', 'touchend'])
        window.addEventListener(type, () => (w.__focusInTap = document.activeElement?.tagName ?? ''));

      const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
      const watch = () => {
        const head = box('[data-page-head]');
        const foot = box('[data-page-footer]');
        const field = box('[data-composer-field]');
        if (head)
          keyboard.frames.push({
            top: state.offsetTop,
            bottom: state.offsetTop + viewport.height,
            headTop: head.top,
            headBottom: head.bottom,
            footTop: foot?.top ?? null,
            footBottom: foot?.bottom ?? null,
            groundTop: box('[data-keyboard-ground]')?.top ?? null,
            fieldTop: field?.top ?? null,
            fieldBottom: field?.bottom ?? null,
            scrolled: document.querySelector('[data-page-shell]')?.scrollTop ?? 0,
          });
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    },
    { height, late },
  );
}

/** Changes the keyboard from here on (another height, a connected one: 0, events later). */
export const setKeyboard = (page: Page, options: Partial<FakeKeyboard['options']>) =>
  page.evaluate((o) => Object.assign((window as unknown as KeyboardWindow).__keyboard.options, o), options);

/** What iOS reports from now on, at once. */
export const report = (page: Page, covered: number, offsetTop = 0) =>
  page.evaluate(
    ([c, o]) => (window as unknown as KeyboardWindow).__keyboard.set(c!, o),
    [covered, offsetTop],
  );

/** The app is in front again: iOS focuses the field anew and brings the keyboard. */
export const comeBack = (page: Page) =>
  page.evaluate(() => (window as unknown as KeyboardWindow).__keyboard.comeBack());

/** Forgets the frames so far. */
export const watchFrames = (page: Page) =>
  page.evaluate(() => void ((window as unknown as KeyboardWindow).__keyboard.frames = []));

export const framesOf = (page: Page): Promise<Seen[]> =>
  page.evaluate(() => (window as unknown as KeyboardWindow).__keyboard.frames);

/** The element that had the focus when the handlers of the last tap were done. */
export const focusInTap = (page: Page) =>
  page.evaluate(() => (window as unknown as KeyboardWindow).__focusInTap);

/** The keyboard is open and the page has come to rest: the foot stands on it, the field is whole, the head in place. */
export async function expectOnKeyboard(page: Page, covered: number) {
  await expect
    .poll(async () => {
      const s = (await framesOf(page)).at(-1);
      if (!s) return 'nothing drawn';
      const height = await page.evaluate(() => document.documentElement.clientHeight);
      if (Math.abs(s.bottom - (height - covered)) > 1)
        return `the keyboard is not there: ${JSON.stringify(s)}`;
      const good =
        Math.abs(s.top) <= 1 &&
        Math.abs(s.headTop) <= 1 &&
        Math.abs(s.footBottom! - s.bottom) <= 1 &&
        s.fieldTop! >= s.headBottom - 1 &&
        s.fieldBottom! <= s.bottom + 1;
      return good ? 'good' : JSON.stringify(s);
    })
    .toBe('good');
}

/** The keyboard is gone: the foot stands at the bottom of the screen. */
export async function expectNoKeyboard(page: Page) {
  await expect
    .poll(async () => {
      const s = (await framesOf(page)).at(-1)!;
      const height = await page.evaluate(() => document.documentElement.clientHeight);
      const atBottom = (y: number | null) => y === null || Math.abs(y - height) <= 1;
      return s.top === 0 && atBottom(s.bottom) && atBottom(s.footBottom) ? 'good' : JSON.stringify(s);
    })
    .toBe('good');
}

/**
 * The head was where it belongs in every frame since `watchFrames`: it is what the person sees jump first. The footer's
 * ground followed it without a gap.
 */
export async function expectHeadStill(page: Page) {
  const frames = await framesOf(page);
  expect(frames.length).toBeGreaterThan(0);
  for (const [i, s] of frames.entries()) {
    const at = `frame ${i + 1} of ${frames.length}: ${JSON.stringify(s)}`;
    expect(Math.abs(s.headTop - s.top), `the head stands still, ${at}`).toBeLessThanOrEqual(1);
    expect(s.top, `nothing is shifted, ${at}`).toBe(0);
    if (s.groundTop !== null && s.footBottom !== null)
      expect(Math.abs(s.groundTop - s.footBottom), `no gap under the footer, ${at}`).toBeLessThanOrEqual(1);
  }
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
