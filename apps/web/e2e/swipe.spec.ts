import { expect, test, type Page } from '@playwright/test';
import { angled, demoRow, mouseSwipe, openSwipeGallery, swipe, toastsSoFar, type PathStep } from './swipe';

/**
 * `SwipeRow` on the gallery with real touch (the plan's v3 cases, owner numbers: hold 200 ms, copy up
 * to 80 px after a hold, pin armed 40 px further, axis bias 0.8). Each case checks the outcome by the
 * toast it shows, the page's scroll and the row's offset.
 */

/** The toasts one action added. */
async function outcomeOf(page: Page, run: () => Promise<unknown>): Promise<string[]> {
  const before = (await toastsSoFar(page)).length;
  await run();
  await page.waitForTimeout(150);
  return (await toastsSoFar(page)).slice(before);
}

const HAFER = 'copy-pin';
const COPIED = '„Haferflocken“ kopiert';
const PINNED = '„Haferflocken“ angepinnt';
const UNPINNED = '„Haferflocken“ nicht mehr angepinnt';

test.describe('touch (Chromium, CDP)', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Playwright sends touch moves to Chromium only');

  test('release outcomes 0 to 5 at their distances', async ({ page }) => {
    await openSwipeGallery(page);
    const cdp = await page.context().newCDPSession(page);
    const row = demoRow(page, HAFER);
    const run = (path: PathStep[]) => outcomeOf(page, () => swipe(page, cdp, row, path));
    // 0: below 44 px nothing.
    expect(await run([{ dx: 40 }])).toEqual([]);
    // 1: quick to 70 px copies; quick to 200 px (band) copies.
    expect(await run([{ dx: 70, speed: 600 }])).toEqual([COPIED]);
    expect(await run([{ dx: 200, speed: 600 }])).toEqual([COPIED]);
    // A slow continuous swipe (250 px/s, the step pattern) to 160 px is no rest: it copies.
    expect(await run([{ dx: 160 }])).toEqual([COPIED]);
    // 2: a rest of 260 ms at 60 px, released there: copies (a hold by accident never costs a copy).
    expect(await run([{ dx: 60 }, { rest: 260 }])).toEqual([COPIED]);
    // 4: rest at 60 px, pull to 100 px: nothing.
    expect(await run([{ dx: 60 }, { rest: 260 }, { dx: 40 }])).toEqual([]);
    // 3: rest at 60 px, pull to 140 px: pins; again: unpins.
    expect(await run([{ dx: 60 }, { rest: 260 }, { dx: 80 }])).toEqual([PINNED]);
    await expect(row.getByRole('img', { name: 'angepinnt' })).toBeVisible();
    expect(await run([{ dx: 60 }, { rest: 260 }, { dx: 80 }])).toEqual([UNPINNED]);
    // 5: pulled to 140 px and back to 76 px: copies.
    expect(await run([{ dx: 60 }, { rest: 260 }, { dx: 80 }, { dx: -64 }])).toEqual([COPIED]);
    // A rest with tremor still holds and pins.
    expect(await run([{ dx: 60 }, { rest: 80 }, { dx: 2 }, { dx: -2 }, { rest: 200 }, { dx: 80 }])).toEqual([
      PINNED,
    ]);
    // The pin pull with a 20° vertical drift pins.
    expect(await run([{ dx: 60 }, { rest: 260 }, angled(20, 85)])).toEqual([UNPINNED]);
    // A pin that saves first says so.
    expect(
      await outcomeOf(page, () =>
        swipe(page, cdp, demoRow(page, 'creates'), [{ dx: 60 }, { rest: 260 }, { dx: 80 }]),
      ),
    ).toEqual(['„Kaffee to go“ als eigenes Lebensmittel gespeichert und angepinnt']);
  });

  test('a left swipe opens the delete button, a tap deletes with undo; leave out the same', async ({
    page,
  }) => {
    await openSwipeGallery(page);
    const cdp = await page.context().newCDPSession(page);
    const banane = demoRow(page, 'delete-Banane');
    await swipe(page, cdp, banane, [{ dx: -120 }], { startX: 300 });
    await banane.getByRole('button', { name: '„Banane“ löschen' }).tap();
    await expect(page.getByText('„Banane“ gelöscht')).toBeVisible();
    await expect(banane).toHaveCount(0);
    const lachs = demoRow(page, 'leave-Lachs');
    await swipe(page, cdp, lachs, [{ dx: -120 }], { startX: 300 });
    await lachs.locator('button[aria-label="„Lachs“ weglassen"][tabindex="0"]').tap();
    await expect(page.getByText('„Lachs“ weggelassen')).toBeVisible();
  });

  test('swipe or scroll: starts up to 51° swipe, steeper starts scroll, a locked swipe stays one', async ({
    page,
  }) => {
    await openSwipeGallery(page);
    const cdp = await page.context().newCDPSession(page);
    const row = demoRow(page, 'copy');
    const COPY = '„Radfahren“ kopiert';
    for (const deg of [20, 30, 40, 45, 50]) {
      // A thumb arc: 30 px at the angle upwards, then flat.
      let r!: Awaited<ReturnType<typeof swipe>>;
      const arc = await outcomeOf(page, async () => {
        r = await swipe(page, cdp, row, [angled(deg, 30, true), { dx: 50 }]);
      });
      expect(arc, `arc ${deg}°`).toEqual([COPY]);
      expect(r.scrolled, `arc ${deg}° scroll`).toBe(0);
      // Straight on, downwards.
      const straight = await outcomeOf(page, async () => {
        r = await swipe(page, cdp, row, [angled(deg, 90)]);
      });
      expect(straight, `straight ${deg}°`).toEqual([COPY]);
      expect(r.scrolled, `straight ${deg}° scroll`).toBe(0);
    }
    // 52°: just outside 51.3°, the page scrolls and the row never moves.
    let r!: Awaited<ReturnType<typeof swipe>>;
    expect(
      await outcomeOf(page, async () => (r = await swipe(page, cdp, row, [angled(52, 120, true)]))),
    ).toEqual([]);
    expect(r.scrolled).toBeGreaterThan(40);
    expect(r.offset).toBe(0);
    // A vertical scroll with 10° of sideways drift scrolls.
    expect(
      await outcomeOf(page, async () => (r = await swipe(page, cdp, row, [angled(80, 160, true)]))),
    ).toEqual([]);
    expect(r.scrolled).toBeGreaterThan(80);
    expect(r.offset).toBe(0);
    // Locked sideways, then 80 px at 70° down: stays a swipe, copies, the page does not scroll.
    expect(
      await outcomeOf(page, async () => (r = await swipe(page, cdp, row, [{ dx: 50 }, angled(70, 80)]))),
    ).toEqual([COPY]);
    expect(r.scrolled).toBe(0);
  });

  test('no layout while a finger drags the row', async ({ page }) => {
    await openSwipeGallery(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const row = demoRow(page, HAFER);
    const layouts = async () => {
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metrics.find((m) => m.name === 'LayoutCount')!.value;
    };
    await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(100);
    const box = (await row.boundingBox())!;
    const y0 = box.y + box.height / 2;
    let x = box.x + 30;
    let y = y0;
    const move = async (dx: number, dy = 0) => {
      x += dx;
      y += dy;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
      await page.waitForTimeout(16);
    };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    for (let i = 0; i < 4; i++) await move(4); // locks horizontal at 8 px
    const start = await layouts();
    for (let i = 0; i < 12; i++) await move(4); // to 64 px
    await page.waitForTimeout(260); // the rest: the pin peeks
    for (let i = 0; i < 20; i++) await move(4, 1.5); // the pull with vertical drift: arms
    for (let i = 0; i < 10; i++) await move(-4); // and back
    const end = await layouts();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(end - start).toBe(0);
  });
});

test.describe('mouse', () => {
  test('the same outcomes and the direction rule with a mouse', async ({ page }) => {
    await openSwipeGallery(page);
    const row = demoRow(page, HAFER);
    const run = (path: PathStep[]) => outcomeOf(page, () => mouseSwipe(page, row, path));
    expect(await run([{ dx: 70, speed: 600 }])).toEqual([COPIED]);
    expect(await run([{ dx: 200, speed: 600 }])).toEqual([COPIED]);
    expect(await run([angled(40, 90)])).toEqual([COPIED]);
    expect(await run([angled(55, 90)])).toEqual([]);
    expect(await run([{ dx: 60 }, { rest: 260 }])).toEqual([COPIED]);
    expect(await run([{ dx: 60 }, { rest: 260 }, { dx: 40 }])).toEqual([]);
    expect(await run([{ dx: 60 }, { rest: 260 }, { dx: 80 }])).toEqual([PINNED]);
    expect(await run([{ dx: 60 }, { rest: 260 }, { dx: 80 }, { dx: -64 }])).toEqual([COPIED]);
    expect(await run([{ dx: 50 }, angled(70, 80)])).toEqual([COPIED]);
  });
});
