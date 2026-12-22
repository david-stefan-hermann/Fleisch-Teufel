import { expect, type Page } from '@playwright/test';

/**
 * Waits until the quick entry of the food page ("Eingeben", then "Eintragen") is stored: its toast comes after
 * the write. The entry's name is no sign for that (the text field still shows it), and a full page load before
 * the write is done drops the entry.
 */
export async function expectQuickEntrySaved(page: Page) {
  await expect(page.getByText(/ kcal eingetragen$/).first()).toBeVisible();
}
