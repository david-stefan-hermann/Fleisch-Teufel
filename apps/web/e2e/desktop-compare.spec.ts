import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { seedHistory, type SeedPhoto } from './historySeed';

const IMAGE = resolve(import.meta.dirname, '../test/fixtures/exif/jpeg-exif-be.jpg');
const PHONE = { width: 390, height: 844 };
const PHOTOS: SeedPhoto[] = Array.from({ length: 9 }, (_, k) => ({
  ago: 321 - k * 40,
  pose: 'Vorne',
}));

async function open(page: Page, query: string) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`compare-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await seedHistory(page, { days: 330, photos: PHOTOS, images: [IMAGE] });
  await page.goto(`/progress/verlauf?${query}`);
}

test('the words of the comparison switch stay inside their segments', async ({ page }) => {
  await open(page, 'view=vergleich');
  const group = page.getByRole('radiogroup', { name: 'Darstellung' });
  for (const size of [PHONE, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    await expect(group).toBeVisible({ timeout: 15_000 });
    const over = await group
      .getByRole('radio')
      .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
    expect(over, `${size.width} px`).toEqual([]);
  }
});
