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

test('"Ziele neu berechnen" opens a window with what is stored, and keeps what was typed at any width', async ({
  page,
}) => {
  await open(page);
  const again = goalsCard(page).getByRole('link', { name: 'Ziele neu berechnen' });
  const calculator = page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: 'Ziele einrichten' }),
  });
  await page.getByLabel('Größe').fill('190');
  await goalChoice(page, /Gewicht halten/).click();
  await expect(toast(page, /^Ziel geändert, ab heute/)).toBeVisible();

  // Unsaved goals are asked about first.
  await kcal(page).fill('1850');
  await again.click();
  await keepEditing(page, again);
  await expect(calculator).toHaveCount(0);
  await expect(kcal(page)).toHaveValue('1850');
  await again.click();
  await discard(page).getByRole('button', { name: 'Verwerfen' }).click();

  const height = calculator.getByLabel('Größe');
  await expect(height).toHaveValue('190');
  await height.fill('191');
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.locator('[data-frame]')).toHaveAttribute('data-frame', 'narrow');
  // Once the field is left, the page below becomes the phone's; the window stays.
  await calculator.getByRole('button', { name: 'Weiter' }).focus();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Ziele', exact: true, includeHidden: true }),
  ).toHaveCount(1);
  await expect(height).toHaveValue('191');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('[data-frame]')).toHaveAttribute('data-frame', 'desk');
  await expect(height).toHaveValue('191');
  for (let i = 0; i < 3; i++) await calculator.getByRole('button', { name: 'Weiter' }).click();
  await calculator.getByRole('button', { name: 'Ziele speichern' }).click();
  await expect(toast(page, 'Ziele geändert')).toBeVisible();
  await expect(calculator).toHaveCount(0);
  await expect(page).toHaveURL(/\/goals$/);
  await expect(page.getByLabel('Größe')).toHaveValue('191');
  await expect(goalChoice(page, /Gewicht halten/)).toBeChecked();
  await expect(save(page)).toBeDisabled();
});

test('unsaved goals in a narrow window: "Ziele neu berechnen" asks and leads to its page', async ({
  page,
}) => {
  await open(page);
  await kcal(page).fill('1850');
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.locator('[data-frame]')).toHaveAttribute('data-frame', 'narrow');
  await goalsCard(page).getByRole('link', { name: 'Ziele neu berechnen' }).click();
  await discard(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole('heading', { name: 'Ziele einrichten' })).toBeVisible();
});

test('a suggested target asks about unsaved goals and is not overwritten by them', async ({ page }) => {
  await open(page);
  await kcal(page).fill('1600');
  await save(page).click();
  await expect(toast(page, 'Ziele geändert, gelten ab heute')).toBeVisible();
  await kcal(page).fill('1650');
  const take = page.getByRole('button', { name: /^Ziel auf [\d.]+ kcal setzen$/ });
  const target = (await take.innerText()).match(/[\d.]+/)![0].replace('.', '');
  await take.click();
  await keepEditing(page, take);
  await expect(kcal(page)).toHaveValue('1650');
  await take.click();
  await discard(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(toast(page, /^Ziel ab heute von 1.600 auf/)).toBeVisible();
  await expect(kcal(page)).toHaveValue(target);
  await expect(save(page)).toBeDisabled();
});

test('a choice right after typing: both are saved', async ({ page }) => {
  await open(page);
  await page.getByLabel('Größe').fill('184');
  await goalChoice(page, /Gewicht halten/).click();
  await expect(toast(page, /^Ziel geändert, ab heute/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Größe')).toHaveValue('184');
  await expect(goalChoice(page, /Gewicht halten/)).toBeChecked();
});

test('a button in the card is as wide as its words', async ({ page }) => {
  await open(page);
  const button = goalsCard(page).getByRole('button', { name: 'Makros übernehmen' });
  expect((await button.boundingBox())!.width).toBeLessThan(220);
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
