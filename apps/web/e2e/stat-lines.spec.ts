import { expect, test, type Page } from '@playwright/test';
import { seedHistory } from './historySeed';

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`stats-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

/** Labels, figures and grey lines of every `Stat` that are wider than their column. */
const tooWide = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('dl > div > dt, dl > div > dd')]
      .filter((e) => e.scrollWidth > e.clientWidth)
      .map((e) => e.textContent),
  );

test('rows of figures on a phone: nothing is cut off', async ({ page }) => {
  await register(page);
  // Long enough for a start date in the period, heavy enough for long figures.
  await seedHistory(page, { days: 200, photos: [], images: [] });

  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [url, text] of [
      ['/progress', 'Trend / Woche'],
      ['/progress/verlauf?range=6m', 'Veränderung'],
    ] as const) {
      await page.goto(url);
      await expect(page.locator('dt', { hasText: text }).first()).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('[data-slot=stat-sub]', { hasText: / am \d/ })).toBeVisible();
      expect(await tooWide(page), `${url} at ${width}`).toEqual([]);
    }
  }
});
