import { expect, test, type Page } from '@playwright/test';

/*
 * The target diary meal is chosen before the pages that log (plan
 * `2026-12-zwischenablage-pins-zielmahlzeit.md`, F): `HeaderMealPicker` at the right end of the head of the
 * camera page, the food search and the AI review. The food page and "Meal eintragen" log into the meal the
 * search carried on; their footers read "Eintragen". Everything by touch (iPhone projects).
 */

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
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

/** Picks another diary meal of the day in the header. */
async function pick(page: Page, name: string) {
  await picker(page).tap();
  await page.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).tap();
  await expect(picker(page)).toContainText(name);
}

/** The "+" of a diary meal, then "Suchen" on the camera page. */
async function searchFrom(page: Page, meal: string) {
  await page.goto('/');
  await page.getByRole('link', { name: `Essen zu ${meal} eintragen` }).tap();
  await expect(page).toHaveURL(/\/photo\?/);
  await expect(picker(page)).toContainText(meal);
  await page.getByRole('link', { name: 'Suchen' }).tap();
  await expect(page).toHaveURL(/\/add\?/);
  await expect(page.getByRole('heading', { level: 1, name: 'Suchen' })).toBeVisible();
  // Coming from the "+" of a meal the search's picker shows that meal.
  await expect(picker(page)).toContainText(meal);
  await expectPickerAtHeadEnd(page);
}

test('the search picks the diary meal: a food and a saved meal land there', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 2, 'Suppe', '200');
  // A saved meal "Bowl" from the breakfast.
  await page.goto('/');
  await page.getByRole('link', { name: /^Frühstück/ }).tap();
  await page.getByRole('button', { name: 'Aktionen für Frühstück' }).tap();
  await page.getByRole('menuitem', { name: 'Als Meal speichern' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Als Meal speichern' });
  await dialog.getByLabel('Name').fill('Bowl');
  await dialog.getByRole('button', { name: 'Meal speichern' }).tap();
  await expect(page.getByText('„Bowl“ gespeichert')).toBeVisible();

  // A food: from the "+" of dinner, breakfast picked on the search.
  await searchFrom(page, 'Abendessen');
  await pick(page, 'Frühstück');
  await expect(page).toHaveURL(/meal=0/);
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  const oats = page.getByRole('link', { name: /^Hafer Flocken BLS/ });
  await expect(oats).toHaveAttribute('href', /meal=0/);
  await oats.tap();
  await expect(page).toHaveURL(/\/food\/.*meal=0/);
  // The food page has no picker and no "Mahlzeit" field; its footer only says "Eintragen".
  await expect(picker(page)).toHaveCount(0);
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Frühstück').getByText('Hafer Flocken', { exact: true })).toBeVisible();
  await expect(mealCard(page, 'Abendessen').getByText('Hafer Flocken', { exact: true })).toHaveCount(0);

  // A saved meal: the same way, "Meal eintragen" logs into the picked meal.
  await searchFrom(page, 'Abendessen');
  await pick(page, 'Frühstück');
  await page.getByRole('tab', { name: 'Eigene' }).tap();
  await page.getByRole('link', { name: /Bowl/ }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Bowl' })).toBeVisible();
  await expect(picker(page)).toHaveCount(0);
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  // A meal of one ingredient is logged as that entry: breakfast has its yoghurt twice now.
  await expect(mealCard(page, 'Frühstück').getByRole('link', { name: /^Joghurt/ })).toHaveCount(2);
  await expect(mealCard(page, 'Abendessen').getByRole('link', { name: /^Joghurt/ })).toHaveCount(0);

  // Without a pick, the "+" of dinner logs into dinner.
  await searchFrom(page, 'Abendessen');
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  // Logged once already: the row now carries "1× eingetragen".
  await page
    .getByRole('link', { name: /^Hafer Flocken\b/ })
    .first()
    .tap();
  await expect(page).toHaveURL(/\/food\/.*meal=2/);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Abendessen').getByText('Hafer Flocken', { exact: true })).toBeVisible();
});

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
  await page.getByRole('link', { name: 'Essen zu Abendessen eintragen' }).tap();
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByRole('button', { name: 'Analysieren' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Ergebnis prüfen' })).toBeVisible();
  // [↻] [save] [picker]: the picker last, with the meal of the "+".
  await expect(picker(page)).toContainText('Abendessen');
  await expectPickerAtHeadEnd(page);
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await pick(page, 'Frühstück');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page.getByText('„Reis mit Hähnchen“ eingetragen')).toBeVisible();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(mealCard(page, 'Frühstück').getByText('Reis mit Hähnchen', { exact: true })).toBeVisible();
  await expect(mealCard(page, 'Abendessen').getByText('Reis mit Hähnchen', { exact: true })).toHaveCount(0);
});
