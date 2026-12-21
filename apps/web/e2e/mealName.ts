import { expect, type Locator, type Page } from '@playwright/test';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The head of a diary meal card: name, kcal and chevron as one link to the meal's page, named
 * „<Name>, <N> kcal“ (plan 2026-12-tagebuch-koepfe, point 5).
 */
export const mealHeadLink = (scope: Page | Locator, name: string) =>
  scope.getByRole('link', { name: new RegExp(`^${escape(name)}, [\\d.]+ kcal$`) });

/**
 * Opens the name picker of a meal card by a right click: the mouse's way to the long press (both call
 * `onHold` of `InlineTarget`). The touch hold itself has its own tests (`meal-name-hold.spec.ts`).
 */
export async function openMealNameMenu(page: Page, name: string, scope: Page | Locator = page) {
  await mealHeadLink(scope, name).click({ button: 'right' });
  await expect(page.getByRole('menu')).toBeVisible();
}
