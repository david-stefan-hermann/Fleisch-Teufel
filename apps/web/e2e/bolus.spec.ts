import { currentBolusRules, today } from '@ft/shared';
import { expect, test, type Locator, type Page } from '@playwright/test';

const PASSWORD = 'e2e-password-123';

/** Registers (or, on a retry, signs in) the account BOLUS_ACCOUNTS names in playwright.config.ts. */
async function signIn(page: Page, email: string) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill(PASSWORD);
  const registered = page.waitForResponse((r) => r.url().endsWith('/api/auth/register'));
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  if ((await registered).status() === 409) {
    await page.goto('/login');
    await page.getByLabel('E-Mail').fill(email);
    await page.getByLabel('Passwort').fill(PASSWORD);
    await page.getByRole('button', { name: 'Anmelden' }).click();
  }
  await expect(page).toHaveURL(/\/(onboarding)?(\?.*)?$/);
}

/** A quick entry with macros into a meal of today ("Eingeben" on the food page). */
async function logQuick(
  page: Page,
  text: string,
  v: { kcal: number; protein: number; carbs: number; fat: number },
) {
  await expect(async () => {
    await page.goto('/photo?form=1&meal=1');
    await expect(page.getByLabel('Was hast du gegessen?')).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await page.getByLabel('Was hast du gegessen?').fill(text);
  await page.getByLabel('Kalorien').fill(String(v.kcal));
  await page.getByLabel('Protein').fill(String(v.protein));
  await page.getByLabel('Kohlenh.').fill(String(v.carbs));
  await page.getByLabel('Fett').fill(String(v.fat));
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page.getByText(`${v.kcal} kcal eingetragen`)).toBeVisible();
}

const mealCard = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });

async function swipeLeft(page: Page, row: Locator) {
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = Math.min(box.x + 200, page.viewportSize()!.width - 30);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const dx of [10, 40, 80, 120, 160]) await page.mouse.move(x - dx, y);
  await page.mouse.up();
}

test('bolus advice: syringe, panel, a glucose row sets the time, "geändert", swipe deletes and undo', async ({
  page,
}) => {
  await signIn(page, 'bolus-e2e@example.com');
  await logQuick(page, 'Pizza Salami', { kcal: 917, protein: 39, carbs: 95, fat: 42 });
  await page.goto('/');
  const card = mealCard(page, 'Mittagessen');
  const syringe = card.getByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' });
  await syringe.click();
  await expect(syringe).toHaveAttribute('aria-expanded', 'true');
  await expect(card.getByText('Pizza-Typ')).toBeVisible();
  await expect(card.getByText('70 / 30')).toBeVisible();
  await expect(card.getByText('30 % über 3 Std.')).toBeVisible();
  await expect(card.getByText('direkt', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('bolus-panel.png') });

  // The rows of the rules that apply on the browser's app day (from version 6 a fourth one for a high start).
  const now = await page.evaluate(() => {
    const d = new Date();
    return [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()] as const;
  });
  const high = currentBolusRules(today(new Date(...now))).glucose.highFromMmol !== undefined;
  const marks = card.getByRole('button', { name: /^Essbeginn bei / });
  await expect(marks).toHaveCount(high ? 4 : 3);
  await card
    .getByRole('button', { name: high ? /^Essbeginn bei 5,6 bis 8,0/ : /^Essbeginn bei über 5,6/ })
    .click();
  const toast = page.getByText(/^Bolus eingetragen, \d\d:\d\d$/);
  await expect(toast).toBeVisible();
  const time = (await toast.textContent())!.slice(-5);
  await expect(
    page.getByLabel(new RegExp(`^Mittagessen um ${time}(, Nacht auf [^,]+)?, Uhrzeit ändern$`)),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: 'Essenszeit' })).toBeVisible();
  const row = card.getByRole('button', { name: /^Bolus\s*95 g KH · direkt vorher · 70\/30 über 3 Std\.$/ });
  await expect(row).toBeVisible();
  await expect(syringe).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('bolus-row.png') });

  // Another entry in the meal: the row says "geändert", its panel offers the new advice.
  await logQuick(page, 'Apfelschorle', { kcal: 72, protein: 0, carbs: 16, fat: 0 });
  await page.goto('/');
  await expect(card.getByText('geändert')).toBeVisible();
  await card
    .getByRole('button', { name: /^Bolus/ })
    .first()
    .click();
  await expect(card.getByText('Gespeichert: 95 g KH · direkt vorher · 70/30 über 3 Std.')).toBeVisible();
  await expect(card.getByText('111 g')).toBeVisible();
  await expect(marks).toHaveCount(high ? 4 : 3);
  await card
    .getByRole('button', { name: /^Bolus/ })
    .first()
    .click();

  // Swipe deletes the bolus (the time stays), undo brings it back.
  await swipeLeft(page, card.getByText('Bolus', { exact: true }));
  await page.getByRole('button', { name: 'Bolus löschen' }).click();
  await expect(page.getByText('Bolus gelöscht')).toBeVisible();
  await expect(card.getByText('Bolus', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Essenszeit' })).toHaveCount(0);
  await expect(
    page.getByLabel(new RegExp(`^Mittagessen um ${time}(, Nacht auf [^,]+)?, Uhrzeit ändern$`)),
  ).toBeVisible();
  await expect(card.getByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' })).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(card.getByText('Bolus', { exact: true })).toBeVisible();
  await expect(card.getByText('geändert')).toBeVisible();
});

test('an account without BOLUS_ACCOUNTS sees no syringe', async ({ page }) => {
  await signIn(page, `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await logQuick(page, 'Pizza Salami', { kcal: 917, protein: 39, carbs: 95, fat: 42 });
  await page.goto('/');
  await expect(page.getByText('Pizza Salami')).toBeVisible();
  await expect(page.getByRole('button', { name: /Bolus-Empfehlung/ })).toHaveCount(0);
});
