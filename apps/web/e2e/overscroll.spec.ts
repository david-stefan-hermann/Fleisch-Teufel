import { expect, test, type Page } from '@playwright/test';
import { finger } from './finger';
import { newList } from './shoppingPage';

/**
 * The page never rubber-bands and a dialog never jumps (both engines, iPhone size): `html` carries
 * `overscroll-behavior: none` (the viewport reads it from the root only), a short page has nothing to
 * scroll even with the iPhone's safe areas, and an open dialog has no transition, so a change of the
 * visual viewport (`--vvh`, `--vvt`) moves it at once instead of sliding. The one exception is the page of a shopping
 * list: there iOS lets the list give way beyond its ends. The engines here do not draw that; what makes it possible is
 * checked, and that nothing else could move along.
 */

/** Pages of a fresh account whose content fits one iPhone screen. */
const SHORT_ROUTES = ['/settings/meals', '/settings/poses', '/settings/day-start'];

async function register(page: Page) {
  await page.context().addInitScript(() => {
    localStorage.setItem('ft.installHintDismissed', '1');
    // The safe areas of an iPhone with a notch (the env() values are 0 in the test browsers).
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.setProperty('--safe-top', '47px');
      document.documentElement.style.setProperty('--safe-bottom', '34px');
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  // WebKit reports the commit of the onboarding route as a navigation, which would interrupt a `goto`.
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
}

test('short pages do not scroll, the root never rubber-bands, dialogs have no transition', async ({
  page,
}) => {
  await register(page);

  for (const url of SHORT_ROUTES) {
    await page.goto(url);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const sizes = await page.evaluate(() => {
      const root = document.scrollingElement!;
      return {
        scroll: root.scrollHeight,
        client: root.clientHeight,
        safeTop: getComputedStyle(document.documentElement).getPropertyValue('--safe-top').trim(),
        overscroll: getComputedStyle(document.documentElement).overscrollBehaviorY,
      };
    });
    expect(sizes.safeTop, url).toBe('47px');
    expect(sizes.scroll, `${url} scrolls by ${sizes.scroll - sizes.client} px`).toBeLessThanOrEqual(
      sizes.client,
    );
    expect(sizes.overscroll, url).toBe('none');
  }

  await page.goto('/progress');
  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none');
  expect(
    await dialog
      .locator('[data-slot=dialog-body]')
      .first()
      .evaluate((el) => getComputedStyle(el).overscrollBehaviorY),
  ).toBe('contain');
});

test('the page pattern stands still: it covers the viewport after scrolling, on a diary and a list page', async ({
  page,
}) => {
  await register(page);
  const viewport = page.viewportSize()!;
  for (const url of ['/', '/custom-foods']) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const layer = page.locator('.page-pattern');
    await expect(layer).toHaveCount(1);
    // A page of a fresh account is short: stretch it so that it scrolls by more than the layer's tile.
    await page.evaluate(() => {
      const spacer = document.createElement('div');
      spacer.style.height = '3000px';
      document.querySelector('main')!.append(spacer);
    });
    for (const y of [0, 650, 1500]) {
      await page.evaluate((to) => window.scrollTo(0, to), y);
      await expect.poll(() => page.evaluate(() => window.scrollY), { message: `${url} scrolls` }).toBe(y);
      const box = await layer.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return {
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
          position: getComputedStyle(el).position,
        };
      });
      expect(box.position, url).toBe('fixed');
      expect(box.top, `${url} at ${y}`).toBe(0);
      expect(box.left, `${url} at ${y}`).toBe(0);
      expect(box.width, `${url} at ${y}`).toBeGreaterThanOrEqual(viewport.width);
      expect(box.height, `${url} at ${y}`).toBeGreaterThanOrEqual(viewport.height);
    }
  }
});

for (const count of [2, 24])
  test(`only the list of a shopping list gives way beyond its ends (${count} entries)`, async ({ page }) => {
    await register(page);
    await newList(
      page,
      Array.from({ length: count }, (_, i) => `Eintrag ${i + 1}`),
    );
    await page.evaluate(() => {
      (document.activeElement as HTMLElement).blur();
      document.querySelector('[data-page-shell]')!.scrollTo(0, 0);
    });
    const parts = () =>
      page.evaluate(() => {
        const box = document.querySelector('[data-page-shell]')!;
        const rect = (q: string) => document.querySelector(q)!.getBoundingClientRect();
        const rows = [...box.querySelectorAll('[data-entry]')].map((e) => e.getBoundingClientRect());
        return {
          // `none` would switch the give of iOS off, `auto` hand the pull on to the page.
          list: getComputedStyle(box).overscrollBehaviorY,
          page: getComputedStyle(document.documentElement).overscrollBehaviorY,
          // iOS gives way only where there is something to scroll.
          room: box.scrollHeight > box.clientHeight,
          fits: box.scrollHeight <= box.clientHeight + 1,
          // What stands in the box would swing along.
          inside: box.querySelectorAll('[data-page-head], [data-page-footer], .page-pattern, .ai-btn').length,
          first: rows[0]!.top - rect('[data-page-head]').bottom,
          last: rect('[data-page-footer]').top - rows.at(-1)!.bottom,
          still: [rect('[data-page-head]').top, rect('[data-page-footer]').bottom, scrollY],
        };
      });
    const before = await parts();
    expect(before).toMatchObject({ list: 'contain', page: 'none', room: true, inside: 0 });
    expect(before.fits).toBe(count === 2);
    expect(Math.abs(before.first)).toBeLessThanOrEqual(1);
    await page.evaluate(() => document.querySelector('[data-page-shell]')!.scrollTo(0, 1e6));
    const end = await parts();
    // The whole list comes out from behind the footer.
    if (count === 24) expect(Math.abs(end.last)).toBeLessThanOrEqual(1.5);
    if (test.info().project.name.startsWith('chromium')) {
      const f = await finger(page);
      for (const [y, dy] of [
        [600, -300],
        [300, 300],
        // Pulls on the head and on the footer move nothing either.
        [70, 200],
        [820, -200],
      ] as const) {
        await f.down(150, y);
        for (let i = 1; i <= 8; i++) {
          await f.move(150, y + (dy * i) / 8);
          expect((await parts()).still).toEqual(before.still);
        }
        await f.up(150, y + dy);
        await page.waitForTimeout(200);
      }
      expect((await parts()).still).toEqual(before.still);
    }
    // The room of head and footer settles in one go: a loop of observers would land in the error log of the device.
    const box = page.getByRole('textbox');
    for (const text of ['a\nb\nc\nd', 'a', '']) {
      await box.fill(text);
      await page.waitForTimeout(100);
    }
    expect(await page.evaluate(() => localStorage.getItem('ft.errorLog') ?? '')).not.toContain(
      'ResizeObserver',
    );
    // The overview and the rest of the app stay as they are.
    await page.goto('/shopping');
    await expect(page.getByRole('link', { name: /offen/ })).toBeVisible();
    expect(
      await page.evaluate(
        () => getComputedStyle(document.querySelector('[data-page-shell]')!).overscrollBehaviorY,
      ),
    ).toBe('none');
  });
