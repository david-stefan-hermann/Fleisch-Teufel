import { expect, test, type Page } from '@playwright/test';
import { fingers, type At } from './finger';
import { entry, field, newList, register, row, shot } from './shoppingPage';
import { contrastViolations, smallTargets } from './tapTargets';

/**
 * The big photos of a shopping list (`PhotoViewerOverlay`, `PhotoStack`) with one and two fingers, in both engines:
 * swiping the cards, zooming, moving, closing, the keyboard, every format.
 */

test.describe.configure({ mode: 'parallel', timeout: 120_000 });
test.use({ colorScheme: 'dark' });

type Format = [w: number, h: number];
const TALL: Format = [900, 1200];
const WIDE: Format = [1200, 900];

/** A list whose entry "Käse" holds pictures of these formats, unfolded. */
async function photosOf(page: Page, formats: Format[]) {
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier', 'Reis', 'Nudeln', 'Butter', 'Quark']);
  const files = await page.evaluate((formats) => {
    return formats.map(([w, h], i) => {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [w, h];
      const g = canvas.getContext('2d')!;
      g.fillStyle = `hsl(${(i * 77 + 10) % 360} 55% 42%)`;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgb(255 255 255 / 0.35)';
      g.lineWidth = 4;
      for (let x = 0; x <= w; x += 100) g.strokeRect(x, -9, 100, h + 18);
      for (let y = 0; y <= h; y += 100) g.strokeRect(-9, y, w + 18, 100);
      g.fillStyle = 'white';
      g.font = `bold ${Math.min(w, h) / 2}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(i + 1), w / 2, h / 2);
      return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]!;
    });
  }, formats);
  await page.locator('input[type=file][accept="image/*"][multiple]').setInputFiles(
    files.map((data, i) => ({
      name: `foto-${i}.jpg`,
      mimeType: 'image/jpeg',
      buffer: Buffer.from(data, 'base64'),
    })),
  );
  await expect(page.getByRole('button', { name: /^Foto \d+ entfernen$/ })).toHaveCount(formats.length, {
    timeout: 60_000,
  });
  await field(page).fill('Käse');
  await field(page).press('Enter');
  await expect(entry(page, 'Käse')).toBeVisible();
  await row(page, 'Käse')
    .getByRole('button', { name: /von „Käse“$/ })
    .tap();
}
const thumb = (page: Page, n: number) => page.getByRole('button', { name: `Foto ${n} groß anzeigen` });
const view = (page: Page) => page.getByRole('dialog', { name: 'Käse' });
const front = (page: Page) => view(page).getByRole('img');
const status = (page: Page) => view(page).getByRole('status');

async function open(page: Page, n = 1) {
  await thumb(page, n).tap();
  await expect(front(page)).toHaveAttribute('alt', `Foto ${n}`);
  await still(page);
}

/** Every card on the screen, from left to right. */
const cards = (page: Page) =>
  view(page)
    .locator('[data-photo-card]')
    .evaluateAll((all) =>
      all
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.x,
            y: r.y,
            w: r.width,
            h: r.height,
            right: r.right,
            seen: Number((el as HTMLElement).style.opacity),
            front: !el.hasAttribute('aria-hidden'),
            loaded: el.hasAttribute('data-loaded'),
          };
        })
        .sort((a, b) => a.x + a.w / 2 - (b.x + b.w / 2)),
    );
const frontCard = async (page: Page) => (await cards(page)).find((c) => c.front)!;

/** All photos are read and nothing moves. */
async function still(page: Page) {
  await expect.poll(async () => (await cards(page)).every((c) => c.loaded)).toBe(true);
  let [before, same] = ['', 0];
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await cards(page));
        same = now === before ? same + 1 : 0;
        before = now;
        return same;
      },
      // A loaded engine may take its time for a frame.
      { intervals: [120] },
    )
    .toBeGreaterThan(2);
}

/** Fingers from one place to another; `then` before they let go. */
async function slide(page: Page, from: At[], to: At[], then?: () => Promise<void>, cancel = false) {
  const f = await fingers(page);
  if (from.length === 2) await f.down(from[0]!);
  await f.down(...from);
  for (let i = 1; i <= 8; i++) {
    await f.move(
      ...from.map(([x, y], n): At => [x + ((to[n]![0] - x) * i) / 8, y + ((to[n]![1] - y) * i) / 8]),
    );
    await page.waitForTimeout(16);
  }
  await then?.();
  if (cancel) await f.cancel();
  else {
    if (to.length === 2) await f.up(to[0]!);
    await f.up();
  }
}
async function tap(page: Page, times: number, [x, y]: At, pause = 90) {
  const f = await fingers(page);
  for (let i = 0; i < times; i++) {
    if (i > 0) await page.waitForTimeout(pause);
    await f.down([x, y]);
    await f.up();
  }
}

test('the cards: swiping, its ends, a pull that is too short or taken away', async ({ page }) => {
  await photosOf(page, [TALL, WIDE, TALL, [900, 900], WIDE]);
  await open(page);
  // Only now: Playwright scrolls to what it taps.
  const scrolled = await page.evaluate(() => window.scrollY);
  await expect(status(page)).toHaveText('1 von 5');
  expect(await cards(page)).toHaveLength(2);
  await shot(page, 'first');
  expect(await smallTargets(page, '[role=dialog]')).toEqual([]);
  expect(await contrastViolations(page, '[role=dialog]')).toEqual([]);

  // The card follows the finger one to one, the next one comes from behind.
  const at = await frontCard(page);
  await slide(page, [[250, 420]], [[130, 424]], async () => {
    const pulled = await cards(page);
    expect(pulled.find((c) => c.front)!.x - at.x).toBeCloseTo(-120, 0);
    await shot(page, 'pulled');
  });
  await expect(status(page)).toHaveText('2 von 5');
  await still(page);
  await shot(page, 'second');
  const [left, middle, right] = await cards(page);
  expect(await cards(page)).toHaveLength(3);
  expect(middle!.front).toBe(true);
  expect(middle!.x + middle!.w / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
  // Both neighbours show beside it, lower than it, on the screen.
  expect(middle!.x - left!.x).toBeGreaterThan(20);
  expect(right!.right - middle!.right).toBeGreaterThan(20);
  expect(left!.x).toBeGreaterThan(8);
  expect(right!.right).toBeLessThan(page.viewportSize()!.width - 8);
  for (const c of [left!, right!]) expect(c.h).toBeLessThan(middle!.h);

  await slide(page, [[200, 420]], [[175, 420]]);
  await still(page);
  await expect(status(page)).toHaveText('2 von 5');
  await slide(page, [[250, 420]], [[100, 420]], undefined, true);
  await still(page);
  await expect(status(page)).toHaveText('2 von 5');
  // Up and down is no way out and no tap.
  await slide(page, [[200, 300]], [[205, 560]]);
  await still(page);
  await slide(page, [[100, 420]], [[250, 420]]);
  await expect(status(page)).toHaveText('1 von 5');
  // Nothing before the first one.
  await slide(page, [[100, 420]], [[300, 420]]);
  await still(page);
  await expect(status(page)).toHaveText('1 von 5');
  expect((await frontCard(page)).x).toBeCloseTo(at.x, 0);
  // Three in a row, faster than the cards move.
  for (let i = 0; i < 3; i++) await slide(page, [[280, 420]], [[120, 420]]);
  await expect(status(page)).toHaveText('4 von 5');
  await still(page);
  await shot(page, 'fourth');
  expect(await cards(page)).toHaveLength(3);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await expect(view(page)).toBeVisible();
});

test('two fingers and a double tap zoom, the zoomed photo moves and does not swipe', async ({ page }) => {
  await photosOf(page, [TALL, WIDE, TALL]);
  await open(page, 2);
  const before = await frontCard(page);
  const centre: At = [195, before.y + before.h / 2];
  const scale = async () => (await frontCard(page)).w / before.w;

  await slide(
    page,
    [
      [165, centre[1]],
      [225, centre[1]],
    ],
    [
      [105, centre[1]],
      [285, centre[1]],
    ],
    async () => expect(await scale()).toBeCloseTo(3, 1),
  );
  await still(page);
  expect(await scale()).toBeCloseTo(3, 1);
  expect((await cards(page)).filter((c) => c.seen > 0)).toHaveLength(1);
  await expect(page.locator('[data-photo-card][aria-hidden]').first()).toHaveCSS('opacity', '0');
  await shot(page, 'zoomed');
  // The page itself did not zoom.
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);

  await slide(page, [[250, centre[1]]], [[150, centre[1]]]);
  await still(page);
  await expect(status(page)).toHaveText('2 von 3');
  expect(await scale()).toBeCloseTo(3, 1);
  // Far to the side: the edge of the photo stops at the edge of the screen.
  for (let i = 0; i < 4; i++) await slide(page, [[350, centre[1]]], [[40, centre[1]]]);
  await still(page);
  expect((await frontCard(page)).right).toBeCloseTo(page.viewportSize()!.width, 0);
  await expect(status(page)).toHaveText('2 von 3');

  // Closer than the whole photo springs back.
  await slide(
    page,
    [
      [60, 300],
      [330, 500],
    ],
    [
      [185, 395],
      [205, 405],
    ],
  );
  await still(page);
  expect(await scale()).toBeCloseTo(1, 2);
  // And swiping goes on.
  await slide(page, [[250, centre[1]]], [[130, centre[1]]]);
  await expect(status(page)).toHaveText('3 von 3');
  await still(page);

  // A double tap: in, to the place tapped, and out again. The view stays.
  const whole = await frontCard(page);
  await tap(page, 2, [whole.x + 40, whole.y + 60]);
  await still(page);
  const near = await frontCard(page);
  expect(near.w / whole.w).toBeGreaterThan(2.4);
  expect(near.x + 40 * (near.w / whole.w)).toBeCloseTo(whole.x + 40, -1);
  await shot(page, 'double-tap');
  await page.waitForTimeout(500);
  await expect(view(page)).toBeVisible();
  await tap(page, 2, [195, 420], 120);
  await still(page);
  expect((await frontCard(page)).w).toBeCloseTo(whole.w, 0);
  await page.waitForTimeout(500);
  await expect(view(page)).toHaveCSS('opacity', '1');
});

test('one tap closes, on the photo, beside it and zoomed, and reacts at once', async ({ page }) => {
  await photosOf(page, [WIDE, TALL]);
  const layer = page.locator('[data-slot="dialog-overlay"]');
  for (const [where, zoomed] of [
    [[195, 420], false],
    [[195, 90], false],
    [[195, 420], true],
  ] as const) {
    await open(page);
    if (zoomed) {
      await tap(page, 2, [195, 420]);
      await still(page);
    }
    await tap(page, 1, where);
    await expect.poll(() => layer.evaluate((el) => getComputedStyle(el).opacity !== '1')).toBe(true);
    await expect(view(page)).toHaveCount(0, { timeout: 1500 });
  }
  // The tap went no further: nothing on the page behind it opened.
  await expect(field(page)).toHaveValue('');
  await expect(thumb(page, 1)).toBeFocused();
});

test('the keyboard: arrows, the buttons that only it shows, Escape; a wheel leaves the page alone', async ({
  page,
}) => {
  await photosOf(page, [TALL, WIDE, TALL]);
  await open(page);
  // Only now: Playwright scrolls to what it taps.
  const scrolled = await page.evaluate(() => window.scrollY);
  const x = view(page).getByRole('button', { name: 'Schließen' });
  await expect(x).toBeFocused();
  expect((await x.boundingBox())!.width).toBeLessThan(2);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(status(page)).toHaveText('3 von 3');
  await page.keyboard.press('ArrowLeft');
  await expect(status(page)).toHaveText('2 von 3');
  if (test.info().project.name.startsWith('chromium')) {
    await page.keyboard.press('Tab');
    const back = view(page).getByRole('button', { name: 'Vorheriges Foto' });
    await expect(back).toBeFocused();
    expect((await back.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await still(page);
    await shot(page, 'keyboard');
    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText('1 von 3');
    await page.mouse.move(195, 420);
    await page.mouse.wheel(0, 400);
  }
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await page.keyboard.press('Escape');
  await expect(view(page)).toHaveCount(0);
  await expect(thumb(page, 1)).toBeFocused();
});

test('one photo alone', async ({ page }) => {
  await photosOf(page, [TALL]);
  await open(page);
  await expect(status(page)).toHaveCount(0);
  await expect(view(page).getByRole('button')).toHaveCount(1);
  expect(await cards(page)).toHaveLength(1);
  await slide(page, [[250, 420]], [[100, 420]]);
  await still(page);
  await expect(view(page)).toBeVisible();
  await shot(page, 'alone');
});

test('very wide and very tall photos', async ({ page }) => {
  await photosOf(page, [
    [2400, 300],
    [300, 2400],
    [2400, 300],
    [200, 150],
  ]);
  const { width, height } = page.viewportSize()!;
  await open(page);
  for (const n of [1, 2, 3, 4]) {
    await expect(status(page)).toHaveText(`${n} von 4`);
    await still(page);
    await shot(page, `format-${n}`);
    const c = await frontCard(page);
    expect(c.x).toBeGreaterThan(30);
    expect(c.y).toBeGreaterThan(40);
    if (n === 1 || n === 2) {
      await tap(page, 2, [195, height / 2]);
      await still(page);
      await shot(page, `format-${n}-zoomed`);
      const near = await frontCard(page);
      expect(n === 1 ? near.h / height : near.w / width).toBeGreaterThan(0.5);
      await tap(page, 2, [195, height / 2]);
      await still(page);
    }
    if (n < 4) await slide(page, [[280, height / 2]], [[120, height / 2]]);
  }
  await page.setViewportSize({ width: height, height: width });
  await still(page);
  await shot(page, 'landscape');
});

test('reduced motion: the photos change without a way', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await photosOf(page, [TALL, WIDE]);
  await open(page);
  await page.keyboard.press('ArrowRight');
  await expect(status(page)).toHaveText('2 von 2');
  expect((await frontCard(page)).x + (await frontCard(page)).w / 2).toBeCloseTo(
    page.viewportSize()!.width / 2,
    0,
  );
});
