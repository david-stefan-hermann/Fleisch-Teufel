import { expect, test, type Page } from '@playwright/test';
import { appDay } from './days';
import { deskAccount, navLink, openDeskPage, toast } from './deskAccount';
import { expectQuickEntrySaved } from './quickEntry';

/** Logging from the overview in a window, and changing an entry in the diary beside the navigation. */

/** The two quick entries of today in the seeded history. */
const SEEDED = '1.800';

/** The overview of today alone: its tile of the day then shows what was logged. */
async function openToday(page: Page) {
  await deskAccount(page);
  await openDeskPage(page, '/overview');
  await page.locator(`[data-day="${await appDay(page, 0)}"]`).click();
  await expect(eaten(page)).toContainText(SEEDED);
}
const dayTile = (page: Page) =>
  page.locator('section').filter({ has: page.getByRole('button', { name: 'Zum Tagebuch' }) });
const eaten = (page: Page) => dayTile(page).getByText('Gegessen').locator('..');
/** A figure tile of the overview. */
const tile = (page: Page, name: string) =>
  page.getByRole('button').filter({ hasText: new RegExp(`^${name}`) });
const window_ = (page: Page) => page.getByRole('dialog', { name: 'Eintragen', exact: true });
const undo = (page: Page, text: RegExp) => toast(page, text).getByRole('button', { name: 'Rückgängig' });

/** "Eintragen" of the page head, then one of its three tiles. */
async function log(page: Page, what: 'Gewicht' | 'Essen' | 'Training') {
  await page.locator('[data-topbar]').getByRole('button', { name: 'Eintragen' }).click();
  await page.getByRole('button', { name: `${what} eintragen` }).click();
}

async function quickEntry(page: Page, name: string, kcal: string) {
  await log(page, 'Essen');
  const win = window_(page);
  await win.getByRole('button', { name: 'Eingeben' }).click();
  await win.getByLabel('Was hast du gegessen?').fill(name);
  await win.getByLabel('Kalorien').fill(kcal);
  await win.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(win).toHaveCount(0);
}

test('food: the tile shows it, undo takes it back, the diary has it', async ({ page }) => {
  await openToday(page);
  await quickEntry(page, 'Croissant', '230');
  await expect(eaten(page)).toContainText('2.030');
  await undo(page, /kcal eingetragen/).click();
  await expect(eaten(page)).toContainText(SEEDED);

  await quickEntry(page, 'Brezel', '300');
  await expect(eaten(page)).toContainText('2.100');
  await navLink(page, 'Tagebuch').click();
  await expect(page.getByText('Brezel', { exact: true })).toBeVisible();
  await expect(page.getByText('Croissant', { exact: true })).toHaveCount(0);
});

test('a training: the tile shows it, undo takes it back, the diary has it', async ({ page }) => {
  await openToday(page);
  const training = tile(page, 'Training');
  const none = await training.innerText();
  const add = async () => {
    await log(page, 'Training');
    const win = window_(page);
    await win.getByLabel('Sportart oder Training suchen').fill('rad');
    await win.getByRole('link', { name: /^Radfahren/ }).click();
    await win.getByRole('button', { name: 'Eintragen', exact: true }).click();
    await expect(win).toHaveCount(0);
  };
  await add();
  await expect(training).toContainText(/30\s*Min\./);
  await undo(page, /Radfahren/).click();
  await expect.poll(() => training.innerText()).toBe(none);
  await add();
  await expect(training).toContainText(/30\s*Min\./);
  await navLink(page, 'Tagebuch').click();
  await expect(page.getByRole('link', { name: /^Radfahren/ })).toBeVisible();
});

test('a weight: the tile shows it, undo takes it back', async ({ page }) => {
  await openToday(page);
  const weight = tile(page, 'Gewicht');
  const before = await weight.innerText();
  await log(page, 'Gewicht');
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  await dialog.getByLabel('Genauer Wert').fill('80');
  await dialog.getByRole('button', { name: 'Eintragen' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(weight).toContainText('80,0');
  await undo(page, /auf 80\skg geändert/).click();
  await expect.poll(() => weight.innerText()).toBe(before);
});

test('unsaved work in the window is asked about, on Esc and on the back button', async ({ page }) => {
  await openToday(page);
  await log(page, 'Essen');
  const win = window_(page);
  await win.getByRole('link', { name: 'Suchen' }).click();
  await win.getByLabel('Lebensmittel suchen').fill('zzzqqq');
  await win
    .getByRole('link', { name: /anlegen/ })
    .first()
    .click();
  await win.getByLabel('Marke (optional)').fill('Oma');
  const question = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  const keep = async () => {
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(question).toHaveCount(0);
    await expect(win.getByLabel('Marke (optional)')).toHaveValue('Oma');
  };
  await page.keyboard.press('Escape');
  await keep();
  await page.goBack();
  await keep();
  await expect(page).toHaveURL((url) => url.pathname === '/overview');
  await page.goBack();
  await question.getByRole('button', { name: 'Verwerfen' }).click();
  // One page back in the window: the search, the window stays.
  await expect(win.getByLabel('Lebensmittel suchen')).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === '/overview');
});

test('Ctrl K over a window with unsaved input asks, and keeping on editing keeps it', async ({ page }) => {
  await openToday(page);
  await log(page, 'Essen');
  const win = window_(page);
  await win.getByRole('link', { name: 'Suchen' }).click();
  await win.getByLabel('Lebensmittel suchen').fill('zzzqqq');
  await win
    .getByRole('link', { name: /anlegen/ })
    .first()
    .click();
  const brand = win.getByLabel('Marke (optional)');
  await brand.fill('Oma');
  const question = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  for (const entry of ['Analyse', 'Training eintragen']) {
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Suchen oder springen' });
    await palette.getByRole('combobox').fill(entry);
    await palette.getByRole('option', { name: new RegExp(`^${entry}`) }).click();
    await question.getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(question, entry).toHaveCount(0);
    await expect(palette).toHaveCount(0);
    await expect(brand, entry).toHaveValue('Oma');
    await expect(page).toHaveURL((url) => url.pathname === '/overview');
  }
});

test('an entry is changed in the diary, beside its table', async ({ page }) => {
  await openToday(page);
  await navLink(page, 'Tagebuch').click();
  const row = page.locator('tr[data-pick]').filter({ hasText: 'Mittagessen' });
  await row.click({ position: { x: 60, y: 15 } });
  await expect(navLink(page, 'Tagebuch')).toHaveAttribute('aria-current', 'page');
  await page.getByLabel('Kalorien').fill('500');
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(page.locator('[data-phone]')).toHaveCount(0);
  await expect(page).toHaveURL((url) => url.pathname === '/');
  await expect(row).toContainText('500');
  await navLink(page, 'Übersicht').click();
  await expect(eaten(page)).toContainText('1.450');
});
