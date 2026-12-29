import { expect, test, type Page } from '@playwright/test';

/** A changed weight comes back through "Rückgängig", by a finger, and survives a reload. */

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).tap();
  await page
    .getByLabel('E-Mail')
    .fill(`e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).tap();
  await expect(page).toHaveURL(/\/onboarding$/);
}

const row = (page: Page, kg: string) =>
  page.getByRole('button', { name: new RegExp(`^\\d+\\.\\d+\\.\\d{4} ${kg} kg$`) });
const toast = (page: Page, text: string) => page.locator('[data-sonner-toast]').filter({ hasText: text });

async function log(page: Page, kg: string) {
  await page.getByRole('button', { name: 'Gewicht eintragen' }).first().tap();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  await dialog.getByLabel('Genauer Wert').fill(kg);
  await dialog.getByRole('button', { name: 'Eintragen' }).tap();
  await expect(dialog).toHaveCount(0);
}

test('a changed weight and one logged over it come back', async ({ page }) => {
  await register(page);
  await page.goto('/progress');
  await log(page, '82,5');
  await expect(toast(page, '82,5 kg eingetragen')).toBeVisible();

  // Changing the entry.
  await row(page, '82,5').tap();
  const dialog = page.getByRole('dialog', { name: 'Gewicht ändern' });
  await dialog.getByLabel('Genauer Wert').fill('81,25');
  await dialog.getByRole('button', { name: 'Änderungen übernehmen' }).tap();
  await expect(row(page, '81,25')).toBeVisible();
  const changed = toast(page, 'Gewicht von 82,5 auf 81,25 kg geändert');
  await expect(changed).toBeVisible();
  if (process.env.SHOT) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: process.env.SHOT });
  }
  await changed.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(row(page, '82,5')).toBeVisible();
  await expect(changed).toHaveCount(0);

  // A new entry on the same day replaces it, too.
  await log(page, '80');
  await expect(row(page, '80')).toBeVisible();
  await toast(page, 'Gewicht von 82,5 auf 80 kg geändert').getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(row(page, '82,5')).toBeVisible();
  await page.reload();
  await expect(row(page, '82,5')).toBeVisible();
});
