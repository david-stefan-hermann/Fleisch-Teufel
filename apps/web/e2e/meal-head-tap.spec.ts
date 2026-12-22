import { expect, test, type Locator, type Page } from '@playwright/test';
import { mealHeadLink, mealNameButton } from './mealName';
import { expectQuickEntrySaved } from './quickEntry';

/**
 * The meal card's head: a tap on the name opens the name picker, a tap on the rest of the head row (the
 * room beside the name, kcal and chevron) opens the meal's page, a tap on the head's icons does neither
 * (its own menu opens). Only the head row is the link: a tap on a row below opens that row's page. Real
 * touch (`touchscreen.tap`) in both iPhone engines. On the meal's page a tap on the name in the content
 * opens the same picker.
 */

async function registerWithMeals(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`head-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  for (const [meal, name] of [
    [0, 'Haferbrei'],
    [1, 'Suppe'],
  ] as const) {
    await expect(async () => {
      await page.goto(`/photo?form=1&meal=${meal}`);
      await expect(page.getByLabel('Was hast du gegessen?')).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await page.getByLabel('Was hast du gegessen?').fill(name);
    await page.getByLabel('Kalorien').fill('300');
    await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
    await expectQuickEntrySaved(page);
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }
  await page.goto('/');
  await expect(mealHeadLink(page, 'Mittagessen')).toBeVisible();
}

/** The card of a diary meal. */
const card = (page: Page, name: string) =>
  page.locator('[data-meal] section').filter({ has: mealNameButton(page, name) });

/** A finger at a point of an element's box (fractions of its width and height), scrolled to the middle. */
async function tapAt(page: Page, el: Locator, fx = 0.5, fy = 0.5, dx = 0) {
  await el.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  const box = (await el.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width * fx + dx, box.y + box.height * fy);
}

const onDiary = (page: Page) => expect.poll(() => new URL(page.url()).pathname).toBe('/');

test('tap on the name opens the picker, beside it the page, the icons neither', async ({ page }) => {
  await registerWithMeals(page);
  const meal = card(page, 'Mittagessen');
  const name = mealNameButton(meal, 'Mittagessen');
  const head = meal.locator('[data-section-head]');

  // The name: the picker, the page stays.
  await tapAt(page, name);
  await expect(page.getByRole('menuitemcheckbox', { name: 'Mittagessen' })).toBeChecked();
  await page.waitForTimeout(300);
  await onDiary(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  // The ⋯ of the head: its own menu (no name picker), the page stays.
  await tapAt(page, meal.getByRole('button', { name: 'Aktionen für Mittagessen' }));
  await expect(page.getByRole('menuitem', { name: 'Essen eintragen' })).toBeVisible();
  await expect(page.getByRole('menuitemcheckbox')).toHaveCount(0);
  await page.waitForTimeout(300);
  await onDiary(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  // A row below the head opens its own page, not the meal's.
  await tapAt(page, meal.getByRole('link', { name: /^Suppe/ }));
  await expect(page).toHaveURL(/\/quick-add\?|\/entry\//);
  await page.goBack();
  await expect(mealHeadLink(page, 'Mittagessen')).toBeVisible();

  // The empty room of the head row between the chevron and the ⋯: the meal's page.
  await head.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  const linkBox = (await mealHeadLink(meal, 'Mittagessen').boundingBox())!;
  const actionBox = (await meal.locator('[data-section-action]').boundingBox())!;
  const headBox = (await head.boundingBox())!;
  expect(actionBox.x - (linkBox.x + linkBox.width)).toBeGreaterThan(20);
  await page.touchscreen.tap((linkBox.x + linkBox.width + actionBox.x) / 2, headBox.y + headBox.height / 2);
  await expect(page).toHaveURL(/\/diary-meal\?/);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.goBack();
  await expect(mealHeadLink(page, 'Mittagessen')).toBeVisible();

  // On the kcal: the page as well.
  await tapAt(page, mealHeadLink(meal, 'Mittagessen'));
  await expect(page).toHaveURL(/\/diary-meal\?/);

  // On the meal's page the name stands in the content; a tap opens the same picker and renames.
  const title = page.locator('main [data-record-title]');
  await tapAt(page, mealNameButton(title, 'Mittagessen'));
  await page.getByRole('menuitemcheckbox', { name: 'Abendessen' }).tap();
  await expect(mealNameButton(title, 'Abendessen')).toBeVisible();
});

test('the name has no long press: a tap picks another name for the meal', async ({ page }) => {
  await registerWithMeals(page);
  const name = mealNameButton(card(page, 'Frühstück'), 'Frühstück');
  expect(await name.getAttribute('data-hold')).toBeNull();
  await name.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  await name.tap();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Frühstück' })).toBeChecked();
  await page.getByRole('menuitemcheckbox', { name: 'Snacks' }).tap();
  await expect(mealNameButton(page, 'Snacks')).toBeVisible();
  await expect(mealHeadLink(page, 'Snacks')).toBeVisible();
});
