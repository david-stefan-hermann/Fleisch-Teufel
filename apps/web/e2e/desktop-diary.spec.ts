import { expect, test, type Locator, type Page } from '@playwright/test';
import { appDay } from './days';
import { deskAccount, navLink, toast } from './deskAccount';
import { expectQuickEntrySaved } from './quickEntry';

/** The diary on a computer: its table, the phone's pages over the right column, the day in the address, keys. */

const panel = (page: Page) => page.locator('[data-phone]');
const rows = (page: Page) => page.locator('tr[data-pick]');
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const meals = (page: Page) => page.locator('tbody[data-meal]');
const undo = (page: Page, text: string | RegExp) =>
  toast(page, text).getByRole('button', { name: 'Rückgängig' });
const question = (page: Page) => page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
/** Where a row is clicked: on its name, not in its amount. */
const ON_NAME = { position: { x: 70, y: 15 } };

async function openDiary(page: Page, days: number | null) {
  await deskAccount(page, days);
  await page.goto('/overview');
  await navLink(page, 'Tagebuch').click();
  await expect(page.getByRole('table', { name: 'Einträge des Tages' })).toBeVisible({ timeout: 30_000 });
}

/** "Eingeben" of the phone's page: a name and its kcal, into the meal the page opened for. */
async function type(page: Page, name: string, kcal: string) {
  await panel(page).getByRole('button', { name: 'Eingeben' }).click();
  await panel(page).getByLabel('Was hast du gegessen?').fill(name);
  await panel(page).getByLabel('Kalorien').fill(kcal);
  await panel(page).getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(panel(page)).toHaveCount(0);
  await expect(row(page, name)).toBeVisible();
}
/** Two meals: "Brot" and "Salat" in the first, "Suppe" in the second. */
async function twoMeals(page: Page) {
  await openDiary(page, null);
  await page.getByRole('button', { name: 'Mahlzeit hinzufügen' }).click();
  await type(page, 'Brot', '200');
  await meals(page)
    .first()
    .getByRole('button', { name: /^Aktionen für/ })
    .click();
  await page.getByRole('menuitem', { name: 'Essen eintragen' }).click();
  await type(page, 'Salat', '100');
  await page.getByRole('button', { name: 'Mahlzeit hinzufügen' }).click();
  await type(page, 'Suppe', '300');
  await expect(meals(page)).toHaveCount(2);
}

/** With the real mouse: from a row to the middle of another element, or its lower edge. */
async function drag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + 70, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 72, a.y + a.height / 2 + 12, { steps: 3 });
  const b = (await to.boundingBox())!;
  await page.mouse.move(b.x + 80, b.y + b.height - 6, { steps: 8 });
  await expect(page.locator('[data-drag-card]')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('[data-drag-card]')).toHaveCount(0);
}
const mealOf = (page: Page, name: string) => meals(page).filter({ has: page.getByRole('row', { name }) });

test('food from the search is logged beside the table, its amount changes in place', async ({ page }) => {
  await openDiary(page, null);
  await page.getByRole('button', { name: 'Essen eintragen' }).click();
  await panel(page).getByRole('link', { name: 'Suchen' }).click();
  await panel(page).getByLabel('Lebensmittel suchen').fill('Apfel roh');
  await panel(page)
    .getByRole('link', { name: /^Apfel roh/ })
    .first()
    .click();
  await panel(page).getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(panel(page)).toHaveCount(0);
  const apple = row(page, 'Apfel roh');
  await expect(apple).toBeVisible();
  const amount = apple.getByLabel('Menge, Apfel roh');
  const before = await amount.inputValue();
  await amount.click();
  await amount.fill('400');
  await page.keyboard.press('Enter');
  await undo(page, 'auf 400 g geändert').click();
  await expect(amount).toHaveValue(before);
});

test('rows are dragged into another meal and two of them into a new one', async ({ page }) => {
  await twoMeals(page);
  await drag(page, row(page, 'Salat'), row(page, 'Suppe'));
  await expect(mealOf(page, 'Suppe')).toContainText('Salat');
  await undo(page, 'Salat').click();
  await expect(mealOf(page, 'Brot')).toContainText('Salat');

  await row(page, 'Salat').click({ ...ON_NAME, modifiers: ['Control'] });
  await row(page, 'Suppe').click({ ...ON_NAME, modifiers: ['Control'] });
  await expect(page.getByText('2 ausgewählt')).toBeVisible();
  await drag(page, row(page, 'Salat'), page.locator('[data-new-meal]'));
  await expect(mealOf(page, 'Suppe')).toContainText('Salat');
  await expect(mealOf(page, 'Suppe')).not.toContainText('Brot');
  await undo(page, '2 Einträge').click();
  await expect(mealOf(page, 'Brot')).toContainText('Salat');
});

test('marked rows are copied and pasted on another day with the keys', async ({ page }) => {
  await twoMeals(page);
  await row(page, 'Brot').click({ ...ON_NAME, modifiers: ['Control'] });
  await page.keyboard.press('Control+a');
  await expect(page.getByText('3 ausgewählt')).toBeVisible();
  await page.keyboard.press('Control+c');
  await expect(toast(page, 'kopiert')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('3 ausgewählt')).toHaveCount(0);
  await page.keyboard.press('.');
  await expect(page).toHaveURL(new RegExp(`date=${await appDay(page, 1)}`));
  await expect(rows(page)).toHaveCount(0);
  await page.locator('[data-topbar]').hover();
  await page.keyboard.press('Control+v');
  await expect(rows(page)).toHaveCount(3);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(rows(page)).toHaveCount(0);
  await undo(page, '3 Einträge gelöscht').click();
  await expect(rows(page)).toHaveCount(3);
});

test('without a marked or open row the keys and the menu have nothing to act on', async ({ page }) => {
  await twoMeals(page);
  await row(page, 'Brot').click(ON_NAME);
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('Delete');
  await page.getByRole('button', { name: /^Aktionen für [A-Z][a-z]+(tag|woch),/ }).click();
  await expect(page.getByRole('menuitem', { name: 'Tag kopieren' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Ausgewählte löschen' })).toHaveCount(0);
  await expect(rows(page)).toHaveCount(3);
});

test('a meal is renamed in place', async ({ page }) => {
  await twoMeals(page);
  const meal = meals(page).first();
  await meal.getByRole('button', { name: /^Aktionen für/ }).click();
  await page.getByRole('menuitem', { name: 'Umbenennen' }).click();
  const name = page.getByLabel('Name der Mahlzeit');
  await expect(name).toBeFocused();
  await name.fill('Zweites Frühstück');
  await page.keyboard.press('Enter');
  await expect(meal).toContainText('Zweites Frühstück');
  await undo(page, 'Umbenannt').click();
  await expect(meal).not.toContainText('Zweites Frühstück');
});

test('a note survives another day right after typing', async ({ page }) => {
  await openDiary(page, 6);
  await page.getByLabel('Notiz').fill('Gut geschlafen');
  await page.getByRole('button', { name: 'Tag zurück' }).click();
  await expect(page.getByLabel('Notiz')).toHaveValue('');
  await page.getByRole('button', { name: 'Tag vor' }).click();
  await expect(page.getByLabel('Notiz')).toHaveValue('Gut geschlafen');
});

test('unsaved input is asked about before another entry, day or page takes its place', async ({ page }) => {
  await twoMeals(page);
  await row(page, 'Brot').click(ON_NAME);
  await expect(row(page, 'Brot')).toHaveAttribute('data-chosen', '');
  const kcal = panel(page).getByLabel('Kalorien');
  await kcal.fill('250');
  const ways: [string, () => Promise<unknown>][] = [
    ['another entry', () => row(page, 'Suppe').click(ON_NAME)],
    ['another day', () => page.getByRole('button', { name: 'Tag vor' }).click()],
    ['the navigation', () => navLink(page, 'Analyse').click()],
    ['back', () => page.goBack()],
    ['Esc', () => page.keyboard.press('Escape')],
    [
      'the search',
      async () => {
        await page.keyboard.press('Control+k');
        const palette = page.getByRole('dialog', { name: 'Suchen oder springen' });
        await palette.getByRole('combobox').fill('gestern');
        await palette.getByRole('option').first().click();
      },
    ],
  ];
  for (const [name, leave] of ways) {
    await leave();
    await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(question(page), name).toHaveCount(0);
    await expect(kcal, name).toHaveValue('250');
    await expect(page, name).toHaveURL((url) => url.pathname === '/' && url.search === '');
  }
  await row(page, 'Suppe').click(ON_NAME);
  await question(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(row(page, 'Suppe')).toHaveAttribute('data-chosen', '');
  await expect(kcal).toHaveValue('300');
  await expect(row(page, 'Brot')).toContainText('200');
});

test('back closes the panel first; a chosen day is one step, paging too', async ({ page }) => {
  await openDiary(page, 6);
  const day = async (n: number) => `?date=${await appDay(page, n)}`;
  await page.getByRole('button', { name: 'Tag zurück' }).click();
  await page.getByRole('button', { name: 'Tag zurück' }).click();
  await expect(page).toHaveURL(new RegExp(`\\${await day(-2)}$`));
  await page.getByRole('button', { name: 'Essen eintragen' }).click();
  await expect(panel(page)).toBeVisible();
  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`\\${await day(-2)}$`));
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '');
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === '/overview');
  // The navigation leads to the day that was selected last.
  await page.goForward();
  await page.keyboard.press(',');
  await navLink(page, 'Übersicht').click();
  await navLink(page, 'Tagebuch').click();
  await expect(page).toHaveURL(new RegExp(`\\${await day(-1)}$`));
});

test('"Eintragen" that is open is for the new day', async ({ page }) => {
  await openDiary(page, null);
  await page.getByRole('button', { name: 'Essen eintragen' }).click();
  await panel(page).getByRole('link', { name: 'Suchen' }).click();
  await panel(page).getByLabel('Lebensmittel suchen').fill('Apfel roh');
  await page.getByRole('button', { name: 'Tag vor' }).click();
  await expect(page).toHaveURL(new RegExp(`date=${await appDay(page, 1)}`));
  await expect(panel(page).getByLabel('Lebensmittel suchen')).toHaveValue('Apfel roh');
  await panel(page)
    .getByRole('link', { name: /^Apfel roh/ })
    .first()
    .click();
  await panel(page).getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(row(page, 'Apfel roh')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '');
  await expect(rows(page)).toHaveCount(0);
});

test('typed text stays when the window gets narrow and wide again', async ({ page }) => {
  await twoMeals(page);
  await row(page, 'Brot').click(ON_NAME);
  const kcal = panel(page).getByLabel('Kalorien');
  await kcal.fill('250');
  for (const width of [1150, 900, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('[data-frame]')).toHaveAttribute(
      'data-frame',
      width < 1024 ? 'narrow' : 'desk',
    );
    await expect(kcal).toHaveValue('250');
  }
  await panel(page).getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(row(page, 'Brot')).toContainText('250');
  // A field in place holds the table until it is left.
  const table = page.getByRole('table', { name: 'Einträge des Tages' });
  await meals(page)
    .first()
    .getByRole('button', { name: /^Aktionen für/ })
    .click();
  await page.getByRole('menuitem', { name: 'Umbenennen' }).click();
  await page.getByLabel('Name der Mahlzeit').fill('Vesper');
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.locator('[data-frame]')).toHaveAttribute('data-frame', 'narrow');
  await expect(page.getByLabel('Name der Mahlzeit')).toHaveValue('Vesper');
  await page.keyboard.press('Enter');
  await expect(table).toHaveCount(0);
  await expect(page.getByText('Vesper', { exact: true }).first()).toBeVisible();
});
