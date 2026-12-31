import { expect, test, type Locator, type Page } from '@playwright/test';
import { deskAccount, navLink, seedPlan } from './deskAccount';

/**
 * The shopping lists on a computer. Not named "shopping": that pattern runs on the iPhone's WebKit
 * (`playwright.config.ts`).
 */

const field = (page: Page) => page.getByRole('textbox', { name: 'Neuer Eintrag' });
const list = (page: Page, name: string) => page.getByRole('list', { name, exact: true });
const row = (page: Page, name: string) =>
  page.locator('li[data-pick]').filter({ has: page.getByRole('checkbox', { name: `„${name}“ erledigt` }) });
const lists = (page: Page) => list(page, 'Einkaufslisten').getByRole('button');
const menu = async (page: Page, of: string, item: string | RegExp) => {
  await page.getByRole('button', { name: `Aktionen für ${of}`, exact: true }).click();
  await page.getByRole('menuitem', { name: item }).click();
};

async function newList(page: Page, name: string) {
  await page.getByRole('button', { name: 'Neue Liste' }).click();
  await page.getByRole('textbox', { name: 'Name der Liste' }).fill(name);
  await page.keyboard.press('Enter');
  await expect(lists(page).filter({ hasText: name })).toHaveAttribute('aria-current', 'true');
}

async function add(page: Page, text: string) {
  await field(page).fill(text);
  await field(page).press('Enter');
  await expect(field(page)).toHaveValue('');
}

/** With the real mouse, from the words of a row down or up into another place. */
async function drag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + 40, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + a.height / 2 + 14, { steps: 3 });
  await expect(page.locator('[data-drag-card]')).toBeVisible();
  const b = (await to.boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + b.height - 6, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('[data-drag-card]')).toHaveCount(0);
}

async function open(page: Page) {
  await deskAccount(page, null);
  await page.goto('/overview');
  await navLink(page, 'Einkaufslisten').click();
  await expect(page.getByText('Noch keine Einkaufslisten')).toBeVisible({ timeout: 30_000 });
  await newList(page, 'Samstag');
}

test('lines become entries, are ticked, dragged into a group, deleted and brought back', async ({ page }) => {
  await open(page);
  await add(page, 'Milch\nBrot\nEier');
  await expect(list(page, 'Einträge').locator('li[data-pick]')).toHaveCount(3);
  await page.getByRole('checkbox', { name: '„Milch“ erledigt' }).click();
  await expect(page.getByText('1 von 3 erledigt')).toBeVisible();

  await menu(page, 'Samstag', 'Neue Gruppe');
  await page.getByRole('textbox', { name: 'Name der neuen Gruppe' }).fill('Kühlregal');
  await page.keyboard.press('Enter');
  const cold = page.locator('[data-shop-group][data-name="Kühlregal"]');
  await expect(cold).toContainText('Noch nichts drin');
  await drag(page, row(page, 'Eier'), cold);
  await expect(list(page, 'Kühlregal')).toContainText('Eier');

  await row(page, 'Brot').click({ position: { x: 40, y: 12 } });
  await page.keyboard.press('Delete');
  await expect(row(page, 'Brot')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(row(page, 'Brot')).toHaveCount(1);
  await page.keyboard.press('Control+y');
  await expect(row(page, 'Brot')).toHaveCount(0);
  await menu(page, 'Samstag', /^Rückgängig/);
  await expect(row(page, 'Brot')).toHaveCount(1);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);

  // A double click makes the row the field.
  await row(page, 'Brot').dblclick({ position: { x: 40, y: 12 } });
  await page.getByRole('textbox', { name: 'Eintrag ändern' }).fill('Vollkornbrot');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Vollkornbrot')).toHaveCount(1);

  await page.reload();
  await expect(list(page, 'Kühlregal')).toContainText('Eier');
  await expect(page.getByText('1 von 3 erledigt')).toBeVisible();
});

test('a list is deleted and brought back, the field keeps its text across lists and widths', async ({
  page,
}) => {
  await open(page);
  await newList(page, 'Drogerie');
  await add(page, 'Seife');
  await field(page).fill('Zahnpasta');
  await lists(page).filter({ hasText: 'Samstag' }).click();
  await expect(field(page)).toHaveValue('');
  await lists(page).filter({ hasText: 'Drogerie' }).click();
  await expect(field(page)).toHaveValue('Zahnpasta');
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.getByRole('textbox')).toHaveValue('Zahnpasta');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(field(page)).toHaveValue('Zahnpasta');

  await menu(page, 'Drogerie', 'Liste löschen');
  await expect(lists(page)).toHaveCount(1);
  await menu(page, 'Einkaufslisten', /^Rückgängig/);
  await expect(lists(page)).toHaveCount(2);
  await expect(lists(page).filter({ hasText: 'Drogerie' })).toHaveAttribute('aria-current', 'true');
  await expect(row(page, 'Seife')).toHaveCount(1);
});

test('the ingredients of the week plan reach a list and show where they came from', async ({ page }) => {
  await deskAccount(page, null);
  await seedPlan(page);
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Auf die Einkaufsliste' }).click();
  const dialog = page.getByRole('dialog', { name: 'Auf die Einkaufsliste' });
  await dialog.getByRole('button', { name: /^\d+ Zutaten hinzufügen$/ }).click();
  await expect(dialog).toHaveCount(0);
  await navLink(page, 'Einkaufslisten').click();
  await expect(page.locator('li[data-pick]').first()).toContainText('aus dem Wochenplan');
});
