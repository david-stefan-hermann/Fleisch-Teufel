import { expect } from '@playwright/test';
import { pickFromHead } from './headMenu';
import { test } from './routeRun';

/** Own sports: changed in their list, deleted on their page, without a glimpse of "Sportart nicht gefunden". */
test('an own sport is renamed in the list, deleted on its page and brought back', async ({ account }) => {
  const { page, refs } = account;
  await page.goto('/custom-sports');
  await page.getByRole('button', { name: 'Stand-up-Paddling auf dem See' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Eigene Sportart' });
  await expect(dialog.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  await dialog.getByLabel('Name').fill('Paddeln');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('„Paddeln“ gespeichert')).toBeVisible();

  await page.goto(`/exercise?date=${refs.today}&tab=own`);
  await page.getByRole('link', { name: /Paddeln/ }).click();
  await expect(page).toHaveURL(/\/sport\//);
  await page.evaluate(() => {
    const w = window as unknown as { glimpsed: boolean };
    w.glimpsed = false;
    new MutationObserver(() => {
      if (document.body.innerText.includes('Sportart nicht gefunden')) w.glimpsed = true;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await pickFromHead(page, 'Aktionen für Paddeln', 'Sportart löschen');
  await expect(page).toHaveURL(/\/exercise\?/);
  await expect(page.getByRole('link', { name: /Paddeln/ })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { glimpsed: boolean }).glimpsed)).toBe(false);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByRole('link', { name: /Paddeln/ })).toBeVisible();
});
