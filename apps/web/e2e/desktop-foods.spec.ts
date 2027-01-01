import { expect, test, type Page } from '@playwright/test';
import { deskAccount, navLink, toast } from './deskAccount';

/** Foods on a computer: every food as a table, the chosen one beside it, marked ones as the ingredients of a meal. */

const food = (id: string, name: string, kcal: number, barcode: string | null = null) => ({
  table: 'customFoods',
  data: {
    id,
    updatedAt: Date.now(),
    deleted: false,
    name,
    brand: 'Hof',
    barcode,
    unit: 'g',
    nutrients: { ENERCC: kcal, PROT625: 10, CHO: 20, FAT: 5 },
    portions: [{ label: 'Stück', grams: 50 }],
    purgedAt: null,
  },
});

async function push(page: Page, records: unknown[]) {
  await page.evaluate(async (records) => {
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    const body = (await r.json()) as { rejected: unknown[] };
    if (!r.ok || body.rejected.length > 0) throw new Error(JSON.stringify(body));
  }, records);
}

const panel = (page: Page) => page.locator('[data-phone]:visible');
const rows = (page: Page) => page.locator('tr[data-pick]');
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const search = (page: Page) => page.getByRole('searchbox', { name: 'Lebensmittel suchen' });
const marked = (page: Page, n: number) => expect(page.locator('tr[data-marked]')).toHaveCount(n);
const undo = (page: Page, text: string | RegExp) =>
  toast(page, text).getByRole('button', { name: 'Rückgängig' });
const menu = async (page: Page, item: string | RegExp) => {
  await page.getByRole('button', { name: 'Aktionen für Lebensmittel' }).click();
  await page.getByRole('menuitem', { name: item }).click();
  // The list's keys rest while a menu is still there.
  await expect(page.getByRole('menu')).toHaveCount(0);
};
// Open Food Facts stays out: its answers are not ours to expect. The service worker would pass the route by.
test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/foods/search**', (r) => r.fulfill({ json: { foods: [], limited: false } }));
});

/** On the name, where no button lies. */
const ON_NAME = { position: { x: 60, y: 15 } };

async function openFoods(page: Page) {
  await deskAccount(page, null);
  await push(page, [food('f-quark', 'Testquark', 100), food('f-brot', 'Testbrot', 250)]);
  await page.goto('/overview');
  await navLink(page, 'Lebensmittel').click();
  await expect(page.getByRole('heading', { name: '7.142 Lebensmittel' })).toBeVisible({ timeout: 30_000 });
}

/** Marks the two own foods: the others are a search away. */
async function markOwn(page: Page) {
  await search(page).fill('Test');
  await expect(rows(page)).toHaveCount(2);
  await row(page, 'Testbrot').click({ ...ON_NAME, modifiers: ['Control'] });
  await row(page, 'Testquark').click({ ...ON_NAME, modifiers: ['Control'] });
  await expect(page.getByText('2 ausgewählt')).toBeVisible();
  await marked(page, 2);
  await expect(panel(page).getByRole('button', { name: 'Speichern', exact: true })).toBeVisible();
}

test('the database and the own foods in one table, the chosen one beside it', async ({ page }) => {
  await openFoods(page);
  await expect(page.getByRole('heading', { name: /^7\.\d{3} Lebensmittel$/ })).toBeVisible();

  // An own food shows its editor.
  await search(page).fill('Testquark');
  await expect(rows(page)).toHaveCount(1);
  await row(page, 'Testquark').click(ON_NAME);
  await expect(panel(page).getByRole('button', { name: 'Speichern', exact: true })).toBeVisible();
  await expect(panel(page).getByText('Eigenes Lebensmittel', { exact: true })).toBeVisible();

  // A food of the database only shows its values and an amount: nothing is logged.
  await search(page).fill('Brötchen');
  await expect(rows(page).first()).toContainText(/brötchen/i);
  await rows(page).first().click(ON_NAME);
  await expect(panel(page).getByText('BLS 4.0', { exact: true })).toBeVisible();
  await expect(panel(page).getByRole('heading', { name: 'Nährwerte' })).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Eintragen' })).toHaveCount(0);
  // The focus stays in the list, so its keys go on working.
  await expect(panel(page).locator(':focus')).toHaveCount(0);

  // The group "Eigene" and the amount the values are for.
  await search(page).fill('');
  await page.getByRole('combobox', { name: 'Gruppe' }).click();
  await page.getByRole('option', { name: 'Eigene', exact: true }).click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('radio', { name: 'Portion' }).click();
  await expect(row(page, 'Testquark')).toContainText('50 g');
});

test('marked foods become a meal only with Speichern, and nothing typed is lost', async ({ page }) => {
  await openFoods(page);
  await markOwn(page);
  const editor = panel(page);
  await editor.getByRole('button', { name: /Name ändern$/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Umbenennen' });
  await dialog.getByRole('textbox').fill('Frühstück');
  await dialog.getByRole('textbox').press('Enter');

  // Another food is marked: the name stays, the food joins. Also after another page and a reload.
  await search(page).fill('Haferflocken');
  await expect(rows(page).first()).toContainText(/hafer/i);
  await rows(page).first().click(ON_NAME);
  await marked(page, 1);
  await expect(page.getByText('3 ausgewählt')).toBeVisible();
  await expect(editor.getByRole('button', { name: /^„?Haf.*entfernen/i })).toHaveCount(1);
  await expect(editor.getByRole('button', { name: 'Frühstück, Name ändern' })).toBeVisible();
  await navLink(page, 'Meals').click();
  await expect(page.getByRole('heading', { name: '0 Meals' })).toBeVisible();
  await navLink(page, 'Lebensmittel').click();
  await expect(editor.getByRole('button', { name: 'Frühstück, Name ändern' })).toBeVisible();
  await page.reload();
  await expect(editor.getByRole('button', { name: 'Frühstück, Name ändern' })).toBeVisible({
    timeout: 30_000,
  });

  // Esc takes the marks away, "Rückgängig" brings everything back.
  await page.keyboard.press('Escape');
  await marked(page, 0);
  await undo(page, 'Auswahl aufgehoben').click();
  await expect(editor.getByRole('button', { name: 'Frühstück, Name ändern' })).toBeVisible();

  await editor.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(toast(page, '„Frühstück“ gespeichert')).toBeVisible();
  await marked(page, 0);
  await navLink(page, 'Meals').click();
  await expect(page.locator('tr[data-pick]').filter({ hasText: 'Frühstück' })).toBeVisible();
});

test('pin, copy, delete with undo and a new food', async ({ page }) => {
  await openFoods(page);
  await search(page).fill('Test');
  await expect(rows(page)).toHaveCount(2);
  const quark = row(page, 'Testquark');

  await quark.focus();
  await page.keyboard.press('Delete');
  await expect(quark).toHaveCount(0);
  await undo(page, '„Testquark“ gelöscht').click();
  await expect(quark).toBeVisible();

  await quark.click(ON_NAME);
  await menu(page, 'Auswahl anpinnen');
  await expect(quark).toContainText(', angepinnt');
  await quark.focus();
  await page.keyboard.press('Control+c');
  await expect(toast(page, 'kopiert')).toBeVisible();
  await menu(page, '„Testquark“ als neues Lebensmittel einfügen');
  await expect(panel(page).getByText('Kopie von „Testquark“')).toBeVisible();

  await page.getByRole('button', { name: 'Eigenes Lebensmittel anlegen' }).click();
  const discard = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  if (await discard.isVisible()) await discard.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(panel(page).getByLabel('Barcode (optional)')).toHaveValue('');
});

test('below 1280 px the meal editor is a window of the menu', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await openFoods(page);
  await search(page).fill('Test');
  await expect(rows(page)).toHaveCount(2);
  await row(page, 'Testbrot').click({ ...ON_NAME, modifiers: ['Control'] });
  await row(page, 'Testquark').click({ ...ON_NAME, modifiers: ['Control'] });
  await menu(page, 'Meal bearbeiten');
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }),
  ).toBeVisible();
});

const named = (page: Page, name: string) =>
  panel(page).getByRole('button', { name: `${name}, Name ändern`, exact: true });
async function nameMeal(page: Page, name: string) {
  await panel(page)
    .getByRole('button', { name: /Name ändern$/ })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Umbenennen' });
  await dialog.getByRole('textbox').fill(name);
  await dialog.getByRole('textbox').press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(named(page, name)).toBeVisible();
}

test('deleting the marked foods and its undo take the meal made of them along', async ({ page }) => {
  await openFoods(page);
  await markOwn(page);
  await nameMeal(page, 'Frühstück');
  await row(page, 'Testbrot').focus();
  await page.keyboard.press('Delete');
  await expect(rows(page)).toHaveCount(0);
  await expect(named(page, 'Frühstück')).toHaveCount(0);
  await undo(page, '2 Lebensmittel gelöscht').click();
  await expect(rows(page)).toHaveCount(2);
  await marked(page, 2);
  await expect(named(page, 'Frühstück')).toBeVisible();
});

test('the undo of an older selection keeps the new one within reach', async ({ page }) => {
  await openFoods(page);
  await markOwn(page);
  await nameMeal(page, 'Erstes');
  await page.keyboard.press('Escape');
  await marked(page, 0);
  await markOwn(page);
  await nameMeal(page, 'Zweites');
  await undo(page, 'Auswahl aufgehoben').click();
  await expect(named(page, 'Erstes')).toBeVisible();
  await undo(page, 'Auswahl aufgehoben').last().click();
  await expect(named(page, 'Zweites')).toBeVisible();
});

test('an ingredient removed from two leaves the editor, its undo and the name', async ({ page }) => {
  await openFoods(page);
  await markOwn(page);
  await nameMeal(page, 'Frühstück');
  await panel(page)
    .getByRole('button', { name: /Testbrot.*entfernen/ })
    .click();
  await marked(page, 1);
  await expect(named(page, 'Frühstück')).toBeVisible();
  await undo(page, '„Testbrot“ entfernt').click();
  await marked(page, 2);

  // "Auswahl als Meal speichern" offers the name it has. Held down, Enter neither confirms nor opens the menu again.
  await page.getByRole('button', { name: 'Aktionen für Lebensmittel' }).focus();
  await page.keyboard.press('Enter');
  const item = page.getByRole('menuitem', { name: 'Auswahl als Meal speichern' });
  await item.focus();
  await page.keyboard.down('Enter');
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await expect(dialog.getByRole('textbox')).toHaveValue('Frühstück');
  await expect(dialog.getByRole('textbox')).toBeFocused();
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
  await page.waitForTimeout(300);
  await expect(dialog).toBeVisible();
  await page.keyboard.up('Enter');
  await page.keyboard.down('Enter');
  await expect(dialog).toHaveCount(0);
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(toast(page, '„Frühstück“ gespeichert')).toHaveCount(1);
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('below 1280 px closing the meal window only hides it', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await openFoods(page);
  await search(page).fill('Test');
  await expect(rows(page)).toHaveCount(2);
  await row(page, 'Testbrot').click({ ...ON_NAME, modifiers: ['Control'] });
  await row(page, 'Testquark').click({ ...ON_NAME, modifiers: ['Control'] });
  await menu(page, 'Meal bearbeiten');
  const window = page.getByRole('dialog', { name: 'Neues Meal' });
  await expect(window).toBeVisible();
  await nameMeal(page, 'Frühstück');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await marked(page, 2);

  // The browser's back closes the window, not the page.
  await menu(page, 'Meal bearbeiten');
  await expect(named(page, 'Frühstück')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL((url) => url.pathname === '/custom-foods');
  await marked(page, 2);

  // Beside it; saving still ends it.
  await menu(page, 'Meal bearbeiten');
  await expect(window).toBeVisible();
  await page.mouse.click(20, 400);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await menu(page, 'Meal bearbeiten');
  await window.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(toast(page, '„Frühstück“ gespeichert')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await marked(page, 0);
});

test('two tabs have a selection of their own, also after a reload', async ({ page, context }) => {
  await openFoods(page);
  await markOwn(page);
  await nameMeal(page, 'Tab eins');
  const other = await context.newPage();
  await other.route('**/api/foods/search**', (r) => r.fulfill({ json: { foods: [], limited: false } }));
  await other.goto('/custom-foods');
  await expect(rows(other).first()).toBeVisible({ timeout: 30_000 });
  await marked(other, 0);
  await markOwn(other);
  await nameMeal(other, 'Tab zwei');
  await page.reload();
  await expect(named(page, 'Tab eins')).toBeVisible({ timeout: 30_000 });
  await other.reload();
  await expect(named(other, 'Tab zwei')).toBeVisible({ timeout: 30_000 });
});

test('End goes to the last of all foods, Home back to the first', async ({ page }) => {
  await openFoods(page);
  await rows(page).first().focus();
  const first = await rows(page).first().getAttribute('data-pick');
  await page.keyboard.press('End');
  await expect(rows(page).last()).toBeFocused();
  await expect(rows(page).last()).toBeInViewport();
  const last = await rows(page).last().getAttribute('data-pick');
  // Up through what is not drawn yet: with the keys and with the scrollbar.
  for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowUp');
  await expect(page.locator('tr[data-pick]:focus')).toBeInViewport();
  const table = page.locator('[data-keep-scroll="Lebensmittel"]');
  await table.evaluate((el) => (el.scrollTop = el.scrollHeight / 2));
  const middle = await table.evaluate((el) => {
    const { left, top } = el.getBoundingClientRect();
    return [left + 60, top + el.clientHeight / 2] as const;
  });
  await expect
    .poll(() =>
      page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('tr[data-pick]'), middle),
    )
    .toBe(true);
  expect(await rows(page).count()).toBeLessThan(400);
  await rows(page).first().focus();
  await page.keyboard.press('Home');
  await expect(rows(page).first()).toBeFocused();
  await expect(rows(page).first()).toHaveAttribute('data-pick', first!);
  await page.keyboard.press('End');
  await expect(rows(page).last()).toBeFocused();
  await expect(rows(page).last()).toHaveAttribute('data-pick', last!);
});

test('a mark set right after Esc stays', async ({ page }) => {
  await openFoods(page);
  await markOwn(page);
  await row(page, 'Testbrot').evaluate((el) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('click', { ctrlKey: true, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(500);
  await marked(page, 1);
});
