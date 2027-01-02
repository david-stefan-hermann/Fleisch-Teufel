import { expect, test, type Page } from '@playwright/test';
import { createAccount } from './account';
import { tapFooter } from './footer';
import { addFoodTo, pageMenuItems, pickFromPage } from './headMenu';
import { dialogsGone } from './layers';
import { nameTitle, pageTitle, saveNamed } from './rename';
import { expectQuickEntrySaved } from './quickEntry';

/*
 * The target diary meal stands in the head of every page that logs food (plan
 * `2026-12-koepfe-ein-menue.md`, H7): `HeaderMealPicker`
 * at the right end of the camera page and the food search, left of the ⋯ on the food page, "Meal eintragen",
 * the AI review, `/entry` and `/quick-add`. The food page and "Meal eintragen" start with the meal the search
 * carried on; a pick there changes where this log lands. On `/entry` and `/quick-add` "Änderungen
 * übernehmen" moves the entry into the picked meal. Everything by touch (iPhone projects).
 */

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await createAccount(page);
}

/** "Eingeben" on the camera page of an old link with only the meal's index. */
async function quickAdd(page: Page, meal: number, name: string, kcal: string) {
  await expect(async () => {
    await page.goto(`/photo?form=1&meal=${meal}`);
    await expect(page.getByLabel('Was hast du gegessen?')).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await page.getByLabel('Was hast du gegessen?').fill(name);
  await page.getByLabel('Kalorien').fill(kcal);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expectQuickEntrySaved(page);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

const mealCard = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });
const picker = (page: Page) => page.getByRole('button', { name: /^Mahlzeit: / });

/** The picker stands at the right end of the head, after the title. */
async function expectPickerAtHeadEnd(page: Page) {
  const [title, box] = [
    (await page.getByRole('heading', { level: 1 }).boundingBox())!,
    (await picker(page).boundingBox())!,
  ];
  expect(box.x).toBeGreaterThan(title.x + title.width - 1);
  expect(box.x + box.width).toBeGreaterThan(page.viewportSize()!.width - 20);
}

/** The picker stands directly left of the head's ⋯. */
async function expectPickerBeforeMenu(page: Page) {
  const menu = page.getByRole('banner').getByRole('button', { name: /^Aktionen für / });
  const [box, dots] = [(await picker(page).boundingBox())!, (await menu.boundingBox())!];
  expect(box.x + box.width).toBeLessThanOrEqual(dots.x + 1);
  expect(dots.x + dots.width).toBeGreaterThan(page.viewportSize()!.width - 20);
}

/** Picks another diary meal of the day in the header. */
async function pick(page: Page, name: string) {
  await picker(page).tap();
  await page.getByRole('menuitemcheckbox', { name: new RegExp(`^${name}`) }).tap();
  await expect(picker(page)).toContainText(name);
}

/** "Essen eintragen" of a diary meal's ⋯, then "Suchen" on the camera page. */
async function searchFrom(page: Page, meal: string) {
  await page.goto('/');
  await addFoodTo(page, meal, { how: 'tap' });
  await expect(page).toHaveURL(/\/photo\?/);
  await expect(picker(page)).toContainText(meal);
  await page.getByRole('link', { name: 'Suchen' }).tap();
  await expect(page).toHaveURL(/\/add\?/);
  await expect(page.getByRole('heading', { level: 1, name: 'Suchen' })).toBeVisible();
  // Coming from a meal's "Essen eintragen" the search's picker shows that meal.
  await expect(picker(page)).toContainText(meal);
  await expectPickerAtHeadEnd(page);
}

/** A food logged into breakfast before: its row in the search then carries "1× eingetragen". */
async function logOats(page: Page) {
  await page.goto('/add?meal=0');
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await expect(page).toHaveURL(/[?&]q=haferflocken(&|$)/);
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).tap();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Frühstück').getByText('Hafer Flocken', { exact: true })).toBeVisible();
}

/** Saves the breakfast as an own meal. */
async function saveBreakfastAs(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('link', { name: /^Frühstück/ }).tap();
  await page.getByRole('button', { name: 'Aktionen für Frühstück' }).tap();
  await page.getByRole('menuitem', { name: 'Als Meal speichern' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Meal speichern' }).tap();
  await expect(page.getByText(`„${name}“ gespeichert`)).toBeVisible();
}

test('the search picks the diary meal: a food lands there', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 2, 'Suppe', '200');

  // From dinner's "Essen eintragen", breakfast picked on the search.
  await searchFrom(page, 'Abendessen');
  await pick(page, 'Frühstück');
  await expect(page).toHaveURL(/meal=0/);
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await expect(page).toHaveURL(/[?&]q=haferflocken(&|$)/);
  const oats = page.getByRole('link', { name: /^Hafer Flocken BLS/ });
  await expect(oats).toHaveAttribute('href', /meal=0/);
  await oats.tap();
  await expect(page).toHaveURL(/\/food\/.*meal=0/);
  // The food page shows the picked meal left of its ⋯; no "Mahlzeit" field, the footer only says "Eintragen".
  await expect(picker(page)).toContainText('Frühstück');
  await expectPickerBeforeMenu(page);
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Frühstück').getByText('Hafer Flocken', { exact: true })).toBeVisible();
  await expect(mealCard(page, 'Abendessen').getByText('Hafer Flocken', { exact: true })).toHaveCount(0);
});

test('the search picks the diary meal: a saved meal lands there', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 2, 'Suppe', '200');
  await saveBreakfastAs(page, 'Bowl');

  // The same way as a food: "Meal eintragen" logs into the picked meal.
  await searchFrom(page, 'Abendessen');
  await pick(page, 'Frühstück');
  await page.getByRole('tab', { name: 'Eigene' }).tap();
  await page.getByRole('link', { name: /Bowl/ }).tap();
  await expect(pageTitle(page, 'Bowl')).toBeVisible();
  await expect(picker(page)).toContainText('Frühstück');
  await expectPickerBeforeMenu(page);
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  // A meal of one ingredient is a group of one: breakfast has "Bowl" now.
  await expect(mealCard(page, 'Frühstück').getByRole('button', { name: '1 Zutat von Bowl' })).toBeVisible();
  await expect(mealCard(page, 'Abendessen').getByRole('link', { name: /Bowl/ })).toHaveCount(0);
});

test('a saved meal changed while logging: only the entry has it, leaving asks, opened again it is whole', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 0, 'Honig', '60');
  await saveBreakfastAs(page, 'Bowl');
  const openBowl = async () => {
    await page.goto('/add?meal=2&tab=mine');
    await page.getByRole('link', { name: /Bowl/ }).tap();
    await expect(pageTitle(page, 'Bowl')).toBeVisible();
  };
  const trash = (name: string) => page.getByRole('button', { name: `${name} entfernen` });
  const ask = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });

  // A look and another portion are no change: going back asks nothing.
  await openBowl();
  await page.getByRole('button', { name: /^50\s%$/ }).tap();
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(page).toHaveURL(/\/add\?/);
  await expect(ask).toHaveCount(0);

  // An ingredient less, one more through the search, which leads back here with both changes.
  await openBowl();
  await trash('Honig').tap();
  await expect(trash('Honig')).toHaveCount(0);
  const logUrl = page.url();
  await page.getByRole('button', { name: 'Zutat hinzufügen' }).tap();
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).tap();
  await page.getByLabel('Menge', { exact: true }).fill('50');
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
  await expect(page).toHaveURL(logUrl);
  await expect(trash('Hafer Flocken')).toBeVisible();
  await expect(trash('Joghurt')).toBeVisible();
  await expect(trash('Honig')).toHaveCount(0);
  // They survive a reload and another diary meal.
  await page.reload();
  await expect(trash('Hafer Flocken')).toBeVisible();
  await pick(page, 'Frühstück');
  await expect(trash('Hafer Flocken')).toBeVisible();
  await expect(ask).toHaveCount(0);

  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(ask).toContainText('Du hast Bowl für diesen Eintrag geändert.');
  await ask.getByRole('button', { name: 'Weiter bearbeiten' }).tap();
  await dialogsGone(page);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Frühstück').getByRole('button', { name: '2 Zutaten von Bowl' })).toBeVisible();

  // The own meal has its two ingredients, and opened again nothing of the last time is left.
  await openBowl();
  await expect(trash('Honig')).toBeVisible();
  await expect(trash('Hafer Flocken')).toHaveCount(0);
  await trash('Joghurt').tap();
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await ask.getByRole('button', { name: 'Verwerfen' }).tap();
  await expect(page).toHaveURL(/\/add\?/);
  await page.goto('/meals');
  await expect(page.getByRole('link', { name: /Bowl/ })).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Bowl/ })).toContainText(/2\sZutaten/);
});

/** Every photo takes this long to be read, as a big one on a phone: a tap comes before it is done. */
async function slowPhotos(page: Page, ms: number) {
  await page.addInitScript((wait) => {
    const read = window.createImageBitmap.bind(window) as (...args: unknown[]) => Promise<ImageBitmap>;
    window.createImageBitmap = async (...args: unknown[]) => {
      await new Promise((resolve) => setTimeout(resolve, wait));
      return read(...args);
    };
  }, ms);
}

test('"Eintragen" and "Speichern" right after picking a photo wait for it', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await saveBreakfastAs(page, 'Bowl');
  await slowPhotos(page, 2_000);
  const pickPhoto = () =>
    page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');

  await page.goto('/add?meal=2&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).tap();
  await expect(pageTitle(page, 'Bowl')).toBeVisible();
  await pickPhoto();
  const log = page.getByRole('button', { name: 'Eintragen', exact: true });
  await log.tap();
  await expect(log).toBeDisabled();
  await expect(log.locator('svg')).toBeVisible();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  const row = mealCard(page, 'Abendessen').getByRole('listitem').filter({ hasText: 'Bowl' }).first();
  await expect(row.locator('img')).toHaveCount(1);

  // The editor of the saved meal: nothing but the photo is changed.
  await page.goto('/meals');
  await page.getByRole('link', { name: /Bowl/ }).tap();
  await expect(pageTitle(page, 'Bowl')).toBeVisible();
  await pickPhoto();
  await tapFooter(page, 'Speichern');
  await expect(page).toHaveURL(/\/meals$/);
  await expect(page.getByRole('link', { name: /Bowl/ }).locator('img')).toHaveCount(1);
});

test('a saved training changed while logging: only the entry has it, leaving asks, opened again it is whole', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await register(page);
  /** From the search to the sport and "Hinzufügen". */
  const addSport = async (query: string, sport: RegExp) => {
    await page.getByRole('button', { name: 'Aktivität hinzufügen' }).tap();
    await page.getByLabel('Sportart suchen').fill(query);
    // The results first: a tap on a row of the list before hits nothing.
    await expect(page.getByRole('button', { name: `Eigene Sportart „${query}“ anlegen` })).toBeVisible();
    await page.getByRole('link', { name: sport }).tap();
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
  };
  await page.goto('/trainings');
  await page.getByRole('button', { name: 'Neues Training', exact: true }).tap();
  await addSport('kraft', /^Krafttraining/);
  await expect(pageTitle(page, 'Neues Training')).toBeVisible();
  await addSport('dehn', /^Dehnen/);
  await expect(pageTitle(page, 'Neues Training')).toBeVisible();
  await saveNamed(page, 'Beintag', 'Training speichern');
  await expect(page).toHaveURL(/\/trainings$/);

  const openTraining = async () => {
    await page.goto('/exercise?tab=mine');
    await page.getByRole('link', { name: /Beintag/ }).tap();
    await expect(pageTitle(page, 'Beintag')).toBeVisible();
  };
  const trash = (name: RegExp) => page.getByRole('button', { name });
  const [strength, stretch, run] = [
    /^Krafttraining.* entfernen$/,
    /^Dehnen.* entfernen$/,
    /^Laufen.* entfernen$/,
  ];
  const ask = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });

  // A look is no change: going back asks nothing.
  await openTraining();
  await expect(trash(stretch)).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(page).toHaveURL(/\/exercise\?/);
  await expect(ask).toHaveCount(0);

  // An activity less, one more through the search, which leads back here with both changes.
  await openTraining();
  await trash(stretch).tap();
  await expect(trash(stretch)).toHaveCount(0);
  const logUrl = page.url();
  await addSport('lauf', /^Laufen/);
  await expect(page).toHaveURL(logUrl);
  await expect(trash(run)).toBeVisible();
  await expect(trash(strength)).toBeVisible();
  await expect(trash(stretch)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Laufen.*Min\./ })).toHaveAttribute('aria-expanded', 'true');
  // They survive a reload.
  await page.reload();
  await expect(trash(run)).toBeVisible();
  await expect(trash(stretch)).toHaveCount(0);

  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(ask).toContainText('Du hast Beintag für diesen Eintrag geändert.');
  await ask.getByRole('button', { name: 'Weiter bearbeiten' }).tap();
  await dialogsGone(page);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await page.getByRole('link', { name: 'Beintag', exact: true }).tap();
  await expect(trash(run)).toBeVisible();
  await expect(trash(stretch)).toHaveCount(0);
  await expect.poll(() => pageMenuItems(page)).toContain('„Beintag“ aktualisieren');

  // The own training has its two activities, and opened again nothing of the last time is left.
  await openTraining();
  await expect(page.getByText('1× eingetragen')).toBeVisible();
  await expect(trash(stretch)).toBeVisible();
  await expect(trash(run)).toHaveCount(0);
  await trash(strength).tap();
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await ask.getByRole('button', { name: 'Verwerfen' }).tap();
  await expect(page).toHaveURL(/\/exercise\?/);
  await page.goto('/trainings');
  await expect(page.getByRole('link', { name: /Beintag/ })).toContainText('Kraft');
  await expect(page.getByRole('link', { name: /Beintag/ })).toContainText('Dehnen');
});

test('a food lands in the meal it came from, or in the one picked on the food page', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 2, 'Suppe', '200');
  await logOats(page);

  // Without a pick, dinner's "Essen eintragen" logs into dinner.
  await searchFrom(page, 'Abendessen');
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await expect(page).toHaveURL(/[?&]q=haferflocken(&|$)/);
  // Logged once already: the row now carries "1× eingetragen".
  await page
    .getByRole('link', { name: /^Hafer Flocken\b/ })
    .first()
    .tap();
  await expect(page).toHaveURL(/\/food\/.*meal=2/);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Abendessen').getByText('Hafer Flocken', { exact: true })).toBeVisible();

  // Picked on the food page itself: the log lands in that meal.
  await searchFrom(page, 'Abendessen');
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  // The text reaches the URL debounced: a tap on a result while that replace runs would be lost.
  await expect(page).toHaveURL(/[?&]q=haferflocken(&|$)/);
  await page
    .getByRole('link', { name: /^Hafer Flocken\b/ })
    .first()
    .tap();
  await expect(picker(page)).toContainText('Abendessen');
  await pick(page, 'Frühstück');
  await expect(page).toHaveURL(/\/food\/.*meal=0/);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  // Breakfast now has the oats twice (`logOats` and this one).
  await expect(mealCard(page, 'Frühstück').getByText('Hafer Flocken', { exact: true })).toHaveCount(2);
});

test('the picker of /entry and /quick-add moves the entry on "Änderungen übernehmen"', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 2, 'Suppe', '200');

  // A quick entry: picked dinner, it moves there on save.
  await page.goto('/');
  await mealCard(page, 'Frühstück')
    .getByRole('link', { name: /^Joghurt/ })
    .tap();
  await expect(page).toHaveURL(/\/quick-add\?/);
  await expect(picker(page)).toContainText('Frühstück');
  await expectPickerBeforeMenu(page);
  await pick(page, 'Abendessen');
  // Nothing moved before the save.
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Abendessen').getByRole('link', { name: /^Joghurt/ })).toBeVisible();
  await expect(mealCard(page, 'Frühstück').getByRole('link', { name: /^Joghurt/ })).toHaveCount(0);

  // A food entry: logged into breakfast, moved to dinner from /entry.
  await page.goto('/add?meal=0');
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await expect(page).toHaveURL(/[?&]q=haferflocken(&|$)/);
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).tap();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await mealCard(page, 'Frühstück').getByText('Hafer Flocken', { exact: true }).tap();
  await expect(page).toHaveURL(/\/entry\//);
  await expect(picker(page)).toContainText('Frühstück');
  await expectPickerBeforeMenu(page);
  await pick(page, 'Abendessen');
  await tapFooter(page, 'Änderungen übernehmen');
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Abendessen').getByText('Hafer Flocken', { exact: true })).toBeVisible();
  await expect(mealCard(page, 'Frühstück').getByText('Hafer Flocken', { exact: true })).toHaveCount(0);
});

test('leaving a changed entry asks: by the back arrow, by the browser, for a picked meal; pinning keeps the change', async ({
  page,
}) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 2, 'Suppe', '200');
  await page.goto('/');
  const question = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  const row = (name: string) => page.getByRole('link', { name: new RegExp(`^${name}`) });

  await row('Joghurt').tap();
  await page.getByLabel('Kalorien').fill('170');
  await page.getByRole('button', { name: 'Zurück', exact: true }).tap();
  await question.getByRole('button', { name: 'Weiter bearbeiten' }).tap();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(/\/quick-add\?/);
  await expect(page.getByLabel('Kalorien')).toHaveValue('170');
  await page.goBack();
  await question.getByRole('button', { name: 'Verwerfen' }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(row('Joghurt')).toContainText('150');

  // Only another meal picked: taken over from the question.
  await row('Joghurt').tap();
  await pick(page, 'Abendessen');
  await page.goBack();
  await question.getByRole('button', { name: 'Übernehmen' }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Abendessen').getByRole('link', { name: /^Joghurt/ })).toBeVisible();

  // Untouched: no question. Pinned with a change in the form: the form stays, the change is still unsaved.
  await row('Suppe').tap();
  await expect(page.getByLabel('Kalorien')).toHaveValue('200');
  await page.goBack();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await row('Suppe').tap();
  await page.getByLabel('Kalorien').fill('210');
  await pickFromPage(page, 'Anpinnen', { how: 'tap' });
  await expect(page.getByText(/angepinnt/)).toBeVisible();
  await expect(page).toHaveURL(/\/quick-add\?/);
  await expect(page.getByLabel('Kalorien')).toHaveValue('210');
  await expect(question).toHaveCount(0);
  await page.goBack();
  await question.getByRole('button', { name: 'Übernehmen' }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(row('Suppe')).toContainText('210');

  // Taken over into the pinned food's entry: its own page now, with nothing to take over.
  await row('Suppe').tap();
  await expect(page).toHaveURL(/\/entry\//);
  await expect(page.getByRole('button', { name: 'Änderungen übernehmen' })).toBeDisabled();
});

test.describe('with a mocked analysis', () => {
  // In WebKit a request of a page the service worker controls goes past `page.route`, so the mock would hold only
  // until the worker takes over.
  test.use({ serviceWorkers: 'block' });

  test('the AI review picks the diary meal in its head', async ({ page }) => {
    await register(page);
    await page.route('**/api/ai/status', (r) =>
      r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
    );
    await page.route('**/api/ai/analyze', (r) =>
      r.fulfill({
        json: {
          analysisId: '00000000-0000-7000-8000-0000000000a1',
          dishName: 'Reis mit Hähnchen',
          items: [
            {
              name: 'Reis gekocht',
              grams: 200,
              confidence: 'high',
              preparation: null,
              packaged: false,
              searchTerms: [],
              candidates: [
                {
                  food: {
                    id: 'bls:R',
                    source: 'bls',
                    sourceId: 'bls:R',
                    name: 'Reis gekocht',
                    nameEn: null,
                    brand: null,
                    group: null,
                    unit: 'g',
                    nutrients: { ENERCC: 130 },
                    portions: [],
                  },
                  score: 1,
                },
              ],
            },
          ],
          notes: null,
          model: 'claude-opus-5-5',
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.01 },
        },
      }),
    );
    await quickAdd(page, 0, 'Joghurt', '150');
    await quickAdd(page, 2, 'Suppe', '200');

    await page.goto('/');
    await addFoodTo(page, 'Abendessen', { how: 'tap' });
    await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
    await page.getByRole('button', { name: 'Analysieren' }).tap();
    await expect(nameTitle(page)).toBeVisible();
    // [picker] [⋯]: the picker left of the menu, with the meal it came from.
    await expect(picker(page)).toContainText('Abendessen');
    await expectPickerBeforeMenu(page);
    await expect(page.getByRole('combobox')).toHaveCount(0);
    await pick(page, 'Frühstück');
    await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
    await expect(page.getByText('„Reis mit Hähnchen“ eingetragen')).toBeVisible();
    await expect(page).toHaveURL(/\/(\?.*)?$/);
    await expect(mealCard(page, 'Frühstück').getByText('Reis mit Hähnchen', { exact: true })).toBeVisible();
    await expect(mealCard(page, 'Abendessen').getByText('Reis mit Hähnchen', { exact: true })).toHaveCount(0);
  });
});

test('the food page begins a new meal with an own name picked in its head', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await searchFrom(page, 'Frühstück');
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).tap();
  await expect(page).toHaveURL(/\/food\//);
  await expect(picker(page)).toContainText('Frühstück');
  // Below the day's meals the names of a new one; "Eigener Name" asks for one.
  await picker(page).tap();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Mittagessen', exact: true })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Eigener Name' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Eigener Name' });
  await dialog.getByLabel('Name').fill('Kuchen bei Oma');
  await dialog.getByRole('button', { name: 'Speichern' }).tap();
  await expect(picker(page)).toContainText('Kuchen bei Oma');
  await expect(picker(page)).toContainText('Neu');
  await expect(page).toHaveURL(/dm=new/);
  await expect(page).toHaveURL(/mn=Kuchen/);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Kuchen bei Oma').getByText('Hafer Flocken', { exact: true })).toBeVisible();
  await expect(mealCard(page, 'Frühstück').getByText('Hafer Flocken', { exact: true })).toHaveCount(0);
});

test('"Eingeben" keeps what was typed over a reload and the way back; "Entwurf löschen" empties it', async ({
  page,
}, info) => {
  await register(page);
  await page.goto('/photo?form=1&meal=0');
  const text = page.getByLabel('Was hast du gegessen?');
  const remove = page.getByRole('button', { name: 'Entwurf löschen' });
  await expect(text).toBeVisible();
  await expect(remove).toHaveCount(0);
  await text.fill('Döner mit allem');
  await page.getByLabel('Kalorien').fill('700');
  await expect(remove).toBeVisible();
  await page.goto('/');
  await page.goto('/photo?form=1&meal=1');
  await expect(text).toHaveValue('Döner mit allem');
  await expect(page.getByLabel('Kalorien')).toHaveValue('700');
  if (process.env.SHOT_DIR)
    await page.screenshot({ path: `${process.env.SHOT_DIR}/quick-draft-${info.project.name}.png` });
  await remove.tap();
  await expect(text).toHaveValue('');
  await expect(remove).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(text).toHaveValue('Döner mit allem');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expectQuickEntrySaved(page);
  await page.goto('/photo?form=1&meal=1');
  await expect(text).toHaveValue('');
});
