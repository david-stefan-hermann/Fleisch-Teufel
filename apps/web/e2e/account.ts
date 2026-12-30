import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'e2e-password-123';

/**
 * A new account through the login page; ends on the onboarding page once it is drawn, not once its address
 * shows: the page comes as a file of its own, and a `goto` that cuts its loading off makes the router load the whole
 * page again, over that `goto` (WebKit: "Frame load interrupted"). Returns the email.
 */
export async function createAccount(page: Page, prefix = 'e2e'): Promise<string> {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
  return email;
}
