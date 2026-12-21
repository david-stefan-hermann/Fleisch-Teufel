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
