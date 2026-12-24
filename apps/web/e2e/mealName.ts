import { expect, type Locator, type Page } from '@playwright/test';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The link of a diary meal card's head to the meal's page: kcal and chevron, its area the whole head row
 * except the name and the icons, named „<Name>, <N> kcal“.
 */
export const mealHeadLink = (scope: Page | Locator, name: string) =>
  scope.getByRole('link', { name: new RegExp(`^${escape(name)}, [\\d.]+ kcal$`) });

/** The name of a diary meal (card head or the meal's page title): the name picker's button. */
export const mealNameButton = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name: `${name}, Name ändern`, exact: true });

/** Opens the name picker of a meal card by a tap (touch) or a click on its name. */
export async function openMealNameMenu(page: Page, name: string, scope: Page | Locator = page) {
  const button = mealNameButton(scope, name).first();
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  await (touch ? button.tap() : button.click());
  await expect(page.getByRole('menu')).toBeVisible();
}

/**
 * Waits until the page of a diary meal is drawn. The address changes first: until the page has loaded, the diary
 * with rows and buttons of the same names still shows, and what is measured or tapped then is gone a moment later.
 */
export async function expectMealPage(page: Page) {
  await expect(page).toHaveURL(/\/diary-meal\?/);
  await expect(page.getByRole('heading', { level: 1, name: 'Mahlzeit', exact: true })).toBeVisible();
}
