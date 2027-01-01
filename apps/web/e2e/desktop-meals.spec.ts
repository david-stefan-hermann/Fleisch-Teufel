import { expect, test, type Locator, type Page } from '@playwright/test';
import { deskAccount, navLink, toast } from './deskAccount';

/** Meals on a computer: the table, the app's editor beside it, and that nothing typed or deleted gets lost. */

const item = (name: string, grams: number, kcal: number, protein: number) => ({
  foodId: null,
  source: 'quick',
  name,
  brand: null,
  grams,
  portionLabel: 'g',
  portionGrams: 1,
  quantity: grams,
  per100: { ENERCC: (kcal * 100) / grams, PROT625: (protein * 100) / grams },
  nutrients: { ENERCC: kcal, PROT625: protein },
});
const meal = (id: string, name: string, kcal: number, updatedAt = Date.now()) => ({
  table: 'meals',
  data: {
    id,
    updatedAt,
    deleted: false,
    name,
    items: [item('Haferflocken', 80, kcal - 100, 10), item('Milch', 200, 100, 7)],
    photoId: null,
    cookedGrams: null,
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

const panel = (page: Page) => page.locator('[data-phone]');
const rows = (page: Page) => page.locator('tr[data-pick]');
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const title = (page: Page, name: string) =>
  page.getByRole('button', { name: `${name}, Name ändern`, exact: true });
const question = (page: Page) => page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
/** Until the question has faded out it still lies over the page. */
async function keepEditing(page: Page) {
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(question(page)).toHaveCount(0);
}
const undo = (page: Page, text: string | RegExp) =>
  toast(page, text).getByRole('button', { name: 'Rückgängig' });
/** On the name, where no button lies. */
const ON_NAME = { position: { x: 60, y: 15 } };

async function openMeals(
  page: Page,
  names: [string, number][] = [
    ['Bowl', 500],
    ['Auflauf', 700],
    ['Curry', 600],
  ],
) {
  await deskAccount(page, null);
  await push(
    page,
    names.map(([name, kcal]) => meal(`m-${name}`, name, kcal)),
  );
  await page.goto('/overview');
  await navLink(page, 'Meals').click();
  await expect(rows(page)).toHaveCount(names.length, { timeout: 30_000 });
}

/** Syncs until what another device wrote shows. */
async function syncUntil(page: Page, shows: Locator) {
  await expect(async () => {
    await page.getByRole('button', { name: /^(Synchron|Gesichert)/ }).click();
    await expect(shows).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
}

/** A change that is not saved: another name. */
async function rename(page: Page, from: string, to: string) {
  await title(page, from).click();
  const dialog = page.getByRole('dialog', { name: 'Umbenennen' });
  await dialog.getByRole('textbox').fill(to);
  await dialog.getByRole('textbox').press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(title(page, to)).toBeVisible();
}

test('the table with the editor beside it: pinned first, values per chosen amount, search', async ({
  page,
}) => {
  await openMeals(page);
  // The editor is never empty, and follows the clicked row.
  await expect(panel(page)).toBeVisible();
  await row(page, 'Curry').click(ON_NAME);
  await expect(title(page, 'Curry')).toBeVisible();
  await expect(row(page, 'Curry')).toHaveAttribute('aria-selected', 'true');
  await expect(row(page, 'Bowl')).toContainText('500');
  await page.getByRole('radio', { name: '100 g' }).click();
  await expect(row(page, 'Bowl')).toContainText('179');
  await page.getByRole('radio', { name: 'Portion' }).click();

  await panel(page)
    .getByRole('button', { name: /^Aktionen für/ })
    .click();
  await page.getByRole('menuitem', { name: 'Anpinnen' }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(rows(page).first()).toContainText('Curry');

  await page.getByLabel('Meals suchen').fill('aufl');
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole('heading', { name: '1 von 3 Meals' })).toBeVisible();
  await page.getByLabel('Meals suchen').fill('milch');
  await expect(rows(page)).toHaveCount(3);
});

test('"Planen für" puts the marked meals into the week plan, undo takes them out', async ({ page }) => {
  await openMeals(page);
  await row(page, 'Bowl').click(ON_NAME);
  await row(page, 'Curry').click({ ...ON_NAME, modifiers: ['Control'] });
  await page.getByRole('button', { name: 'Aktionen für Meals' }).click();
  // The seven days, today first.
  const days = page.getByRole('menuitem', { name: /^\p{L}{2}\.? \d+\.\d+\.$/u });
  await expect(days).toHaveCount(7);
  await days.first().click();
  await expect(toast(page, /^2 Einträge geplant/)).toBeVisible();
  // The marks are gone; Bowl stays the one beside the list.
  await expect(row(page, 'Curry')).toHaveAttribute('aria-selected', 'false');
  await navLink(page, 'Wochenplan').click();
  const cards = page.locator('[data-plan]');
  await expect(cards).toHaveCount(2);
  await undo(page, /^2 Einträge geplant/).click();
  await expect(cards).toHaveCount(0);
});

test('unsaved changes are asked about before another meal, another page and the back button', async ({
  page,
}) => {
  await openMeals(page);
  await row(page, 'Bowl').click(ON_NAME);
  await rename(page, 'Bowl', 'Bowl neu');

  await row(page, 'Curry').click(ON_NAME);
  await keepEditing(page);
  await expect(title(page, 'Bowl neu')).toBeVisible();

  await navLink(page, 'Tagebuch').click();
  await keepEditing(page);
  await expect(page).toHaveURL((url) => url.pathname === '/meals');
  await expect(title(page, 'Bowl neu')).toBeVisible();

  await page.goBack();
  await keepEditing(page);
  await expect(page).toHaveURL((url) => url.pathname === '/meals');
  await expect(title(page, 'Bowl neu')).toBeVisible();

  // Also while an ingredient is searched.
  await panel(page).getByRole('button', { name: 'Zutat hinzufügen' }).click();
  await expect(panel(page).getByRole('searchbox')).toBeVisible();
  await row(page, 'Curry').click(ON_NAME);
  await question(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(title(page, 'Curry')).toBeVisible();
  await expect(row(page, 'Bowl neu')).toBeVisible();
});

test('another width keeps what is unsaved, in a window and back beside the table', async ({ page }) => {
  await openMeals(page);
  await row(page, 'Bowl').click(ON_NAME);
  await rename(page, 'Bowl', 'Bowl neu');

  await page.setViewportSize({ width: 1100, height: 900 });
  const window = page.getByRole('dialog', { name: 'Meal' });
  await expect(window.getByRole('button', { name: 'Bowl neu, Name ändern' })).toBeVisible();
  // Narrower than the desktop variant: the page waits while something is unsaved.
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(window.getByRole('button', { name: 'Bowl neu, Name ändern' })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(title(page, 'Bowl neu')).toBeVisible();

  // Under 1280 px a click opens the window; Esc asks.
  await panel(page).getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(row(page, 'Bowl neu')).toBeVisible();
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await row(page, 'Curry').click(ON_NAME);
  await expect(window).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(window).toHaveCount(0);
});

test('a change from another device meets unsaved changes with the question of the editor', async ({
  page,
}) => {
  await openMeals(page);
  await row(page, 'Bowl').click(ON_NAME);
  await rename(page, 'Bowl', 'Bowl neu');
  await push(page, [meal('m-Bowl', 'Bowl vom Handy', 800, Date.now() + 5000)]);
  await syncUntil(page, panel(page).getByRole('button', { name: 'Neu laden' }));
  await panel(page).getByRole('button', { name: 'Neu laden' }).click();
  await expect(title(page, 'Bowl vom Handy')).toBeVisible();
  // Without changes the editor just follows.
  await push(page, [meal('m-Bowl', 'Bowl zwei', 800, Date.now() + 10_000)]);
  await syncUntil(page, title(page, 'Bowl zwei'));
});

test('Delete held down deletes once, and it can be taken back', async ({ page }) => {
  await openMeals(page);
  await row(page, 'Curry').click(ON_NAME);
  await row(page, 'Curry').focus();
  await page.keyboard.down('Delete');
  await expect(rows(page)).toHaveCount(2);
  await row(page, 'Bowl').focus();
  // Still the same press: a repeat.
  await page.keyboard.down('Delete');
  await page.keyboard.down('Delete');
  await page.keyboard.up('Delete');
  await page.waitForTimeout(300);
  await expect(rows(page)).toHaveCount(2);
  await undo(page, '„Curry“ gelöscht').click();
  await expect(rows(page)).toHaveCount(3);
});

test('deleting the meal with unsaved changes, and a new meal over them, ask first', async ({ page }) => {
  await openMeals(page);
  await row(page, 'Bowl').click(ON_NAME);
  await rename(page, 'Bowl', 'Bowl neu');
  await page.getByRole('button', { name: 'Neues Meal' }).click();
  await keepEditing(page);
  await expect(question(page)).toHaveCount(0);
  await row(page, 'Bowl').focus();
  await page.keyboard.press('Delete');
  await keepEditing(page);
  await expect(question(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(3);
  await expect(title(page, 'Bowl neu')).toBeVisible();
  await row(page, 'Bowl').focus();
  await page.keyboard.press('Delete');
  await question(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(rows(page)).toHaveCount(2);
  // The editor goes on with another meal.
  await expect(panel(page).getByRole('button', { name: /, Name ändern$/ })).toBeVisible();
});

test('several meals: pin, copy, save as one, paste, delete; a new meal', async ({ page }) => {
  await openMeals(page);
  const menu = page.getByRole('button', { name: 'Aktionen für Meals' });
  const act = async (name: string | RegExp) => {
    await menu.click();
    await page.getByRole('menuitem', { name }).click();
    await expect(page.getByRole('menu')).toHaveCount(0);
  };
  const mark = async () => {
    // The chosen row is part of the selection a Ctrl click starts.
    await row(page, 'Bowl').click(ON_NAME);
    await row(page, 'Curry').click({ ...ON_NAME, modifiers: ['Control'] });
  };
  await mark();
  await expect(page.getByText('2 ausgewählt')).toBeVisible();
  await act('Auswahl anpinnen');
  await expect(toast(page, '2 Meals angepinnt')).toBeVisible();
  await expect(rows(page).nth(2)).toContainText('Auflauf');

  await page.keyboard.press('Control+a');
  await expect(page.getByText('3 ausgewählt')).toBeVisible();
  await page.keyboard.press('Escape');

  await mark();
  await expect(page.getByText('2 ausgewählt')).toBeVisible();
  await act('Auswahl kopieren');
  await act(/als neues Meal einfügen/);
  await expect(panel(page).getByRole('button', { name: 'Speichern', exact: true })).toBeEnabled();
  await panel(page).getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(rows(page)).toHaveCount(4);

  await page.keyboard.press('Escape');
  await mark();
  await act('Auswahl als Meal speichern');
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await dialog.getByRole('textbox').fill('Zusammen');
  await dialog.getByRole('button', { name: 'Meal speichern' }).click();
  await expect(row(page, 'Zusammen')).toContainText('1.100');

  await row(page, 'Auflauf').click({ ...ON_NAME, modifiers: ['Control'] });
  await row(page, 'Zusammen').click(ON_NAME);
  await act('Ausgewählte löschen');
  await expect(row(page, 'Zusammen')).toHaveCount(0);

  await page.getByRole('button', { name: 'Neues Meal' }).click();
  await expect(panel(page).getByRole('button', { name: 'Zutat hinzufügen' })).toBeVisible();
  await expect(title(page, 'Neues Meal')).toBeVisible();
});

/** The limit "kcal bis" in the folded filters. */
async function limitKcal(page: Page, kcal: string) {
  const filter = page.getByRole('button', { name: /^Filter/ });
  if ((await filter.getAttribute('aria-expanded')) === 'false') await filter.click();
  const field = page.getByRole('textbox', { name: /kcal bis/ });
  await field.fill(kcal);
  await field.press('Tab');
}

test('Ctrl A and Delete reach only what the filters leave', async ({ page }) => {
  await openMeals(page);
  await limitKcal(page, '550');
  await expect(rows(page)).toHaveCount(1);
  // The focus is on no row.
  await page.getByRole('heading', { name: '1 von 3 Meals' }).click();
  await page.keyboard.press('Control+a');
  await expect(page.getByText('1 ausgewählt')).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(toast(page, '„Bowl“ gelöscht')).toBeVisible();
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(rows(page)).toHaveCount(2);

  // A mark the filter hides is still counted, and said.
  await row(page, 'Curry').click({ ...ON_NAME, modifiers: ['Control'] });
  await limitKcal(page, '100');
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText(/^davon \d ausgeblendet$/)).toBeVisible();
});

test('a draft that was begun stands there again after a reload', async ({ page }) => {
  await openMeals(page);
  await page.getByRole('button', { name: 'Neues Meal' }).click();
  await rename(page, 'Neues Meal', 'Eintopf');
  // It is in no row yet: the ⋯ offers nothing for it.
  await page.getByRole('button', { name: 'Aktionen für Meals' }).click();
  await expect(page.getByRole('menuitem', { name: 'Alle auswählen' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Ausgewählte löschen' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.reload();
  await expect(title(page, 'Eintopf')).toBeVisible({ timeout: 30_000 });

  // Below 1280 px in its window.
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Meal' })).toBeVisible({ timeout: 30_000 });
  await expect(title(page, 'Eintopf')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await row(page, 'Curry').click(ON_NAME);
  await question(page).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(question(page)).toHaveCount(0);
  await rename(page, 'Curry', 'Curry neu');
  await page.reload();
  await expect(title(page, 'Curry neu')).toBeVisible({ timeout: 30_000 });
});

test('Ctrl V right after Ctrl C pastes what was just copied', async ({ page }) => {
  await openMeals(page);
  await row(page, 'Curry').focus();
  await page.keyboard.press('Control+c');
  await expect(toast(page, '„Curry“ kopiert')).toBeVisible();
  await row(page, 'Bowl').focus();
  await page.evaluate(() => {
    for (const key of ['c', 'v'])
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }),
      );
  });
  await expect(panel(page).getByRole('button', { name: 'Speichern', exact: true })).toBeEnabled();
  await expect(title(page, 'Bowl')).toBeVisible();
  await panel(page).getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(rows(page)).toHaveCount(4);
  await expect(row(page, 'Bowl')).toHaveCount(2);
});

test('a meal deleted on another device over unsaved changes is said', async ({ page }) => {
  await openMeals(page);
  await row(page, 'Bowl').click(ON_NAME);
  await rename(page, 'Bowl', 'Bowl neu');
  const gone = meal('m-Bowl', 'Bowl', 500, Date.now() + 5000);
  await push(page, [{ ...gone, data: { ...gone.data, deleted: true } }]);
  await syncUntil(page, toast(page, '„Bowl“ wurde auf einem anderen Gerät gelöscht'));
  await expect(rows(page)).toHaveCount(2);
  await expect(panel(page).getByRole('button', { name: /, Name ändern$/ })).toBeVisible();
});
