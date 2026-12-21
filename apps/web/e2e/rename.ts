import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The one way the specs rename the thing of a page (plan 2026-12-koepfe-ein-menue, H4): the page's title
 * in the content is a target (`NameTitle`, „<Name>, Name ändern“; the head names only the kind of page); a tap opens "Umbenennen", the name is typed
 * and "Übernehmen" confirms. With touch on a phone project (a finger, as the owner uses it), the mouse on
 * the desktop project. The twin of the vitest helper `test/rename.ts`.
 */

/** The title target of the page, in the content (`RecordTitle`). */
export const nameTitle = (page: Page): Locator =>
  page.locator('main [data-record-title]').getByRole('button', { name: /, Name ändern$/ });

/**
 * The page's title in the content (`RecordTitle`, a renaming `NameTitle` or the name menu of a diary meal)
 * showing `name`: the head of a record page names only its kind.
 */
export function pageTitle(page: Page, name: string): Locator {
  const escaped = name.replace(/[.*+?^$()|[\]\\/{}]/g, '\\$&');
  return page
    .locator('main [data-record-title]')
    .getByRole('heading', { level: 2, name: new RegExp(`^${escaped}(, Name ändern)?$`) });
}

/** The name the page's title shows. */
export async function shownName(page: Page): Promise<string> {
  const label = await nameTitle(page).getAttribute('aria-label');
  return (label ?? '').replace(/, Name ändern$/, '');
}

/** A tap where the page has touch, else a click. */
export async function press(page: Page, target: Locator): Promise<void> {
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  await (touch ? target.tap() : target.click());
}

/** Types `name` into the open name dialog (`title` "Umbenennen" or the save words) and confirms it. */
export async function confirmName(
  page: Page,
  name: string,
  { title = 'Umbenennen', confirm = 'Übernehmen' }: { title?: string; confirm?: string } = {},
): Promise<void> {
  const dialog = page.getByRole('dialog', { name: title });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Name', { exact: true }).fill(name);
  await press(page, dialog.getByRole('button', { name: confirm, exact: true }));
  await expect(dialog).toHaveCount(0);
}

/** Renames the page's thing by a tap on its title. */
export async function rename(page: Page, name: string): Promise<void> {
  await press(page, nameTitle(page));
  await confirmName(page, name);
}

/**
 * "Speichern" of a new record without a name: the same dialog asks for it, worded "<Ding> speichern"
 * ("Meal speichern", "Training speichern", "Lebensmittel speichern"), and saves on its confirm.
 */
export async function saveNamed(page: Page, name: string, words: string, save = 'Speichern'): Promise<void> {
  await press(page, page.getByRole('button', { name: save, exact: true }));
  await confirmName(page, name, { title: words, confirm: words });
}
