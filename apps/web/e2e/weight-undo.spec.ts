import { expect, test, type Page } from '@playwright/test';

/** A changed weight comes back through "Rückgängig", by a finger, and survives a reload. */

async function register(page: Page): Promise<string> {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).tap();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).tap();
  await expect(page).toHaveURL(/\/onboarding$/);
  return email;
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

test('an earlier value is put back later, on another device', async ({ page, browser }, info) => {
  const email = await register(page);
  await page.goto('/progress');
  await log(page, '82,5');
  await row(page, '82,5').tap();
  const dialog = page.getByRole('dialog', { name: 'Gewicht ändern' });
  await expect(dialog.getByRole('button', { name: 'Änderungen übernehmen' })).toBeVisible();
  await expect(dialog.getByText('Frühere Werte')).toHaveCount(0);
  await dialog.getByLabel('Genauer Wert').fill('81,25');
  const pushed = page.waitForResponse(
    (r) => r.url().endsWith('/api/sync/push') && r.request().postData()!.includes('81.25'),
  );
  await dialog.getByRole('button', { name: 'Änderungen übernehmen' }).tap();
  await expect(row(page, '81,25')).toBeVisible();
  expect((await pushed).ok()).toBe(true);

  const context = await browser.newContext(info.project.use);
  const other = await context.newPage();
  await other.addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await other.goto('/login');
  await other.getByLabel('E-Mail').fill(email);
  await other.getByLabel('Passwort').fill('e2e-password-123');
  await other.getByRole('button', { name: 'Anmelden' }).tap();
  await expect(other).not.toHaveURL(/\/login/);
  await other.goto('/progress');
  await row(other, '81,25').tap();
  const list = other.getByRole('list', { name: 'Frühere Werte' });
  await expect(list).toContainText(/82,5\s?kg\s*ersetzt am/);
  await list.scrollIntoViewIfNeeded();
  if (process.env.SHOT_DIR)
    await other.screenshot({ path: `${process.env.SHOT_DIR}/weight-history-${info.project.name}.png` });
  await list.getByRole('button', { name: '82,5 kg wiederherstellen' }).tap();
  await expect(other.getByRole('dialog')).toHaveCount(0);
  await expect(row(other, '82,5')).toBeVisible();
  await toast(other, 'Gewicht von 81,25 auf 82,5 kg geändert')
    .getByRole('button', { name: 'Rückgängig' })
    .tap();
  await expect(row(other, '81,25')).toBeVisible();
  await row(other, '81,25').tap();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await context.close();
});
