import { expect, test, type Page } from '@playwright/test';

/**
 * The page never rubber-bands and a dialog never jumps (both engines, iPhone size): `html` carries
 * `overscroll-behavior: none` (the viewport reads it from the root only), a short page has nothing to
 * scroll even with the iPhone's safe areas, and an open dialog has no transition, so a change of the
 * visual viewport (`--vvh`, `--vvt`) moves it at once instead of sliding.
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
