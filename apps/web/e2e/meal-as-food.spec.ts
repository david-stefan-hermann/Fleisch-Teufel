import { expect, test, type Page } from '@playwright/test';
import { expectMealPage } from './mealName';
import { expectQuickEntrySaved } from './quickEntry';

/**
 * "Als Lebensmittel speichern" is an item of the meal editor's ⋯: by a finger and by a key the name dialog stays
 * open, and the focus goes back to the ⋯ afterwards (with the ring only after a key).
 */

async function savedMeal(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`food-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  // WebKit reports the commit of the onboarding route as a navigation, which would interrupt a `goto`.
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();

  await page.goto('/photo?form=1&meal=0');
  await page.getByLabel('Was hast du gegessen?').fill('Joghurt');
  await page.getByLabel('Kalorien').fill('150');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(page.getByText('Joghurt', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: /^Frühstück/ }).click();
  await expectMealPage(page);
  await page.getByRole('button', { name: 'Aktionen für Frühstück' }).tap();
  await page.getByRole('menuitem', { name: 'Als Meal speichern' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await dialog.getByLabel('Name').fill('Bowl');
  await dialog.getByRole('button', { name: 'Meal speichern' }).tap();
  await expect(page.getByText('„Bowl“ gespeichert')).toBeVisible();

  await page.goto('/meals');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await expect(page.getByRole('button', { name: 'Zutat hinzufügen' })).toBeVisible();
  // A quick entry has no weight: the item waits for one, here the weight after cooking.
  await page.getByLabel('Gewicht nach dem Kochen (optional)').fill('200');
  await page.getByLabel('Gewicht nach dem Kochen (optional)').blur();
}

test('the ⋯ of the meal editor saves the meal as a food, by finger and by key', async ({ page }) => {
  await savedMeal(page);
  const trigger = page.getByRole('banner').getByRole('button', { name: 'Aktionen für Bowl' });
  const item = page.getByRole('menuitem', { name: 'Als Lebensmittel speichern' });
  const dialog = page.getByRole('dialog', { name: 'Als Lebensmittel speichern' });
  const ring = () => trigger.evaluate((el) => el.matches(':focus-visible'));
  await expect(page.getByRole('button', { name: 'Als Lebensmittel speichern' })).toHaveCount(0);

  await trigger.tap();
  await item.tap();
  await expect(dialog).toBeVisible();
  // The closing menu must not take the dialog with it.
  await page.waitForTimeout(600);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Abbrechen' }).tap();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await ring()).toBe(false);

  await page.keyboard.press('Enter');
  await item.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await ring()).toBe(true);

  await trigger.tap();
  await item.tap();
  await dialog.getByRole('button', { name: 'Lebensmittel speichern' }).tap();
  await expect(page.getByText('„Bowl“ als Lebensmittel gespeichert')).toBeVisible();
  await expect(dialog).toHaveCount(0);
});
