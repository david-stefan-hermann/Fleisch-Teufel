import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Opens `path` after records were pushed to the server and waits until `seeded` shows them. The start of the
 * app pulls them, so the page is loaded once and waited for: a new load every few seconds threw the start (and
 * its pull) away and began again, so on a busy machine the records never came.
 */
export async function openSeeded(page: Page, path: string, seeded: Locator): Promise<void> {
  await page.goto(path);
  await expect(seeded).toBeVisible({ timeout: 30_000 });
}
