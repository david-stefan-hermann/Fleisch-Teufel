import { expect, test, type Locator, type Page } from '@playwright/test';
import { appDay } from './days';

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`creatine-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

/** "5. Dez." of the app's day `offset` days from today, as the app writes it. */
async function dayMonth(page: Page, offset: number): Promise<string> {
  const iso = await appDay(page, offset);
  return page.evaluate(
    (d) =>
      new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00`)),
    iso,
  );
}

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

test('Mehr → Kreatin: a loading phase is logged, edited, given own water, deleted and restored', async ({
  page,
}) => {
  await register(page);
  await page.goto('/more');
  await page.getByRole('link', { name: /^Kreatin/ }).click();
  await expect(page).toHaveURL(/\/settings\/creatine$/);
  await expect(page.getByText('Noch keine Phasen')).toBeVisible();

  await page.getByRole('button', { name: 'Neue Phase' }).click();
  const dialog = page.getByRole('dialog', { name: 'Kreatin-Phase' });
  await dialog.getByLabel('Beginn').fill(await appDay(page, -2));
  await expect(dialog.getByText(`bis ${await dayMonth(page, 4)}`)).toBeVisible();
  await expect(dialog.getByText(`bis ${await dayMonth(page, 7)}`)).toBeVisible();
  await expect(dialog.getByText(`wird ab ${await dayMonth(page, 15)} berechnet`)).toBeVisible();
  await dialog.getByRole('button', { name: 'Eintragen' }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole('button', { name: /^Ladephase/ });
  await expect(row).toContainText('Tag 3 von 7');

  // Editing changes the duration.
  await row.click();
  await dialog.getByLabel('Dauer').fill('5');
  await expect(dialog.getByText(`bis ${await dayMonth(page, 2)}`)).toBeVisible();
  await dialog.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(row).toContainText('Tag 3 von 5');

  // Own water: marked, the link takes the computed one again; out of range locks the main button.
  await row.click();
  await dialog.getByLabel('Wasser').fill('1,5');
  await expect(dialog.getByRole('button', { name: 'Berechneten Wert verwenden' })).toBeVisible();
  await dialog.getByLabel('Wasser').fill('6');
  await expect(dialog.getByText('0 bis 5 kg.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Änderungen übernehmen' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Berechneten Wert verwenden' }).click();
  await expect(dialog.getByText('0 bis 5 kg.')).toBeHidden();
  await dialog.getByLabel('Wasser').fill('1,5');
  await dialog.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(row).toContainText('geändert');

  // Swipe and the red button delete, undo brings it back.
  await swipeLeft(page, row);
  await page.getByRole('button', { name: /^Ladephase vom .* löschen$/ }).click();
  await expect(page.getByText('Ladephase gelöscht')).toBeVisible();
  await expect(page.getByText('Noch keine Phasen')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(row).toContainText('Tag 3 von 5');
  await expect(row).toContainText('geändert');

  // Mehr names the running phase.
  await page.goto('/more');
  await expect(page.getByRole('link', { name: /^Kreatin/ })).toContainText(
    `Ladephase bis ${await dayMonth(page, 2)}`,
  );
});
