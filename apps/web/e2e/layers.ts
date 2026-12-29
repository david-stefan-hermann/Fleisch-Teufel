import { expect, type Page } from '@playwright/test';

/**
 * Waits until every closed dialog has faded out and left the page. Radix gives the page behind it back to screen
 * readers (and so to `getByRole`) as soon as the dialog begins to close; until it has gone its buttons are still
 * found, it lies over the page and takes the keys.
 */
export async function dialogsGone(page: Page) {
  await expect(page.locator('[role=dialog]')).toHaveCount(0);
}
