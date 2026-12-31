import { expect, test, type Locator, type Page } from '@playwright/test';
import { deskAccount, navLink, periodButton, toast } from './deskAccount';
import { seedProfile } from './goalsSeed';

/** "Bedarf und Ziele" on a computer: what applies at once, the app's form in its card, nothing typed gets lost. */

const goalsCard = (page: Page) => page.getByRole('region', { name: 'Ziele setzen' });
const kcal = (page: Page) => goalsCard(page).getByLabel('Kalorien');
const save = (page: Page) => goalsCard(page).getByRole('button', { name: 'Speichern' });
const goalChoice = (page: Page, name: RegExp) =>
  page.getByRole('radiogroup', { name: 'Ziel', exact: true }).getByRole('radio', { name });
const effect = (page: Page) => page.getByRole('table', { name: 'Wirkung der Ziele' }).locator('tr[data-row]');
const discard = (page: Page) => page.getByRole('dialog', { name: 'Änderungen verwerfen?' });

/** The question is gone once the focus is back where it was. */
async function keepEditing(page: Page, focus: Locator) {
  await discard(page).getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(discard(page)).toHaveCount(0);
  await expect(focus).toBeFocused();
}

async function open(page: Page, days = 60) {
  await deskAccount(page, days);
  await seedProfile(page);
  await page.goto('/goals');
  await expect(kcal(page)).toHaveValue('2050', { timeout: 30_000 });
  await expect(page.getByText('aus Essen und Gewicht')).toBeVisible({ timeout: 30_000 });
}

test('another goal sets the calories from today on, one undo takes all back', async ({ page }) => {
  await open(page);
  await expect(effect(page)).toHaveCount(1);
  await goalChoice(page, /Unter 2 Jahre/).click();
  const said = toast(page, /^Ziel geändert, ab heute/);
  const set = (await said.innerText()).match(/ab heute ([\d.]+)/)![1]!;
  await expect(goalChoice(page, /Unter 2 Jahre/)).toBeChecked();
  await expect(kcal(page)).toHaveValue(set.replace('.', ''));
  await expect(save(page)).toBeDisabled();
  await expect(effect(page)).toHaveCount(2);
  await expect(page.getByLabel('Zunahme pro Woche')).toBeVisible();
  await said.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(kcal(page)).toHaveValue('2050');
  await expect(goalChoice(page, /Abnehmen/)).toBeChecked();
  await expect(effect(page)).toHaveCount(1);
});

test('the form is saved in its card and stays there', async ({ page }) => {
  await open(page);
  await expect(save(page)).toBeDisabled();
  await kcal(page).fill('2222');
  await expect(goalsCard(page).getByRole('status')).toHaveText('Nicht gespeichert');
  // Another period is no way out.
  await page.getByRole('radio', { name: '30 T' }).click();
  await expect(kcal(page)).toHaveValue('2222');
  await goalsCard(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(kcal(page)).toHaveValue('2050');
  await kcal(page).fill('2222');
  const before = (await goalsCard(page).boundingBox())!.height;
  await save(page).click();
  await expect(toast(page, 'Ziele geändert, gelten ab heute')).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await expect(kcal(page)).toHaveValue('2222');
  expect((await goalsCard(page).boundingBox())!.height).toBe(before);
  await expect(page).toHaveURL(/\/goals$/);
  // It asks the second time, too.
  await kcal(page).fill('1999');
  await navLink(page, 'Gewicht').click();
  await expect(discard(page)).toBeVisible();
});

test('unsaved goals are asked about: another page, the back button, another goal', async ({ page }) => {
  await open(page);
  await navLink(page, 'Gewicht').click();
  await expect(page).toHaveURL(/\/weight$/);
  await navLink(page, 'Bedarf und Ziele').click();
  await kcal(page).fill('1900');
  await page.goBack();
  await keepEditing(page, kcal(page));
  await expect(page).toHaveURL(/\/goals$/);
  await expect(kcal(page)).toHaveValue('1900');

  await goalChoice(page, /Gewicht halten/).click();
  await keepEditing(page, goalChoice(page, /Gewicht halten/));
  await expect(goalChoice(page, /Abnehmen/)).toBeChecked();
  await expect(kcal(page)).toHaveValue('1900');
  await goalChoice(page, /Gewicht halten/).click();
  await discard(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(toast(page, /^Ziel geändert, ab heute/)).toBeVisible();
  await expect(goalChoice(page, /Gewicht halten/)).toBeChecked();
  await expect(kcal(page)).not.toHaveValue('1900');
  await expect(save(page)).toBeDisabled();

  await kcal(page).fill('1800');
  await navLink(page, 'Gewicht').click();
  await discard(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/\/weight$/);
  await navLink(page, 'Bedarf und Ziele').click();
  await expect(kcal(page)).toHaveValue('1800');
});

test('what is typed outlives a narrow window', async ({ page }) => {
  await open(page);
  await kcal(page).fill('1850');
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.locator('[data-frame]')).toHaveAttribute('data-frame', 'narrow');
  await expect(kcal(page)).toHaveValue('1850');
  await goalsCard(page).getByRole('button', { name: 'Verwerfen' }).click();
  // The phone's page now, with its footer.
  await expect(page.getByRole('heading', { level: 1, name: 'Ziele' })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(goalsCard(page)).toBeVisible();
});

test('height, target weight and activity apply at once', async ({ page }) => {
  await open(page);
  const height = page.getByLabel('Größe');
  await height.fill('184');
  await height.press('Enter');
  await toast(page, 'Größe geändert').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(height).toHaveValue('182');
  // A number out of range is refused.
  await height.fill('18');
  await page.getByLabel('Zielgewicht').fill('79');
  await expect(page.getByText('Zwischen 50 und 272 cm')).toBeVisible();
  // Typed last and gone to another page: saved.
  await navLink(page, 'Gewicht').click();
  await expect(toast(page, 'Zielgewicht geändert')).toBeVisible();
  await navLink(page, 'Bedarf und Ziele').click();
  await expect(page.getByLabel('Zielgewicht')).toHaveValue('79');
  await expect(height).toHaveValue('182');
  await page.getByRole('radio', { name: /Sehr aktiv/ }).click();
  await expect(toast(page, 'Aktivität geändert')).toBeVisible();
});

test('the simulation saves nothing', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: '0,75 %' }).click();
  await expect(page.getByLabel('Abnahme pro Woche')).not.toHaveValue('0,45');
  await expect(kcal(page)).toHaveValue('2050');
  await expect(goalChoice(page, /Abnehmen/)).toBeChecked();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  const before = (await periodButton(page).getAttribute('aria-label')) ?? '';
  await periodButton(page).focus();
  await page.keyboard.press(',');
  await expect(periodButton(page)).not.toHaveAccessibleName(before);
});

test('"Ziele neu berechnen" opens in the card, back leads to the form', async ({ page }) => {
  await open(page);
  await goalsCard(page).getByRole('link', { name: 'Ziele neu berechnen' }).click();
  await expect(goalsCard(page).getByRole('heading', { name: 'Ziele einrichten' })).toBeVisible();
  await goalsCard(page).getByRole('button', { name: 'Zurück' }).click();
  await expect(kcal(page)).toHaveValue('2050');
});

test('a new account: no goals, no weight, no need', async ({ page }) => {
  await deskAccount(page, null);
  await page.goto('/goals');
  await expect(page.getByText('Noch kein Gewicht eingetragen')).toBeVisible();
  await expect(goalChoice(page, /Abnehmen/)).not.toBeChecked();
  await goalChoice(page, /Gewicht halten/).click();
  await expect(goalChoice(page, /Gewicht halten/)).toBeChecked();
  await expect(effect(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Ziele einrichten' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Ziele einrichten' })).toBeVisible();
});
