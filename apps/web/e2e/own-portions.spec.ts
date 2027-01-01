import { expect, test, type Locator, type Page } from '@playwright/test';
import { createAccount } from './account';
import { appDay } from './days';
import { tapFooter } from './footer';
import { pickFromPage } from './headMenu';
import { nameTitle, saveNamed } from './rename';

/*
 * Report 2026-12-22 (iPhone): an own food was logged, then its portion "Bonbon" was to become 2,35 g. The wheel
 * kept offering the 100 g of before: a second portion of the same name was stored and never shown, an
 * existing one could not be changed, and what stood in the fields without the plus was dropped. Both ways by
 * touch: the food's editor (from the diary entry), and "Eigene Portion" on the food page and the entry.
 */

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await createAccount(page);
}

/** Types as the keyboard does (German decimals with a comma). */
async function typeInto(field: Locator, text: string) {
  await field.tap();
  await field.pressSequentially(text);
}

const unit = (page: Page, name: RegExp) =>
  page.getByRole('listbox', { name: /^Einheit für/ }).getByRole('option', { name });
const amount = (page: Page) => page.getByRole('main').getByLabel('Menge', { exact: true });
const toDiary = /:\d+\/(\?.*)?$/;

/** A new own food with the portion "Bonbon" of 100 g; its food page is open. */
async function newFood(page: Page) {
  // The onboarding page may still be replacing the URL.
  await expect(async () => {
    await page.goto('/custom-food/new?meal=0&date=' + (await appDay(page)));
    await expect(nameTitle(page)).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await typeInto(page.getByLabel('Kalorien').first(), '400');
  await typeInto(page.getByLabel('Bezeichnung'), 'Bonbon');
  await typeInto(amount(page), '100');
  await page.getByRole('button', { name: 'Portion speichern' }).tap();
  await saveNamed(page, 'Kamelle', 'Lebensmittel speichern', 'Speichern und eintragen');
  await expect(page).toHaveURL(/\/food\//);
  await expect(unit(page, /^Bonbon \(100\sg\)$/)).toHaveAttribute('aria-selected', 'true');
}

async function log(page: Page) {
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(toDiary);
}

async function openEntry(page: Page, text: RegExp) {
  await page.getByRole('main').getByRole('link', { name: text }).tap();
  await expect(page).toHaveURL(/\/entry\//);
}

test('a portion changed in the own food editor is offered and logged; the old entry stays', async ({
  page,
}) => {
  await register(page);
  await newFood(page);
  await log(page);
  await openEntry(page, /Kamelle/);

  // The way of the report: "Bearbeiten", the name again with the new weight, saved without the plus.
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await expect(page).toHaveURL(/\/custom-food\//);
  await typeInto(page.getByLabel('Bezeichnung'), 'Bonbon');
  await typeInto(amount(page), '2,35');
  await tapFooter(page, 'Speichern');
  await expect(page).toHaveURL(/\/entry\//);

  // The entry keeps what was eaten, the wheel offers the new weight.
  await expect(unit(page, /^Bonbon \(100\sg\)$/)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/^=\s100\sg$/)).toBeVisible();
  await unit(page, /^Bonbon \(2,35\sg\)$/).tap();
  await expect(unit(page, /^Bonbon \(2,35\sg\)$/)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/^=\s2,35\sg$/)).toBeVisible();
  await amount(page).fill('3');
  await expect(page.getByText(/^=\s7,05\sg$/)).toBeVisible();
  await tapFooter(page, 'Änderungen übernehmen');
  await expect(page).toHaveURL(toDiary);
  await expect(page.getByText(/3 × Bonbon · 7,05\sg/)).toBeVisible();

  // A tap on the portion in the editor changes it, too.
  await openEntry(page, /Kamelle/);
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await page.getByRole('button', { name: /^Bonbon/ }).tap();
  const dialog = page.getByRole('dialog', { name: 'Eigene Portion' });
  await dialog.getByLabel('Menge').fill('2,5');
  await dialog.getByRole('button', { name: 'Übernehmen' }).tap();
  await expect(dialog).toHaveCount(0);
  await tapFooter(page, 'Speichern');
  await expect(page).toHaveURL(/\/entry\//);
  await expect(unit(page, /^Bonbon \(2,5\sg\)$/)).toBeVisible();
  await expect(unit(page, /^Bonbon \(2,35\sg\)$/)).toHaveAttribute('aria-selected', 'true');
});

test('"Eigene Portion" on the food page and the entry: chosen, logged, there after a reload', async ({
  page,
}) => {
  await register(page);
  await newFood(page);
  const addPortion = async (label: string, grams: string) => {
    await page.getByRole('button', { name: 'Eigene Portion' }).tap();
    const dialog = page.getByRole('dialog', { name: 'Eigene Portion' });
    await typeInto(dialog.getByLabel('Bezeichnung'), label);
    await typeInto(dialog.getByLabel('Menge'), grams);
    await dialog.getByRole('button', { name: 'Portion speichern' }).tap();
    await expect(dialog).toHaveCount(0);
  };
  // A first try with a wrong weight, then the right one under the same name.
  await addPortion('Bonbon', '23,5');
  await expect(unit(page, /^Bonbon \(23,5\sg\)$/)).toHaveAttribute('aria-selected', 'true');
  await addPortion('Bonbon', '2,35');
  await expect(unit(page, /^Bonbon/)).toHaveText([/^Bonbon \(2,35\sg\)$/]);
  await expect(unit(page, /^Bonbon/)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/^=\s2,35\sg$/)).toBeVisible();
  await log(page);
  await expect(page.getByText(/1 × Bonbon · 2,35\sg/)).toBeVisible();

  await openEntry(page, /Kamelle/);
  await page.reload();
  await expect(unit(page, /^Bonbon/)).toHaveText([/^Bonbon \(2,35\sg\)$/]);
  await addPortion('Tüte', '9,4');
  await expect(unit(page, /^Tüte \(9,4\sg\)$/)).toHaveAttribute('aria-selected', 'true');
  await tapFooter(page, 'Änderungen übernehmen');
  await expect(page).toHaveURL(toDiary);
  await expect(page.getByText(/1 × Tüte · 9,4\sg/)).toBeVisible();

  // The food's editor lists them as well.
  await openEntry(page, /Kamelle/);
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await expect(page.getByRole('button', { name: /^Tüte/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Bonbon/ })).toHaveCount(1);
});

test('"pro Portion" keeps the food as it is, and a logged entry its values', async ({ page }) => {
  await register(page);
  await newFood(page);
  await log(page);
  await openEntry(page, /Kamelle/);
  const kcal = (n: string) => page.getByRole('button', { name: new RegExp(`^${n} kcal, Anteil`) });
  await expect(kcal('400')).toBeVisible();

  // Twice, for the factor applied again with every save.
  for (let i = 0; i < 2; i++) {
    await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
    await page.getByRole('radio', { name: 'pro Portion' }).tap();
    await expect(page.getByLabel('Kalorien', { exact: true })).toHaveCount(0);
    await typeInto(page.getByLabel('Portionsgröße'), '2,35');
    await expect(page.getByLabel('Kalorien', { exact: true })).toHaveValue(/^9/);
    await tapFooter(page, 'Speichern');
    await expect(page).toHaveURL(/\/entry\//);
    await expect(kcal('400')).toBeVisible();
  }
  // Now the food itself gets other values: the entry keeps its own.
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await expect(page.getByLabel('Kalorien', { exact: true })).toHaveValue('400');
  await page.getByLabel('Kalorien', { exact: true }).fill('300');
  await tapFooter(page, 'Speichern');
  await expect(page).toHaveURL(/\/entry\//);
  await expect(kcal('400')).toBeVisible();
});

test("an own portion of a database food is changed and deleted from the page's menu", async ({ page }) => {
  await register(page);
  await expect(async () => {
    await page.goto('/add?meal=0&q=haferflocken');
    await expect(page.getByRole('link', { name: /^Hafer Flocken BLS/ })).toBeVisible({ timeout: 5_000 });
  }).toPass();
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).tap();
  await page.getByRole('button', { name: 'Eigene Portion' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Eigene Portion' });
  await typeInto(dialog.getByLabel('Bezeichnung'), 'Prise');
  await typeInto(dialog.getByLabel('Menge'), '8,7');
  await dialog.getByRole('button', { name: 'Portion speichern' }).tap();
  await expect(unit(page, /^Prise \(8,7\sg\)$/)).toHaveAttribute('aria-selected', 'true');

  await pickFromPage(page, '„Prise“ bearbeiten', { how: 'tap' });
  await dialog.getByLabel('Menge').fill('2,35');
  await dialog.getByRole('button', { name: 'Portion speichern' }).tap();
  await expect(unit(page, /^Prise/)).toHaveText([/^Prise \(2,35\sg\)$/]);
  await expect(page.getByText(/^=\s2,35\sg$/)).toBeVisible();

  await pickFromPage(page, '„Prise“ bearbeiten', { how: 'tap' });
  await dialog.getByRole('button', { name: '„Prise“ löschen' }).tap();
  await expect(unit(page, /^Prise/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(unit(page, /^Prise/)).toBeVisible();
});

test('a deleted own food waits in the trash: it comes back with its portion, or goes for good', async ({
  page,
}) => {
  await register(page);
  await newFood(page);
  await log(page);
  const remove = async () => {
    await page.goto('/custom-foods');
    await page.getByRole('link', { name: /Kamelle/ }).tap();
    await pickFromPage(page, 'Lebensmittel löschen');
    await expect(page.getByText('„Kamelle“ gelöscht')).toBeVisible();
    await page.goto('/settings/trash');
  };
  const card = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Eigene Lebensmittel' }) });

  await remove();
  await expect(card.getByText(/^400\skcal\/100\sg$/)).toBeVisible();
  await card.getByRole('button', { name: 'Kamelle wiederherstellen' }).tap();
  await expect(page.getByText('„Kamelle“ wiederhergestellt')).toBeVisible();
  await expect(card.getByText('Keine gelöschten Lebensmittel')).toBeVisible();
  await page.goto('/custom-foods');
  await page.getByRole('link', { name: /Kamelle/ }).tap();
  await expect(page.getByText('Bonbon')).toBeVisible();

  await remove();
  await card.getByRole('button', { name: 'Eigene Lebensmittel alle löschen' }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Endgültig löschen' }).tap();
  await expect(card.getByText('Keine gelöschten Lebensmittel')).toBeVisible();
  await page.reload();
  await expect(card.getByText('Keine gelöschten Lebensmittel')).toBeVisible();
  // What was logged stays as it was.
  await page.goto('/');
  await openEntry(page, /Kamelle/);
  await expect(unit(page, /^Bonbon \(100\sg\)$/)).toHaveAttribute('aria-selected', 'true');
});
