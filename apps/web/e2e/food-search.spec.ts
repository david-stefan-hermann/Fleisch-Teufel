import { expect, test, type Page } from '@playwright/test';
import { pageMenuItems, pickFromPage } from './headMenu';
import { nameTitle, rename, saveNamed, shownName } from './rename';
import { expectMealPage } from './mealName';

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

/** Saves the entries of a diary meal as a reusable meal: meal page, ⋯ menu, name dialog. */
async function saveDiaryMeal(page: Page, mealName: string, name: string) {
  await page.goto('/');
  await page.getByRole('link', { name: new RegExp(`^${mealName}`) }).click();
  await expectMealPage(page);
  await page.getByRole('button', { name: `Aktionen für ${mealName}` }).click();
  await page.getByRole('menuitem', { name: 'Als Meal speichern' }).click();
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Meal speichern' }).click();
  // Wait for the write to finish before any full reload (the click resolves earlier).
  await expect(page.getByText(`„${name}“ gespeichert`)).toBeVisible();
}

/**
 * Names of the search results (foods and meals), in order, once the online search has answered
 * (its products are sorted into the list).
 */
async function resultNames(page: Page): Promise<string[]> {
  const list = page.locator('main ul').first();
  const names = list.locator('a [data-row-title] .marquee-track > span');
  await expect(names.first()).toBeVisible();
  await expect(list).not.toHaveAttribute('data-online', 'loading', { timeout: 15_000 });
  return names.allTextContents();
}

test('food search: tabs as filters, used foods first, own foods with collapsible meals', async ({ page }) => {
  await register(page);
  await page.goto('/add?meal=0');

  // Tabs "Häufig" (default), "Kürzlich", "Eigene".
  await expect(page.getByRole('tab')).toHaveText(['Häufig', 'Kürzlich', 'Eigene']);
  await expect(page.getByRole('tab', { name: 'Häufig' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Noch nichts mehrfach eingetragen')).toBeVisible();

  // No header icons: the search is reached from the food page (camera) and back leads there.
  await expect(page.getByRole('link', { name: 'Barcode scannen' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Schnelleingabe' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Foto oder Barcode' })).toHaveCount(0);

  // Typing in "Häufig" or "Kürzlich" shows search results; no tab is active meanwhile.
  await page.getByLabel('Lebensmittel suchen').fill('brötchen');
  const plain = await resultNames(page);
  expect(plain.length).toBeGreaterThan(3);
  await expect(page.getByRole('tab', { selected: true })).toHaveCount(0);
  // Branded products are part of the same list; below it a line says what the online search did.
  await expect(page.getByRole('heading', { name: /Markenprodukte/ })).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: /Open Food Facts|Offline/ })).toBeVisible();

  // Log the fourth hit; searching again puts it first.
  const picked = plain[3]!;
  await page.locator('main ul').first().getByRole('link').nth(3).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page.getByText(`„${picked}“ eingetragen`)).toBeVisible();
  await page.goto('/add?meal=0');
  await page.getByLabel('Lebensmittel suchen').fill('brötchen');
  await expect.poll(async () => (await resultNames(page))[0]).toBe(picked);
  // The row says how often it was eaten and shows the logged amount with its kcal.
  const first = page.locator('main ul').first().getByRole('link').first();
  await expect(first.getByText('1× eingetragen')).toBeVisible();
  // A row without a logged amount shows "/100 g" under the kcal; this one shows the amount instead.
  await expect(first).not.toContainText('/100');

  // Tapping a tab keeps the text and searches only in that tab: it is active and carries an x.
  const field = page.getByLabel('Lebensmittel suchen');
  const word = picked.split(' ')[0]!;
  await field.fill(word);
  await expect.poll(async () => (await resultNames(page)).length).toBeGreaterThan(1);
  await page.getByRole('tab', { name: 'Kürzlich' }).click();
  await expect(field).toHaveValue(word);
  const filter = page.getByRole('tab', { name: 'Kürzlich, Filter aufheben' });
  await expect(filter).toHaveAttribute('aria-selected', 'true');
  await expect(filter.locator('svg')).toBeVisible();
  await expect(page).toHaveURL(/scope=recent/);
  // Only what was logged, with the quick "+" of the tab; no catalog, no online search.
  await expect(page.locator('main ul li')).toHaveCount(1);
  await expect(page.getByRole('link', { name: new RegExp(picked) })).toBeVisible();
  await expect(page.getByRole('button', { name: `${picked} mit gleicher Menge eintragen` })).toBeVisible();
  await expect(page.getByText(/Markenprodukte/)).toHaveCount(0);
  // Nothing in the tab: the way out searches everywhere.
  await field.fill('pizza');
  await expect(page.getByText('Nichts in „Kürzlich“ für „pizza“')).toBeVisible();
  await page.getByRole('button', { name: 'Überall suchen' }).click();
  await expect(page.getByRole('tab', { selected: true })).toHaveCount(0);
  expect((await resultNames(page)).length).toBeGreaterThan(1);
  // A tap on the active tab lifts the filter as well; the text stays.
  await field.fill(word);
  await page.getByRole('tab', { name: 'Kürzlich' }).click();
  await expect(page.locator('main ul li')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Kürzlich, Filter aufheben' }).click();
  await expect(page.getByRole('tab', { selected: true })).toHaveCount(0);
  await expect(field).toHaveValue(word);
  await expect.poll(async () => (await resultNames(page)).length).toBeGreaterThan(1);
  // Without a text the tab shows its list and the filter is gone from the URL.
  await page.getByRole('tab', { name: 'Kürzlich' }).click();
  await field.fill('');
  await expect(page.getByRole('tab', { name: 'Kürzlich', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page).not.toHaveURL(/scope=/);
  await expect(page.getByRole('link', { name: new RegExp(picked) })).toBeVisible();

  // "Eigene": saved meals as a collapsible section (open by default, remembered), then own foods.
  await page.getByRole('tab', { name: 'Eigene' }).click();
  const meals = page.getByRole('button', { name: 'Meals (0)' });
  await expect(meals).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Noch keine Meals')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Eigene Lebensmittel' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Eigenes Lebensmittel anlegen' })).toBeVisible();
  await meals.click();
  await expect(meals).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Noch keine Meals')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Meals (0)' })).toHaveAttribute('aria-expanded', 'false');
  // An unknown tab in the URL falls back to "Häufig".
  await page.goto('/add?meal=0&tab=all');
  await expect(page.getByRole('tab', { name: 'Häufig' })).toHaveAttribute('aria-selected', 'true');

  // Typing in "Eigene" filters own foods and meals only: the tab stays active, no catalog, no online search.
  await saveDiaryMeal(page, 'Frühstück', 'Sonntagsfrühstück');
  await page.goto('/add?meal=0&tab=mine');
  const search = page.getByLabel('Lebensmittel suchen');
  await expect(search).toHaveAttribute('placeholder', 'Eigene Lebensmittel und Meals suchen…');
  await search.fill('sonntagsfruhstuck');
  await expect(page.getByRole('tab', { name: 'Eigene' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('link', { name: /Sonntagsfrühstück/ })).toBeVisible();
  await expect(page.getByText(/Markenprodukte/)).toHaveCount(0);
  // Ingredients count as well: the meal contains the logged roll.
  await search.fill(picked.split(' ')[0]!);
  await expect(page.getByRole('link', { name: /Sonntagsfrühstück/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /BLS/ })).toHaveCount(0);
  await search.fill('pizza');
  await expect(page.getByText('Nichts Eigenes gefunden')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Eigenes Lebensmittel anlegen' })).toHaveAttribute(
    'href',
    /custom-food\/new\?.*name=pizza/,
  );
  await expect(page.getByText(/Markenprodukte/)).toHaveCount(0);
  // A tap on the active "Eigene" searches everything with the same text.
  await page.getByRole('tab', { name: 'Eigene, Filter aufheben' }).click();
  await expect(page.getByRole('tab', { selected: true })).toHaveCount(0);
  await expect(search).toHaveValue('pizza');
  expect((await resultNames(page)).length).toBeGreaterThan(1);

  // The main search finds saved meals too, marked as a meal, and typos get a suggestion.
  await page.goto('/add?meal=0');
  await page.getByLabel('Lebensmittel suchen').fill('sonntagsfrühstück');
  // (Open Food Facts may know products of that name too: the meal is the row that links to a meal.)
  const mealRow = page
    .locator('main ul')
    .first()
    .locator('a[href^="/meals/"]')
    .filter({ hasText: 'Sonntagsfrühstück' });
  await expect(mealRow).toHaveCount(1);
  await expect(mealRow.getByRole('img', { name: 'Meal' })).toBeVisible();
  await page.getByLabel('Lebensmittel suchen').fill('jogurt');
  await page.getByRole('button', { name: '„Joghurt“' }).click();
  await expect(page.getByLabel('Lebensmittel suchen')).toHaveValue('Joghurt');
});

test('own food: the pencil edits it, saving returns to the food page, deleting returns to the search', async ({
  page,
}) => {
  await register(page);
  await page.goto('/add?meal=0&tab=mine');
  await page.getByRole('link', { name: 'Eigenes Lebensmittel anlegen' }).click();
  await page.getByLabel('Kalorien', { exact: true }).fill('285');
  // Without a name "Speichern" asks for it, in the dialog of the title.
  await saveNamed(page, 'Omas Apfelkuchen', 'Lebensmittel speichern', 'Speichern und eintragen');
  await expect(page).toHaveURL(/\/food\//);
  const foodUrl = page.url();
  await expect(page.getByRole('heading', { level: 2, name: 'Omas Apfelkuchen' })).toBeVisible();
  // No text link: "Bearbeiten" is an item of the head's ⋯, before the pin.
  await expect(page.getByRole('main').getByRole('link', { name: 'Bearbeiten', exact: true })).toHaveCount(0);
  await expect.poll(() => pageMenuItems(page)).toEqual(['Bearbeiten', 'Anpinnen']);

  // An unsaved amount survives the way to the editor and back.
  // Without own portions the food page counts grams (100 g by default).
  await expect(page.getByLabel('Menge', { exact: true })).toHaveValue('100');
  await page.getByLabel('Menge', { exact: true }).fill('200');
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await expect(page).toHaveURL(/\/custom-food\/[^?]+\?from=food$/);
  await expect(nameTitle(page)).toBeVisible();
  expect(await shownName(page)).toBe('Omas Apfelkuchen');
  await page.getByLabel('Kalorien', { exact: true }).fill('300');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('„Omas Apfelkuchen“ gespeichert', { exact: true }).last()).toBeVisible();
  await expect(page).toHaveURL(foodUrl);
  await expect(page.getByLabel('Menge', { exact: true })).toHaveValue('200');
  await expect(page.getByRole('button', { name: /^600 kcal, Anteil/ })).toBeVisible();

  // A fresh visit of the same food starts with the defaults again.
  await page.goto('/add?meal=0&tab=mine');
  await page.getByRole('link', { name: /Omas Apfelkuchen/ }).click();
  await expect(page.getByLabel('Menge', { exact: true })).toHaveValue('100');

  // Leaving the editor with a changed name asks first; "Verwerfen" keeps the old name.
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await rename(page, 'Omas Kuchen');
  await page.getByRole('button', { name: 'Zurück' }).click();
  const discard = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  await discard.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page).toHaveURL(/\/food\//);
  await expect(page.getByText('Omas Apfelkuchen').first()).toBeVisible();

  // Deleting in the editor does not land on the dead food page but on the search before it.
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await pickFromPage(page, 'Lebensmittel löschen', { how: 'tap' });
  await expect(page).toHaveURL(/\/add\?/);
  await expect(page.getByText('„Omas Apfelkuchen“ gelöscht')).toBeVisible();
});

test('own food: a new one survives a reload; for an ingredient it is saved and added', async ({ page }) => {
  await register(page);
  await page.goto('/meals');
  await page.getByRole('button', { name: 'Neues Meal' }).tap();
  await page.getByRole('button', { name: 'Zutat hinzufügen' }).tap();
  await page.getByRole('tab', { name: 'Eigene' }).tap();
  await page.getByRole('link', { name: 'Eigenes Lebensmittel anlegen' }).tap();
  await rename(page, 'Omas Teig');
  await page.getByLabel('Kalorien', { exact: true }).fill('310');
  await expect(page).toHaveURL(/\/custom-food\/(?!new)/);
  await page.reload();
  await expect.poll(() => shownName(page)).toBe('Omas Teig');
  await expect(page.getByLabel('Kalorien', { exact: true })).toHaveValue('310');
  // The target is a meal: the footer adds, it does not log.
  await page.getByRole('button', { name: 'Speichern und hinzufügen', exact: true }).tap();
  await expect(page).toHaveURL(/\/food\//);
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
  await expect(page).toHaveURL(/\/meals\//);
  await expect(page.getByText('Omas Teig').first()).toBeVisible();

  // A changed food: leaving asks, "Verwerfen" drops the draft for good.
  await page.goto('/custom-foods');
  await page.getByRole('link', { name: /Omas Teig/ }).tap();
  await page.getByLabel('Kalorien', { exact: true }).fill('320');
  await page.reload();
  await expect(page.getByLabel('Kalorien', { exact: true })).toHaveValue('320');
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await page
    .getByRole('dialog', { name: 'Änderungen verwerfen?' })
    .getByRole('button', { name: 'Verwerfen' })
    .tap();
  await expect(page).toHaveURL(/\/custom-foods$/);
  await page.getByRole('link', { name: /Omas Teig/ }).tap();
  await expect(page.getByLabel('Kalorien', { exact: true })).toHaveValue('310');
});

test('own food: kcal from the macros, ten values saved, sticky save, barcode hint', async ({ page }) => {
  await register(page);
  await page.goto('/custom-foods');
  await page.goto('/custom-food/new');
  const save = page.getByRole('button', { name: 'Speichern', exact: true });
  // The save button stays at the bottom of the screen while the form is longer than the screen.
  const viewport = page.viewportSize()!;
  const box = (await save.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  await save.click();
  await expect(page.getByText('Kalorien oder Makros angeben')).toBeVisible();

  await rename(page, 'Omas Apfelkuchen');
  await page.getByLabel('Barcode (optional)').fill('4006040123453');
  const kcal = page.getByLabel('Kalorien', { exact: true });
  await page.getByRole('textbox', { name: 'Protein' }).fill('4');
  await page.getByRole('textbox', { name: 'Kohlenhydrate' }).fill('38');
  await page.getByRole('textbox', { name: 'Fett' }).fill('13');
  await expect(kcal).toHaveValue('285');
  await page.getByRole('button', { name: 'Weitere Nährstoffe' }).click();
  await page.getByRole('textbox', { name: 'Ballaststoffe' }).fill('1,8');
  await page.getByRole('textbox', { name: 'Salz' }).fill('0,2');
  // EU formula: 4 × 4 + 38 × 4 + 13 × 9 + 1,8 × 2 = 289.
  await expect(kcal).toHaveValue('289');
  await expect(page.getByText('aus den Makros berechnet')).toBeVisible();
  await page.getByRole('button', { name: 'Alle 10 Nährstoffe' }).click();
  await expect(page.getByLabel('Natrium', { exact: true })).toHaveValue('80');
  await save.click();
  await expect(page.getByText('„Omas Apfelkuchen“ gespeichert')).toBeVisible();
  await expect(page).toHaveURL(/\/custom-foods$/);

  // On the food page the overview shows the computed kcal and all ten values.
  await page.goto('/add?meal=0&tab=mine');
  await page.getByRole('link', { name: /Omas Apfelkuchen/ }).click();
  await page.getByLabel('Menge', { exact: true }).fill('100');
  await expect(page.getByRole('button', { name: /^289 kcal, Anteil/ })).toBeVisible();

  // Reopened, the kcal are still automatic (no mode is stored); typing makes them an own input.
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await expect(page.getByText('aus den Makros berechnet')).toBeVisible();
  await page.getByLabel('Kalorien', { exact: true }).fill('300');
  await expect(page.getByText(/eigene Eingabe/)).toBeVisible();
  await page.getByRole('button', { name: 'aus Makros berechnen' }).click();
  await expect(page.getByLabel('Kalorien', { exact: true })).toHaveValue('289');

  // A second food with the same barcode gets a hint, saving still works.
  await page.goto('/custom-food/new');
  await rename(page, 'Apfelkuchen (Blech)');
  await page.getByLabel('Barcode (optional)').fill('4006040123453');
  await expect(page.getByText('Schon bei „Omas Apfelkuchen“ hinterlegt')).toBeVisible();
  await page.getByLabel('Kalorien', { exact: true }).fill('250');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('„Apfelkuchen (Blech)“ gespeichert')).toBeVisible();

  // Per portion: converted to 100 g, the portion is kept.
  await page.goto('/custom-food/new');
  await rename(page, 'Proteinriegel');
  await page.getByRole('radio', { name: 'pro Portion' }).click();
  await page.getByLabel('Portionsgröße').fill('45');
  await page.getByLabel('Kalorien', { exact: true }).fill('175');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page).toHaveURL(/\/custom-foods$/);
  await page.goto('/add?meal=0&tab=mine');
  await page.getByRole('link', { name: /Proteinriegel/ }).click();
  await expect(page.getByRole('option', { name: 'Portion (45 g)' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('= 45 g')).toBeVisible();
  await expect(page.getByRole('button', { name: /^175 kcal, Anteil/ })).toBeVisible();
  // 2 portions turned by hand, then the unit "Gramm": the number stays (2 g, round 14 D1), whatever
  // the browser scrolls after the rows of the amount wheel were swapped (this once logged the row the
  // old position landed on).
  const amount = page.getByRole('slider', { name: 'Menge Proteinriegel' });
  await amount.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByLabel('Menge', { exact: true })).toHaveValue('2');
  await page.getByRole('option', { name: 'Gramm' }).click();
  await expect(page.getByLabel('Menge', { exact: true })).toHaveValue('2');
  await page.waitForTimeout(500);
  await expect(page.getByLabel('Menge', { exact: true })).toHaveValue('2');
  await expect(amount).toHaveAttribute('aria-valuenow', '2');
  await expect(page.getByRole('button', { name: /^8 kcal, Anteil/ })).toBeVisible();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page.getByText('„Proteinriegel“ eingetragen')).toBeVisible();
  await expect(page.getByRole('link', { name: /Proteinriegel/ })).toContainText('2 g');
});

test('own food from a label photo: two photos, one call, form filled and highlighted', async ({ page }) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  let calls = 0;
  let photos = 0;
  await page.route('**/api/ai/label', (r) => {
    calls++;
    photos = (
      r
        .request()
        .postDataBuffer()
        ?.toString('latin1')
        .match(/name="image"/g) ?? []
    ).length;
    if (calls === 1) return r.fulfill({ status: 422, json: { error: 'no_label', notes: null } });
    return r.fulfill({
      json: {
        analysisId: '00000000-0000-7000-8000-00000000000a',
        name: 'Proteinriegel Schoko',
        brand: 'Bergkorn',
        barcode: '4006040123453',
        unit: 'g',
        basis: 'per100',
        servingGrams: 45,
        servingLabel: '1 Riegel',
        nutrients: {
          kcal: 389,
          kj: 1628,
          protein: 33,
          carbs: 36,
          sugar: 4.7,
          fat: 13.8,
          satFat: 7.6,
          fiber: null,
          salt: 0.4,
          sodium: null,
        },
        notes: 'Ballaststoffe nicht angegeben.',
        model: 'claude-opus-5-5',
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
      },
    });
  });

  await page.goto('/custom-food/new');
  await page.getByRole('button', { name: /^Etikett fotografieren/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Etikett fotografieren' });
  await expect(sheet.getByText('Nährwerttabelle, Name und Barcode, bis zu 5 Fotos')).toBeVisible();
  const analyze = sheet.getByRole('button', { name: /^Analysieren/ });
  await expect(analyze).toBeDisabled();
  // No camera in the test browser: the photo library is the way in (several at once).
  await sheet
    .locator('input[type=file][multiple]')
    .setInputFiles(['public/pwa-192x192.png', 'public/pwa-512x512.png']);
  await expect(sheet.getByRole('img', { name: /^Foto \d$/ })).toHaveCount(2);
  await expect(analyze).toHaveText('Analysieren (2 Fotos)');

  // Unreadable: a toast, the camera stays open with the photos.
  await analyze.click();
  await expect(
    page.getByText(
      'Das Etikett konnte nicht gelesen werden. Versuche ein schärferes Foto der Nährwerttabelle',
    ),
  ).toBeVisible();
  await expect(sheet.getByRole('img', { name: /^Foto \d$/ })).toHaveCount(2);
  // A photo can be removed again.
  await sheet.getByRole('button', { name: 'Foto 2 entfernen' }).click();
  await expect(analyze).toHaveText('Analysieren (1 Foto)');
  await analyze.click();

  // The form is filled; the AI note sits above the nutrients; saving is still up to the person.
  await expect(sheet).toHaveCount(0);
  expect(calls).toBe(2);
  expect(photos).toBe(1);
  await expect(page.getByText('Vom Etikett übernommen, bitte prüfen')).toBeVisible();
  await expect.poll(() => shownName(page)).toBe('Proteinriegel Schoko');
  await expect(page.getByLabel('Marke (optional)')).toHaveValue('Bergkorn');
  await expect(page.getByLabel('Barcode (optional)')).toHaveValue('4006040123453');
  await expect(page.getByLabel('Kalorien', { exact: true })).toHaveValue('389');
  await expect(page.getByText(/eigene Eingabe/)).toBeVisible();
  await expect(page.getByText('Ballaststoffe nicht angegeben.')).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Portionen' }).getByRole('listitem').filter({ hasText: '1 Riegel' }),
  ).toContainText('45 g');
  await expect(page.getByRole('button', { name: 'Vom Etikett neu ausfüllen' })).toBeVisible();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('„Proteinriegel Schoko“ gespeichert')).toBeVisible();

  // Scan page, unknown product with the AI available: the panel names the code and offers the label
  // camera, the empty editor and scanning on; only a tap opens the editor (code filled in, camera open).
  // Closing the camera leaves the prefilled form.
  await page.route('**/api/foods/barcode/**', (r) =>
    r.fulfill({ status: 404, json: { error: 'not_found' } }),
  );
  await page.goto('/scan?meal=0&code=4006040123460');
  await expect(page.getByText('Produkt 4006040123460 unbekannt')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Selbst anlegen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Weiter scannen' })).toBeVisible();
  await expect(page).toHaveURL(/\/scan\?/);
  await page.getByRole('button', { name: 'Etikett fotografieren' }).click();
  await expect(page.getByRole('dialog', { name: 'Etikett fotografieren' })).toBeVisible();
  await expect(page).toHaveURL(/\/custom-food\/(?!new)[^?]+\?(?!.*label=)/);
  await page.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.getByLabel('Barcode (optional)')).toHaveValue('4006040123460');

  // Without the AI the scan page keeps its panel: create the product by hand or scan on.
  await page.route('**/api/ai/status', (r) => r.fulfill({ json: { enabled: false, model: null } }));
  await page.goto('/scan?meal=0&code=4006040123460');
  await expect(page.getByText('Produkt 4006040123460 unbekannt')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Produkt anlegen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Weiter scannen' })).toBeVisible();
});

test('pinned foods and meals: first in "Häufig", own ones first in "Eigene", "Kürzlich" by recency only', async ({
  page,
}) => {
  await register(page);
  const main = page.locator('main');
  const rowTitles = () => main.locator('li a [data-row-title] .marquee-track > span').allTextContents();

  // Two own foods; the second gets pinned on its food page (the header pin).
  for (const name of ['Apfelmus selbst', 'Zwetschgenkuchen']) {
    await page.goto('/custom-foods');
    await page.getByRole('link', { name: 'Neues Lebensmittel' }).click();
    await rename(page, name);
    await page.getByLabel('Kalorien', { exact: true }).fill('200');
    await page.getByRole('button', { name: /^Speichern/ }).click();
    await expect(page).toHaveURL(/\/custom-foods$/);
  }
  await page.goto('/add?meal=0&tab=mine');
  await page.getByRole('link', { name: /Zwetschgenkuchen/ }).click();
  await pickFromPage(page, 'Anpinnen', { how: 'tap' });
  await expect(page.getByText('„Zwetschgenkuchen“ angepinnt')).toBeVisible();
  await expect.poll(() => pageMenuItems(page)).toEqual(['Bearbeiten', 'Lösen']);

  // A database food pinned too (never logged). Without the products of Open Food Facts: they come over the network,
  // and whether one stands above the database's oats depends on which of the two lists is there first.
  await page.route('**/api/foods/search?**', (r) => r.fulfill({ json: { foods: [], limited: false } }));
  await page.goto('/add?meal=0');
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  // The typed results replace the tab's list after the debounce (the pinned own food stood first before).
  await expect(main.locator('li a [data-row-title] .marquee-track > span').first()).toHaveText(
    'Hafer Flocken',
  );
  const bls = (await main.locator('li a [data-row-title] .marquee-track > span').first().textContent())!;
  await main.locator('li a').first().click();
  // A database food: no "Bearbeiten" (an Open Food Facts product offers "Werte korrigieren"), the pin last.
  await expect.poll(() => pageMenuItems(page)).toContain('Anpinnen');
  expect(await pageMenuItems(page)).not.toContain('Bearbeiten');
  await pickFromPage(page, 'Anpinnen', { how: 'tap' });
  await expect(page.getByText(`„${bls}“ angepinnt`)).toBeVisible();

  // "Häufig": both pinned (never logged, so by name), each with its mark.
  await page.goto('/add?meal=0');
  await expect.poll(rowTitles).toEqual([bls, 'Zwetschgenkuchen'].sort((a, b) => a.localeCompare(b, 'de')));
  await expect(main.locator('[data-pin-mark]')).toHaveCount(2);

  // "Eigene": the pinned own food first, the database food does not join.
  await page.getByRole('tab', { name: 'Eigene' }).click();
  const own = main
    .getByRole('list', { name: 'Eigene Lebensmittel' })
    .locator('li a [data-row-title] .marquee-track > span');
  await expect(own).toHaveText(['Zwetschgenkuchen', 'Apfelmus selbst']);
  await expect(main.getByText(bls)).toHaveCount(0);

  // "Kürzlich": purely by the last logging; log the unpinned food, it stands alone there.
  await page.getByRole('link', { name: /Apfelmus selbst/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  // Stored before the full page load.
  await expect(page.getByText('„Apfelmus selbst“ eingetragen')).toBeVisible();
  await page.goto('/add?meal=0&tab=recent');
  await expect.poll(rowTitles).toEqual(['Apfelmus selbst']);

  // Renamed after it was logged: the row says the new name, its entry in the diary keeps the old one.
  await page.goto('/custom-foods');
  await page.getByRole('link', { name: /Apfelmus selbst/ }).click();
  await rename(page, 'Apfelmark');
  await page.getByRole('button', { name: /^Speichern/ }).click();
  await expect(page).toHaveURL(/\/custom-foods/);
  await page.goto('/add?meal=0&tab=recent');
  await expect.poll(rowTitles).toEqual(['Apfelmark']);
  await page.goto('/');
  await expect(page.getByText('Apfelmus selbst').first()).toBeVisible();
});
