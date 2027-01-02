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

/** One food from the search; its amount in the table and on its page (both in grams or in the same portion). */
async function apple(page: Page) {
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
  const entry = row(page, 'Apfel roh');
  await expect(entry).toBeVisible();
  return {
    entry,
    inTable: entry.getByLabel('Menge, Apfel roh'),
    onPage: panel(page).locator('input[inputmode="decimal"], input[inputmode="numeric"]').first(),
  };
}
const apply = (page: Page) => panel(page).getByRole('button', { name: 'Änderungen übernehmen' });

test('a key held down deletes one row, and Ctrl Z brings it back', async ({ page }) => {
  await twoMeals(page);
  await row(page, 'Brot').focus();
  for (let i = 0; i < 12; i++) {
    // From the second time on the browser sends a repetition.
    await page.keyboard.down('Delete');
    await page.waitForTimeout(60);
  }
  await page.keyboard.up('Delete');
  await expect(rows(page)).toHaveCount(2);
  await expect(row(page, 'Brot')).toHaveCount(0);
  await expect(toast(page, 'gelöscht')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(rows(page)).toHaveCount(3);
  await expect(toast(page, 'gelöscht')).toHaveCount(0);
});

test('an open entry follows its row while nothing is unsaved', async ({ page }) => {
  const { entry, inTable, onPage } = await apple(page);
  await entry.click(ON_NAME);
  await expect(apply(page)).toBeDisabled();
  const [table, form] = [await inTable.inputValue(), await onPage.inputValue()];
  await inTable.click();
  await inTable.fill('437');
  await page.keyboard.press('Enter');
  await expect(toast(page, 'auf 437 g geändert')).toBeVisible();
  await expect(onPage).not.toHaveValue(form);
  await expect(apply(page)).toBeDisabled();
  await expect(inTable).toHaveValue('437');
  await expect(entry).toBeFocused();
  // Taken back it follows as well.
  await page.keyboard.press('Control+z');
  await expect(inTable).toHaveValue(table);
  await expect(onPage).toHaveValue(form);
  await expect(apply(page)).toBeDisabled();
  await expect(question(page)).toHaveCount(0);
});

test('unsaved input beside the table is asked about before its row changes', async ({ page }) => {
  const { entry, inTable, onPage } = await apple(page);
  await entry.click(ON_NAME);
  await expect(apply(page)).toBeDisabled();
  const before = await inTable.inputValue();
  await onPage.fill('7');
  await expect(apply(page)).toBeEnabled();
  const change = async () => {
    await inTable.click();
    await inTable.fill('437');
    await page.keyboard.press('Enter');
  };
  await change();
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(inTable).toHaveValue(before);
  await expect(onPage).toHaveValue('7');
  await change();
  await question(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(toast(page, 'auf 437 g geändert')).toBeVisible();
  await expect(inTable).toHaveValue('437');
  await expect(onPage).not.toHaveValue('7');
  await expect(apply(page)).toBeDisabled();
});

test('unsaved input is asked about before its row is moved or deleted', async ({ page }) => {
  await twoMeals(page);
  await row(page, 'Brot').click(ON_NAME);
  const kcal = panel(page).getByLabel('Kalorien');
  await kcal.fill('250');
  // Another row is none of its business.
  await drag(page, row(page, 'Salat'), row(page, 'Suppe'));
  await expect(mealOf(page, 'Suppe')).toContainText('Salat');
  const swipe = async () => {
    const box = (await row(page, 'Brot').boundingBox())!;
    await page.mouse.move(box.x + 250, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await row(page, 'Brot').getByRole('button', { name: '„Brot“ löschen' }).click();
  };
  const ways: [string, () => Promise<unknown>][] = [
    ['dragging', () => drag(page, row(page, 'Brot'), row(page, 'Suppe'))],
    ['the key', () => row(page, 'Brot').press('Delete')],
    ['the other key', () => row(page, 'Brot').press('Backspace')],
    ['swiping', swipe],
    [
      'the menu of the meal',
      async () => {
        await mealOf(page, 'Brot')
          .getByRole('button', { name: /^Aktionen für/ })
          .click();
        await page.getByRole('menuitem', { name: 'Mahlzeit löschen' }).click();
      },
    ],
  ];
  for (const [name, act] of ways) {
    await act();
    await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(question(page), name).toHaveCount(0);
    await expect(kcal, name).toHaveValue('250');
    await expect(rows(page), name).toHaveCount(3);
    await expect(mealOf(page, 'Brot'), name).not.toContainText('Suppe');
  }
  await swipe();
  await question(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(row(page, 'Brot')).toHaveCount(0);
  await undo(page, '„Brot“ gelöscht').click();
  await expect(row(page, 'Brot')).toContainText('200');
});

test('Backspace beside the table deletes nothing, Delete the open entry', async ({ page }) => {
  await twoMeals(page);
  await row(page, 'Brot').click(ON_NAME);
  await expect(panel(page)).toBeVisible();
  await page.getByRole('heading', { level: 1, name: 'Tagebuch' }).click();
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
  await expect(rows(page)).toHaveCount(3);
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(row(page, 'Brot')).toHaveCount(0);
  await expect(panel(page)).toHaveCount(0);
});

test('a dialog of the day stays with what was typed when the day changes its place', async ({ page }) => {
  await openDiary(page, null);
  await page
    .getByRole('main')
    .or(page.locator('[data-side-panel]'))
    .getByRole('button', { name: 'Eintragen', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  const kg = dialog.locator('input[inputmode="decimal"]').first();
  await kg.fill('81,3');
  for (const width of [1150, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // The day has moved below the dialog.
    await expect(page.locator('[data-side-panel]').getByLabel('Notiz')).toHaveCount(width < 1280 ? 0 : 1);
    await expect(page.getByLabel('Notiz')).toHaveCount(1);
    await expect(kg).toHaveValue('81,3');
  }
  await dialog.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-side-panel]')).toContainText('81,3');
});

test('an amount and a name being typed are saved by the browser back, not after Esc', async ({ page }) => {
  const { inTable } = await apple(page);
  const away = async () => {
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === '/overview');
    await page.goForward();
    await expect(inTable).toBeVisible();
  };
  await inTable.click();
  await inTable.fill('437');
  await away();
  await expect(inTable).toHaveValue('437');
  await inTable.click();
  await inTable.fill('512');
  await page.keyboard.press('Escape');
  await away();
  await expect(inTable).toHaveValue('437');

  const meal = meals(page).first();
  const rename = async (name: string) => {
    await meal.getByRole('button', { name: /^Aktionen für/ }).click();
    await page.getByRole('menuitem', { name: 'Umbenennen' }).click();
    await page.getByLabel('Name der Mahlzeit').fill(name);
  };
  await rename('Vesper');
  await away();
  await expect(meal).toContainText('Vesper');
  await rename('Imbiss');
  await page.keyboard.press('Escape');
  await away();
  await expect(meal).toContainText('Vesper');
});

test('the page of a group asks before its row moves, shows it as stored then and asks again', async ({
  page,
}) => {
  await twoMeals(page);
  await mealOf(page, 'Brot')
    .getByRole('button', { name: /^Aktionen für/ })
    .click();
  await page.getByRole('menuitem', { name: 'Als Meal speichern' }).click();
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await dialog.getByRole('textbox').fill('Zwergenmahl');
  await dialog.getByRole('button', { name: 'Meal speichern' }).click();
  await page.getByRole('button', { name: 'Essen eintragen' }).click();
  await panel(page).getByRole('link', { name: 'Suchen' }).click();
  await panel(page).getByLabel('Lebensmittel suchen').fill('Zwergenmahl');
  await panel(page)
    .getByRole('link', { name: /Zwergenmahl/ })
    .first()
    .click();
  await panel(page).getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(panel(page)).toHaveCount(0);
  const group = row(page, 'Zwergenmahl');
  const rename = async (name: string) => {
    await panel(page)
      .getByRole('button', { name: /, Name ändern$/ })
      .last()
      .click();
    const naming = page.getByRole('dialog', { name: 'Umbenennen' });
    await naming.getByRole('textbox').fill(name);
    await naming.getByRole('button', { name: 'Übernehmen' }).click();
    await expect(naming).toHaveCount(0);
    await expect(apply(page)).toBeEnabled();
  };
  await group.click(ON_NAME);
  await rename('Imbiss');
  const from = (await group.locator('xpath=ancestor::tbody').getAttribute('data-meal'))!;
  const other = meals(page)
    .and(page.locator(`:not([data-meal="${from}"])`))
    .first();
  const move = () => drag(page, group, other.locator('tr[data-pick]').first());
  await move();
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(other).not.toContainText('Zwergenmahl');
  await expect(panel(page)).toContainText('Imbiss');
  await move();
  await question(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page.locator(`[data-meal="${from}"]`)).not.toContainText('Zwergenmahl');
  await expect(panel(page)).toContainText('Zwergenmahl');
  await expect(panel(page)).not.toContainText('Imbiss');
  await expect(apply(page)).toBeDisabled();
  await rename('Vesper');
  await page.keyboard.press('Escape');
  await expect(question(page)).toBeVisible();
});

const suggestion = (page: Page, name: string) =>
  page.locator('tr[data-suggestion]').filter({ hasText: name });
const logButton = (page: Page, name: string) =>
  suggestion(page, name).getByRole('button', { name: `„${name}“ eintragen` });
const sumRow = (page: Page) => page.getByRole('row', { name: /^Summe/ });

/** Quick dishes of one item each, planned for a day `offset` days from today; a note without a food. */
async function plan(page: Page, list: { name: string; offset: number; slot: number; note?: boolean }[]) {
  const records = await Promise.all(
    list.map(async ({ name, offset, slot, note }, n) => ({
      table: 'planEntries',
      data: {
        ...{
          id: `e2e-suggest-${n}`,
          updatedAt: Date.now(),
          deleted: false,
          date: await appDay(page, offset),
        },
        ...{
          slot,
          mealName: null,
          mealId: null,
          name,
          portions: 1,
          position: 1024 * (n + 1),
          loggedAt: null,
        },
        items: note
          ? null
          : [
              {
                ...{ foodId: null, source: 'custom', name, brand: null, grams: 100, quantity: 100 },
                ...{ portionLabel: null, portionGrams: null, per100: { ENERCC: 100 * (n + 1) } },
                nutrients: { ENERCC: 100 * (n + 1) },
              },
            ],
      },
    })),
  );
  const res = await page.request.post('/api/sync/push', { data: { records } });
  expect(((await res.json()) as { rejected: unknown[] }).rejected).toEqual([]);
}

test('what is planned is suggested in its meal, logged once and taken back', async ({ page }) => {
  await deskAccount(page, null);
  await page.goto('/overview');
  await plan(page, [
    { name: 'Porridge', offset: 0, slot: 1 },
    { name: 'Eintopf', offset: 0, slot: 1 },
    { name: 'Bei Oma', offset: 0, slot: 2, note: true },
  ]);
  await page.goto('/');
  await expect(suggestion(page, 'Porridge')).toBeVisible({ timeout: 30_000 });
  await expect(rows(page)).toHaveCount(0);
  await expect(sumRow(page).locator('td').first()).toHaveText('0');
  await expect(suggestion(page, 'Bei Oma').getByRole('button', { name: /eintragen/ })).toHaveCount(0);

  // A double click logs one, not also the one that moved under the pointer.
  await logButton(page, 'Porridge').dblclick();
  await expect(row(page, 'Porridge')).toBeVisible();
  await expect(suggestion(page, 'Porridge')).toHaveCount(0);
  await expect(suggestion(page, 'Eintopf')).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(sumRow(page).locator('td').first()).toHaveText('100');

  // Ctrl A and Delete on the entries leave the plan; the deleted dish is suggested again.
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(rows(page)).toHaveCount(0);
  await expect(suggestion(page, 'Porridge')).toBeVisible();
  await expect(suggestion(page, 'Eintopf')).toBeVisible();
  await undo(page, /gelöscht/).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(suggestion(page, 'Porridge')).toHaveCount(0);

  // Delete on a suggestion takes it out of the plan and leaves the marked entry.
  await page.keyboard.press('Control+a');
  await suggestion(page, 'Eintopf')
    .getByRole('button', { name: /entfernen/ })
    .focus();
  await page.keyboard.press('Delete');
  await expect(suggestion(page, 'Eintopf')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await undo(page, '„Eintopf“ gelöscht').click();
  await expect(suggestion(page, 'Eintopf')).toBeVisible();

  await page
    .getByRole('button', { name: /^Aktionen/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Geplantes eintragen' }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(suggestion(page, 'Bei Oma')).toBeVisible();
  // Until the menu has faded out it still holds the keys.
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(rows(page)).toHaveCount(1);
  await expect(suggestion(page, 'Eintopf')).toBeVisible();
});

test("yesterday's plan can still be logged, a coming day only shows its own", async ({ page }) => {
  await deskAccount(page, null);
  await page.goto('/overview');
  await plan(page, [
    { name: 'Vergessen', offset: -1, slot: 2 },
    { name: 'Morgen', offset: 1, slot: 0 },
  ]);
  await page.goto(`/?date=${await appDay(page, -1)}`);
  await logButton(page, 'Vergessen').click({ timeout: 30_000 });
  await expect(row(page, 'Vergessen')).toBeVisible();
  await expect(sumRow(page).locator('td').first()).toHaveText('100');

  await page.goto(`/?date=${await appDay(page, 1)}`);
  await expect(suggestion(page, 'Morgen')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /“ eintragen$/ })).toHaveCount(0);

  await navLink(page, 'Übersicht').click();
  const tile = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Nächste Tage/ }) });
  await expect(tile).toContainText('Morgen');
});

test('a paste right after the copy takes what was just copied', async ({ page }) => {
  await twoMeals(page);
  await row(page, 'Brot').click(ON_NAME);
  await page.keyboard.press('Control+c');
  await expect(toast(page, 'kopiert')).toBeVisible();
  await row(page, 'Suppe').click(ON_NAME);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(row(page, 'Suppe')).toHaveCount(2);
  await expect(row(page, 'Brot')).toHaveCount(1);
});

test('"Zuletzt" under the trainings is dragged with the mouse, letting go logs nothing', async ({ page }) => {
  await deskAccount(page, null);
  const sports = ['running', 'cycling', 'swimming', 'hiking', 'rowing', 'yoga'];
  const date = await appDay(page, -2);
  const records = sports.map((typeKey, i) => ({
    table: 'exerciseEntries',
    data: {
      ...{ id: `e2e-drag-${i}`, updatedAt: Date.now() - 1000, deleted: false, date, typeKey },
      ...{ name: `Sportart ${i}`, minutes: 30, intensity: 'moderate', met: 5, weightKg: 75, kcal: 150 },
      loggedAt: Date.now() - 2 * 86_400_000 + i,
    },
  }));
  const res = await page.request.post('/api/sync/push', { data: { records } });
  expect(((await res.json()) as { rejected: unknown[] }).rejected).toEqual([]);
  await page.goto('/overview');
  await navLink(page, 'Tagebuch').click();
  const list = page.getByRole('list', { name: 'Zuletzt und häufig eingetragene Trainings' });
  await expect(list.getByRole('button')).toHaveCount(sports.length, { timeout: 30_000 });
  await list.scrollIntoViewIfNeeded();
  const left = () => list.evaluate((el) => el.scrollLeft);
  const box = (await list.boundingBox())!;
  const y = box.y + box.height / 2;
  const pull = async (from: number, to: number) => {
    await page.mouse.move(box.x + from, y);
    await page.mouse.down();
    await page.mouse.move(box.x + to, y, { steps: 6 });
    await page.mouse.up();
  };
  await pull(200, 60);
  expect(await left()).toBe(140);
  await pull(60, 110);
  expect(await left()).toBe(90);
  // Nothing was logged on the way; a plain click still logs.
  await expect(toast(page, 'eingetragen')).toHaveCount(0);
  await page.mouse.click(box.x + 100, y);
  await expect(toast(page, 'eingetragen')).toBeVisible();
});
