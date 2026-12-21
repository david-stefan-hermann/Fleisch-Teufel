import { expect, type Locator, type Page } from '@playwright/test';

type How = 'click' | 'tap';

const press = (target: Locator, how: How) => (how === 'tap' ? target.tap() : target.click());

/**
 * Picks an item from the one ⋯ of a head (`HeadMenu`, plan 2026-12-koepfe-ein-menue, H1): opens the menu
 * named `menu` inside `scope` and presses the item `item`. `how` "tap" for a finger, "click" for the mouse.
 */
export async function pickFromHead(
  page: Page,
  menu: string | RegExp,
  item: string | RegExp,
  { scope = page, how = 'click' }: { scope?: Page | Locator; how?: How } = {},
) {
  await press(scope.getByRole('button', { name: menu, exact: typeof menu === 'string' }), how);
  const open = page.getByRole('menu');
  await expect(open).toBeVisible();
  await press(open.getByRole('menuitem', { name: item, exact: typeof item === 'string' }), how);
}

/** "Essen eintragen" of a diary meal's ⋯ (its card or its page): the camera page for that meal. */
export const addFoodTo = (page: Page, meal: string, options?: { scope?: Page | Locator; how?: How }) =>
  pickFromHead(page, `Aktionen für ${meal}`, 'Essen eintragen', options);

/** „„<Name>“ einfügen“ of a diary meal's ⋯: logs what was copied into that meal. */
export const pasteInto = (
  page: Page,
  meal: string,
  name: string,
  options?: { scope?: Page | Locator; how?: How },
) => pickFromHead(page, `Aktionen für ${meal}`, `„${name}“ einfügen`, options);

/** The items of an opened menu, in their order (separators left out). */
export const menuItems = async (page: Page) =>
  (await page.getByRole('menu').getByRole('menuitem').allTextContents()).map((t) => t.trim());

/** The ⋯ of the page head (`Page actions`), whatever thing it names. */
const PAGE_MENU = /^Aktionen für /;

/** Picks an item from the ⋯ of the page head (record pages, log views, editors, list pages). */
export const pickFromPage = (page: Page, item: string | RegExp, options?: { how?: How }) =>
  pickFromHead(page, PAGE_MENU, item, { scope: page.getByRole('banner'), ...options });

/** The items of the page head's ⋯ (opened, read, closed again with Escape); empty without a ⋯. */
export async function pageMenuItems(page: Page): Promise<string[]> {
  // A menu still closing hides the page from the accessibility tree: the head would read as empty.
  await expect(page.getByRole('menu')).toHaveCount(0);
  const trigger = page.getByRole('banner').getByRole('button', { name: PAGE_MENU });
  if ((await trigger.count()) === 0) return [];
  await trigger.click();
  await expect(page.getByRole('menu')).toBeVisible();
  const items = await menuItems(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  return items;
}
