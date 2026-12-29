import { expect, type CDPSession, type Locator, type Page } from '@playwright/test';

/**
 * Real touch for `SwipeRow` (rule "Touch-Test vor Abnahme"): CDP `Input.dispatchTouchEvent` in the
 * mockup's step pattern (a move every 16 ms, 250 px/s unless a step says otherwise), so the browser runs
 * its own touch handling, scrolling included. The finger's position follows the clock, not the number of
 * events: a slow machine delivers fewer moves (in this container one every 80 to 100 ms), but the finger
 * still travels at its speed, as a real one does. Chromium only: Playwright sends no touch moves to
 * WebKit, which runs the mouse paths.
 */

/** A part of a finger path: a move by `dx`/`dy` px at `speed` px/s, or a rest of `rest` ms (the finger stays down). */
export type PathStep = { dx: number; dy?: number; speed?: number } | { rest: number };

/** The test's step speed (4 px every 16 ms). */
export const STEP_SPEED = 250;

/**
 * The longest pause between two moves the browser got during a gesture, in ms (`swipe` returns it).
 * Each move waits for the browser to take it (CDP answers once the page handled the touch), so a page or
 * a test process that stalls under load (the full suite in this container) leaves the finger standing
 * still for the page: a pause of `HOLD_MS` (200 ms) is a real rest to `SwipeRow`, which then offers the
 * pin, though the test meant one continuous swipe. Specs that assert "no rest" check this pause.
 */
export const INPUT_STALL_MS = 150;

/** Moves along one step on the clock: `send` gets each position, the last one exactly at the end. */
async function travel(
  page: Page,
  from: { x: number; y: number },
  step: { dx: number; dy?: number; speed?: number },
  send: (x: number, y: number) => Promise<unknown>,
  gaps?: { last: number; max: number },
) {
  const dy = step.dy ?? 0;
  const ms = (Math.hypot(step.dx, dy) / (step.speed ?? STEP_SPEED)) * 1000;
  const t0 = Date.now();
  for (;;) {
    const f = Math.min(1, (Date.now() - t0) / ms);
    await send(from.x + step.dx * f, from.y + dy * f);
    if (gaps) {
      const now = Date.now();
      if (gaps.last) gaps.max = Math.max(gaps.max, now - gaps.last);
      gaps.last = now;
    }
    if (f >= 1) break;
    await page.waitForTimeout(16);
  }
  return { x: from.x + step.dx, y: from.y + dy };
}

/** A move of `dist` px at `deg` degrees from the horizontal, to the right, up (`up`) or down. */
export const angled = (deg: number, dist: number, up = false): PathStep => ({
  dx: dist * Math.cos((deg * Math.PI) / 180),
  dy: (up ? -1 : 1) * dist * Math.sin((deg * Math.PI) / 180),
});

/** Opens the gallery with a fresh account, light and without transitions waiting. */
export async function openSwipeGallery(page: Page) {
  await page.context().addInitScript(() => {
    localStorage.setItem('ft.installHintDismissed', '1');
    // Every toast as it appears, so a spec counts outcomes (a copy, a pin) without timing on toasts.
    const seen: string[] = [];
    (window as unknown as { __toasts: string[] }).__toasts = seen;
    new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes)
          if (n instanceof HTMLElement) {
            const toasts = n.matches('[data-sonner-toast]')
              ? [n]
              : [...n.querySelectorAll('[data-sonner-toast]')];
            for (const t of toasts)
              seen.push(t.querySelector('[data-title]')?.textContent ?? t.textContent ?? '');
          }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`swipe-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
  await page.goto('/design');
  await expect(page.getByRole('heading', { name: 'Designsystem' })).toBeVisible({ timeout: 20_000 });
  // The gallery's endless animations (the analysis scan line, spinners) lay the page out every frame and
  // keep the renderer busy, so touch moves would arrive late and the layout count would include them. The
  // swipe's own pop of the pin stays.
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = '*:not([data-slot=swipe-pin] *) { animation: none !important; }';
    document.head.append(style);
  });
}

/** The toasts shown so far. */
export const toastsSoFar = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { __toasts: string[] }).__toasts]);

/** A demo row of the gallery's section "SwipeRow" (its `data-swipe-demo`). */
export const demoRow = (page: Page, id: string) => page.locator(`li[data-swipe-demo="${id}"]`);

/** The row's horizontal offset now (the sliding layer's transform). */
export const rowOffset = (row: Locator) =>
  row
    .locator('[data-slot=swipe-content]')
    .evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);

/**
 * Puts the row in the middle of the screen (the page can scroll both ways) and runs `path` with one
 * finger from `startX` px inside the row. Returns how far the page scrolled, the row's offset just
 * before the finger lifted and the longest unplanned pause between two moves (`INPUT_STALL_MS`). `onLock` runs after the first 12 px (a check during the drag).
 */
export async function swipe(
  page: Page,
  cdp: CDPSession,
  row: Locator,
  path: PathStep[],
  opts: { startX?: number; beforeUp?: () => Promise<void> } = {},
) {
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(50);
  const box = (await row.boundingBox())!;
  let x = box.x + (opts.startX ?? 30);
  let y = box.y + box.height / 2;
  const scroll0 = await page.evaluate(() => window.scrollY);
  const point = () => [{ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, id: 1 }];
  // Pauses between moves, the planned rests left out (each step starts its own count).
  let stall = 0;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point() });
  const gaps = { last: Date.now(), max: 0 };
  for (const step of path) {
    if ('rest' in step) {
      await page.waitForTimeout(step.rest);
      gaps.last = 0;
      continue;
    }
    ({ x, y } = await travel(
      page,
      { x, y },
      step,
      (tx, ty) =>
        cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: Math.round(tx * 10) / 10, y: Math.round(ty * 10) / 10, id: 1 }],
        }),
      gaps,
    ));
    stall = Math.max(stall, gaps.max);
  }
  await page.waitForTimeout(32);
  const offset = await rowOffset(row);
  await opts.beforeUp?.();
  // The wait for the lift counts as well: until then the finger stands still.
  if (gaps.last) stall = Math.max(stall, Date.now() - gaps.last);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(260);
  const scrolled = (await page.evaluate(() => window.scrollY)) - scroll0;
  return { scrolled, offset, stall };
}

/** The same path with the mouse (pointer events; WebKit, and the mouse path of `SwipeRow`). */
export async function mouseSwipe(page: Page, row: Locator, path: PathStep[], startX = 30) {
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  let x = box.x + startX;
  let y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  const gaps = { last: Date.now(), max: 0 };
  for (const step of path) {
    if ('rest' in step) {
      await page.waitForTimeout(step.rest);
      gaps.last = 0;
      continue;
    }
    ({ x, y } = await travel(page, { x, y }, step, (tx, ty) => page.mouse.move(tx, ty), gaps));
  }
  const offset = await rowOffset(row);
  await page.mouse.up();
  // Until the button is up the row sees a pointer that stands still.
  const stall = Math.max(gaps.max, gaps.last && Date.now() - gaps.last);
  await page.waitForTimeout(260);
  return { offset, stall };
}
