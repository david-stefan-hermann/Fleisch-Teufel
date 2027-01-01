import { expect, test, type Page } from '@playwright/test';
import { deskAccount, openDeskPage, toast } from './deskAccount';

/** The weigh-ins of the desktop page "Gewicht": change, delete several, undo. */

const table = (page: Page) => page.getByRole('table', { name: 'Messungen' });
const rows = (page: Page) => table(page).locator('tr[data-row]');

async function open(page: Page) {
  await deskAccount(page, 5);
  await openDeskPage(page, '/weight');
  await expect(rows(page)).toHaveCount(6);
}

test('two chosen weigh-ins are deleted and come back', async ({ page }) => {
  await open(page);
  const before = await rows(page).allInnerTexts();
  await rows(page)
    .nth(1)
    .click({ modifiers: ['Control'] });
  await rows(page)
    .nth(3)
    .click({ modifiers: ['Control'] });
  await expect(page.getByText('2 ausgewählt')).toBeVisible();
  await page.getByRole('button', { name: 'Aktionen für die Auswahl' }).click();
  await page.getByRole('menuitem', { name: 'Ausgewählte löschen' }).click();
  await expect(rows(page)).toHaveCount(4);
  const gone = toast(page, '2 Messungen gelöscht');
  await gone.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rows(page)).toHaveCount(6);
  await expect(rows(page)).toHaveText(
    before.map((t) => t.replace(/\s+/g, ' ').trim()),
    {
      useInnerText: true,
    },
  );
});

test('a changed weigh-in comes back', async ({ page }) => {
  await open(page);
  const first = rows(page).first();
  const before = await first.innerText();
  await first.click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht ändern' });
  await dialog.getByLabel('Genauer Wert').fill('85,25');
  await dialog.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(first).toContainText('85,25');
  // Opened again, the same day shows the new value.
  await first.click();
  await expect(dialog.getByLabel('Genauer Wert')).toHaveValue('85,25');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(dialog).toHaveCount(0);
  await toast(page, /auf 85,25\skg geändert/)
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(first).not.toContainText('85,25');
  expect(await first.innerText()).toContain(before.match(/\d+,\d\d/)![0]);
});
