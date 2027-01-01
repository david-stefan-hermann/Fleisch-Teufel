import { expect, test, type Page } from '@playwright/test';
import { deskAccount, navLink, toast } from './deskAccount';

/** The desktop page "Training": own sports and saved trainings, logging them, deleting with undo. */

const table = (page: Page, name: string) => page.getByRole('table', { name });
const rows = (page: Page, name: string) => table(page, name).locator('tr[data-row]');
const window_ = (page: Page) => page.getByRole('dialog').last();

async function open(page: Page) {
  await deskAccount(page, 5);
  await page.goto('/trainings');
  await expect(page.getByRole('heading', { level: 1, name: 'Training' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Eigene Sportarten' })).toBeVisible({ timeout: 30_000 });
}

async function newSport(page: Page, name: string) {
  await page.getByRole('button', { name: 'Neue Sportart' }).click();
  const dialog = page.getByRole('dialog', { name: 'Eigene Sportart' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(rows(page, 'Eigene Sportarten').filter({ hasText: name })).toHaveCount(1);
}

test('an own sport is logged, opened and deleted with undo, also the sport itself', async ({ page }) => {
  await open(page);
  await newSport(page, 'Paddeln');
  const sport = rows(page, 'Eigene Sportarten').filter({ hasText: 'Paddeln' });
  await sport.click({ modifiers: ['Control'] });
  await page.getByRole('button', { name: 'Aktionen für die Auswahl' }).click();
  await page.getByRole('menuitem', { name: 'Eintragen' }).click();
  await window_(page).getByRole('button', { name: 'Eintragen', exact: true }).click();
  const logged = rows(page, 'Eingetragene Trainings').filter({ hasText: 'Paddeln' });
  await expect(logged).toHaveCount(1);
  await expect(logged).toContainText('Heute');
  await expect(sport).toContainText('1×');

  await logged.click();
  await expect(window_(page).getByRole('button', { name: 'Änderungen übernehmen' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await logged.focus();
  await page.keyboard.press('Delete');
  await expect(logged).toHaveCount(0);
  await toast(page, '„Paddeln“ gelöscht').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(logged).toHaveCount(1);

  await sport.focus();
  await page.keyboard.press('Delete');
  await expect(sport).toHaveCount(0);
  await toast(page, '„Paddeln“ gelöscht').last().getByRole('button', { name: 'Rückgängig' }).click();
  await expect(sport).toHaveCount(1);
});

test('a new training is saved in a window, copied and pasted', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Neues Training' }).click();
  const editor = window_(page);
  await editor.getByRole('button', { name: 'Aktivität hinzufügen' }).click();
  await editor.getByRole('searchbox').fill('Joggen');
  // The list belongs to the text: before that the row moves away under the click.
  await expect(editor.getByRole('link')).toHaveCount(1);
  await editor.getByRole('link', { name: /Joggen/ }).click();
  await editor.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await editor.getByRole('button', { name: 'Speichern', exact: true }).click();
  const name = page.getByRole('dialog', { name: 'Training speichern' });
  await name.getByRole('textbox').fill('Beine');
  await name.getByRole('button', { name: 'Speichern' }).click();
  const saved = rows(page, 'Trainings').filter({ hasText: 'Beine' });
  await expect(saved).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await saved.click({ modifiers: ['Control'] });
  await page
    .getByRole('button', { name: 'Aktionen für die Auswahl' })
    .or(page.getByRole('button', { name: 'Aktionen für Trainings' }))
    .click();
  await page.getByRole('menuitem', { name: 'Kopieren' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Aktionen für Trainings' }).click();
  await page.getByRole('menuitem', { name: '„Beine“ als neues Training einfügen' }).click();
  await window_(page).getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(saved).toHaveCount(2);
});

test('the own sports of the settings belong to Training in the navigation', async ({ page }) => {
  await deskAccount(page);
  await page.goto('/custom-sports');
  await expect(navLink(page, 'Training')).toHaveAttribute('aria-current', 'page');
});
