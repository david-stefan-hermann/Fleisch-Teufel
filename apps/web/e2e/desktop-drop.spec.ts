import { expect, test, type Page } from '@playwright/test';
import { deskAccount, navLink, toast } from './deskAccount';
import { dragFiles } from './dropFiles';

/** Photos dragged from the computer: every place with "Aus Mediathek" takes them, the topmost window alone decides. */

test.use({ viewport: { width: 1440, height: 900 } });

const state = (page: Page) => page.locator('[data-file-drop]');
const window_ = (page: Page) => page.getByRole('dialog', { name: 'Eintragen', exact: true });

/** Drags over `on`, sees the drop state (or none), and lets go. */
async function drop(page: Page, on: string, count: number, label: string | null, extra: string[] = []) {
  const dataTransfer = await dragFiles(page, count, extra);
  await page.dispatchEvent(on, 'dragenter', { dataTransfer });
  await page.dispatchEvent(on, 'dragover', { dataTransfer });
  if (label) await expect(state(page)).toHaveText(label);
  else await expect(state(page)).toHaveCount(0);
  const prevented = await page.evaluateHandle(() => {
    const seen = { value: false };
    window.addEventListener('drop', (e) => void (seen.value = e.defaultPrevented), { once: true });
    return seen;
  });
  await page.dispatchEvent(on, 'drop', { dataTransfer });
  // Nowhere does the browser open the file.
  expect(await prevented.evaluate((s) => s.value)).toBe(true);
  await expect(state(page)).toHaveCount(0);
}

async function logFood(page: Page) {
  await page.locator('[data-topbar]').getByRole('button', { name: 'Eintragen' }).click();
  await page.getByRole('button', { name: 'Essen eintragen' }).click();
  await expect(window_(page).getByRole('button', { name: 'Aus Mediathek' })).toBeVisible();
}

/** The AI is on, and every paid call is counted instead of made. */
async function countCalls(page: Page) {
  const calls: string[] = [];
  await page.route('**/api/ai/status', (r) => r.fulfill({ json: { enabled: true, model: 'test' } }));
  for (const path of ['analyze', 'label'])
    await page.route(`**/api/ai/${path}`, (r) => {
      calls.push(path);
      return r.fulfill({ status: 500, json: {} });
    });
  return calls;
}

test('"Essen eintragen" over the photo page: the window takes the photos, its steps too, nothing is analysed', async ({
  page,
}) => {
  const calls = await countCalls(page);
  await deskAccount(page, 0);
  await page.goto('/photos');
  await expect(page.getByText('Noch keine Fotos')).toBeVisible();
  await logFood(page);
  await drop(page, 'body', 1, 'Fotos hier ablegen', ['notiz.txt']);
  await expect(toast(page, 'Nur Bilder können hochgeladen werden')).toBeVisible();
  const photos = window_(page).getByRole('button', { name: /^Foto \d anzeigen$/ });
  await expect(window_(page).getByRole('button', { name: 'Analysieren' })).toBeVisible();
  await expect(photos).toHaveCount(1);

  // The "+" opens a step: dropped files are in it already, and the open step takes more.
  await drop(page, 'body', 2, 'Fotos hier ablegen');
  const sheet = page.getByRole('dialog', { name: 'Fotos hinzufügen' });
  await expect(sheet.getByRole('button', { name: 'Hinzufügen (2 Fotos)' })).toBeEnabled();
  await drop(page, 'body', 1, 'Fotos hier ablegen');
  await sheet.getByRole('button', { name: 'Hinzufügen (3 Fotos)' }).click();
  await expect(photos).toHaveCount(4);

  // The page below got none of them.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(window_(page)).toHaveCount(0);
  await expect(page.getByText('Noch keine Fotos')).toBeVisible();
  expect(calls).toEqual([]);

  // A window without a place for photos: none takes them.
  await logFood(page);
  await window_(page).getByRole('link', { name: 'Suchen' }).click();
  await expect(window_(page).getByRole('searchbox')).toBeVisible();
  await drop(page, 'body', 1, null);
  await expect(page.getByText('Noch keine Fotos')).toHaveCount(1);
});

test('a meal: its photo beside the table, and the photo of an ingredient in the search over it', async ({
  page,
}) => {
  const calls = await countCalls(page);
  await deskAccount(page, null);
  await page.goto('/meals');
  await page.getByRole('button', { name: 'Neues Meal' }).first().click();
  await expect(page.getByRole('button', { name: 'Aus Mediathek' })).toBeVisible();
  // One photo: the first of two, also beside the editor.
  await drop(page, 'nav', 2, 'Foto hier ablegen');
  await expect(page.getByRole('button', { name: 'Foto ändern' })).toBeEnabled();

  await page.getByRole('button', { name: 'Zutat hinzufügen' }).click();
  await expect(page.getByRole('button', { name: 'Aus Mediathek' })).toBeEnabled();
  await drop(page, 'body', 1, 'Fotos hier ablegen');
  const sheet = page.getByRole('dialog', { name: 'Aus Mediathek' });
  await expect(sheet.getByRole('button', { name: 'Analysieren (1 Foto)' })).toBeEnabled();
  expect(calls).toEqual([]);
});

test('a shopping list: dropped photos wait in its field', async ({ page }) => {
  await deskAccount(page, null);
  await page.goto('/overview');
  // Nothing on this page takes photos, and the browser stays.
  await expect(navLink(page, 'Einkaufslisten')).toBeVisible();
  await drop(page, 'body', 1, null);
  await navLink(page, 'Einkaufslisten').click();
  await page.getByRole('button', { name: 'Neue Liste' }).click();
  await page.getByRole('textbox', { name: 'Name der Liste' }).fill('Samstag');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Neuer Eintrag' })).toBeVisible();
  await drop(page, 'body', 2, 'Fotos hier ablegen');
  await expect(page.getByRole('img', { name: /^Foto \d$/ })).toHaveCount(2);
});

test('an unknown barcode: a dropped label photo opens the new food with the photo in the label step', async ({
  page,
}) => {
  const calls = await countCalls(page);
  await page.route('**/api/foods/barcode/**', (r) => r.fulfill({ status: 404, json: {} }));
  await deskAccount(page, null);
  await page.goto('/scan?code=4006040123460');
  await expect(page.getByText('Produkt 4006040123460 unbekannt')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Etikett aus Mediathek' })).toBeVisible();
  await drop(page, 'body', 1, 'Fotos hier ablegen');
  const sheet = page.getByRole('dialog', { name: 'Etikett aus Mediathek' });
  await expect(sheet.getByRole('button', { name: 'Analysieren (1 Foto)' })).toBeEnabled();
  // Put aside, the page below takes the next one the same way.
  await sheet.getByRole('button', { name: 'Schließen' }).click();
  await drop(page, 'body', 2, 'Fotos hier ablegen');
  await expect(sheet.getByRole('button', { name: 'Analysieren (2 Fotos)' })).toBeEnabled();
  expect(calls).toEqual([]);
});
