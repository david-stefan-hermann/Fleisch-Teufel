import { expect, type Page } from '@playwright/test';

/**
 * A tap on the button of the page's footer after something was logged or saved. A toast that goes slides down over
 * the footer: a tap in that moment lands on the toast, so the last one has to be gone first.
 */
export async function tapFooter(page: Page, name: string) {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  await page.getByRole('button', { name, exact: true }).tap();
}
