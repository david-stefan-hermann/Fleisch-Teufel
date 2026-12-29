import { expect, test, type Page } from '@playwright/test';
import { shiftDay } from './days';
import { pageMenuItems, pasteInto, pickFromPage } from './headMenu';
import { nameTitle, pageTitle, rename, saveNamed } from './rename';
import { expectQuickEntrySaved } from './quickEntry';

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

async function quickAdd(page: Page, meal: number, name: string, kcal: string) {
  // "Eingeben" on the food page: a text and calories make a quick entry named after the text.
  await page.goto(`/photo?form=1&meal=${meal}`);
  await page.getByLabel('Was hast du gegessen?').fill(name);
  await page.getByLabel('Kalorien').fill(kcal);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

const mealCard = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });

async function mealMenu(page: Page, meal: string, item: string) {
  await page.getByRole('button', { name: `Aktionen für ${meal}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function saveMealDialog(page: Page, name: string) {
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Meal speichern' }).click();
  await expect(page.getByText(`„${name}“ gespeichert`)).toBeVisible();
}

/** Brot (quick) and the saved meal "Bowl" (Joghurt, Beeren) in today's Mittagessen. */
async function lunch(page: Page) {
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 0, 'Beeren', '50');
  await page.goto('/');
  await mealMenu(page, 'Frühstück', 'Als Meal speichern');
  await saveMealDialog(page, 'Bowl');
  await mealMenu(page, 'Frühstück', 'Mahlzeit löschen');
  await expect(page.getByText('„Frühstück“ gelöscht')).toBeVisible();
  await quickAdd(page, 1, 'Brot', '250');
  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
}

test('diary meal ⋯: copy a whole meal to another day, save it as a meal, delete all with undo', async ({
  page,
}) => {
  await register(page);
  await lunch(page);
  const lunchCard = mealCard(page, 'Mittagessen');
  await expect(lunchCard.getByRole('link', { name: 'Bowl', exact: true })).toBeVisible();

  // Copy the whole Mittagessen, paste into yesterday's Abendessen: same rows, the group stays a group.
  await mealMenu(page, 'Mittagessen', 'Kopieren');
  await expect(page.getByText('„Mittagessen“ kopiert')).toBeVisible();
  // The one ⋯ stays on the line of the card title on an iPhone; its paste item is third (add, yesterday).
  const more = lunchCard.getByRole('button', { name: 'Aktionen für Mittagessen' });
  const title = (await lunchCard.getByRole('heading', { level: 2 }).boundingBox())!;
  const card = (await lunchCard.boundingBox())!;
  const b = (await more.boundingBox())!;
  expect(Math.abs(b.y + b.height / 2 - (title.y + title.height / 2))).toBeLessThan(4);
  expect(b.x + b.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
  await more.tap();
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([
    'Essen eintragen',
    '„Mittagessen“ einfügen',
    'Kopieren',
    'Als Meal speichern',
    'Mahlzeit löschen',
  ]);
  await page.keyboard.press('Escape');
  await shiftDay(page, -1);
  await expect(page).toHaveURL(/date=/);
  const yesterday = new URL(page.url()).searchParams.get('date');
  await page.goto(`/photo?form=1&date=${yesterday}&meal=2`);
  await page.getByLabel('Was hast du gegessen?').fill('Tee');
  await page.getByLabel('Kalorien').fill('5');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await pasteInto(page, 'Abendessen', 'Mittagessen', { how: 'tap' });
  await expect(page.getByText('„Mittagessen“ in Abendessen eingetragen')).toBeVisible();
  const dinner = mealCard(page, 'Abendessen');
  await expect(dinner.getByText('Brot', { exact: true })).toBeVisible();
  await expect(dinner.getByRole('link', { name: 'Bowl', exact: true })).toBeVisible();
  await expect(dinner.getByRole('button', { name: '2 Zutaten von Bowl' })).toBeVisible();

  // Save today's Mittagessen as a meal: every ingredient on its own.
  await shiftDay(page, 1);
  await mealMenu(page, 'Mittagessen', 'Als Meal speichern');
  await expect(page.getByRole('dialog', { name: 'Meal speichern' }).getByLabel('Name')).toBeVisible();
  await saveMealDialog(page, 'Mittag komplett');

  // Delete the meal, then undo.
  await mealMenu(page, 'Mittagessen', 'Mahlzeit löschen');
  await expect(page.getByText('„Mittagessen“ gelöscht')).toBeVisible();
  await expect(lunchCard.getByText('Brot', { exact: true })).toHaveCount(0);
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: '„Mittagessen“ gelöscht' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(lunchCard.getByText('Brot', { exact: true })).toBeVisible();
  await expect(lunchCard.getByRole('link', { name: 'Bowl', exact: true })).toBeVisible();

  await page.goto('/meals');
  await expect(page.getByRole('link', { name: /Mittag komplett/ })).toContainText(/3\sZutaten/);

  // "Zuletzt" stays under a meal with entries and leaves out what it already has.
  await page.goto('/');
  await quickAdd(page, 2, 'Tee', '5');
  await page.goto('/');
  const today = mealCard(page, 'Abendessen');
  await expect(today.getByText('Zuletzt', { exact: true })).toBeVisible();
  // Yesterday's Brot was a quick add (never suggested); the meal "Bowl" is.
  await today.getByRole('button', { name: /^Bowl, / }).click();
  await expect(page.getByText('„Bowl“ in Abendessen eingetragen')).toBeVisible();
  await expect(today.getByRole('link', { name: 'Bowl', exact: true })).toBeVisible();
  await expect(today.getByRole('button', { name: /^Bowl, / })).toHaveCount(0);
  // "Wie gestern" is in the menu while the meal has entries, not a chip.
  await expect(today.getByRole('button', { name: /^Wie gestern/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Aktionen für Abendessen' }).click();
  await expect(page.getByRole('menuitem', { name: 'Wie gestern eintragen' })).toBeVisible();
  await page.keyboard.press('Escape');
});

test('a saved meal as ingredients of another meal, and a new meal from scratch', async ({ page }) => {
  await register(page);
  await lunch(page);
  await mealMenu(page, 'Mittagessen', 'Als Meal speichern');
  await saveMealDialog(page, 'Mittag komplett');

  // "Neues Meal": nothing to save until it has an ingredient; "Speichern" then asks for the name.
  await page.goto('/meals');
  await page.getByRole('button', { name: 'Neues Meal', exact: true }).click();
  await expect(pageTitle(page, 'Neues Meal')).toBeVisible();
  const save = page.getByRole('button', { name: 'Speichern', exact: true });
  await expect(save).toBeDisabled();
  // A new meal has nothing to pin or delete: no ⋯.
  await expect.poll(() => pageMenuItems(page)).toEqual([]);
  const editorUrl = page.url();

  // A saved meal in the search adds its ingredients one by one, scaled.
  await page.getByRole('button', { name: 'Zutat hinzufügen' }).click();
  await page.getByRole('tab', { name: 'Eigene' }).click();
  await page.getByLabel('Lebensmittel suchen').fill('Bowl');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await expect(page.getByLabel('Mahlzeit')).toHaveCount(0);
  // Adding to an editor: no meal picker and no "Bearbeiten", only the pin.
  await expect(page.getByRole('banner').getByRole('button', { name: /^Mahlzeit/ })).toHaveCount(0);
  await expect.poll(() => pageMenuItems(page)).toEqual(['Anpinnen']);
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(page).toHaveURL(editorUrl);
  await expect(page.getByText('Joghurt', { exact: true })).toBeVisible();
  await expect(page.getByText('Beeren', { exact: true })).toBeVisible();
  await expect(save).toBeEnabled();
  await saveNamed(page, 'Mein Teller', 'Meal speichern');
  await expect(page.getByText('„Mein Teller“ gespeichert')).toBeVisible();
  await expect(page).toHaveURL(/\/meals$/);
  await expect(page.getByRole('link', { name: /Mein Teller/ })).toContainText(/2\sZutaten/);

  // The meal being edited is not offered for itself.
  await page.getByRole('link', { name: /Mittag komplett/ }).click();
  await page.getByRole('button', { name: 'Zutat hinzufügen' }).click();
  await page.getByRole('tab', { name: 'Eigene' }).click();
  await page.getByLabel('Lebensmittel suchen').fill('Mittag');
  await expect(page.getByText('Nichts Eigenes gefunden')).toBeVisible();

  // A new meal left without any input leaves nothing behind.
  await page.goto('/meals');
  await page.getByRole('button', { name: 'Neues Meal', exact: true }).click();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(/\/meals$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('diary group editor: save an analysed group as a meal, then update that meal; the hint grows', async ({
  page,
}) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  const item = (name: string, id: string, kcal: number, grams: number) => ({
    name,
    grams,
    confidence: 'high',
    preparation: null,
    packaged: false,
    searchTerms: [],
    candidates: [
      {
        food: {
          id,
          source: 'bls',
          sourceId: id,
          name,
          nameEn: null,
          brand: null,
          group: null,
          unit: 'g',
          nutrients: { ENERCC: kcal, PROT625: 10, CHO: 20, FAT: 5 },
          portions: [],
        },
        score: 1,
      },
    ],
  });
  let hint = '';
  await page.route('**/api/ai/analyze', async (r) => {
    hint = String(
      r
        .request()
        .postDataBuffer()
        ?.toString('latin1')
        .match(/name="text"\r\n\r\n([^\r]*)/)?.[1],
    );
    await r.fulfill({
      json: {
        analysisId: '00000000-0000-7000-8000-000000000009',
        dishName: 'Reis mit Hähnchen',
        items: [item('Reis gekocht', 'bls:R', 130, 200), item('Hähnchenbrust', 'bls:H', 110, 150)],
        notes: null,
        model: 'claude-opus-5-5',
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
      },
    });
  });
  await page.goto('/photo?meal=1');
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  // The hint is a field that grows with its text; Enter is a new line, not "Analysieren".
  const hintField = page.getByLabel('Hinweis für die Analyse (optional)');
  const oneLine = (await hintField.boundingBox())!.height;
  await hintField.fill('Reis mit Hähnchen aus der Kantine, '.repeat(6).trim());
  await hintField.press('Enter');
  await expect(nameTitle(page)).toHaveCount(0);
  expect((await hintField.boundingBox())!.height).toBeGreaterThan(oneLine * 1.5);
  await page.getByRole('button', { name: 'Analysieren' }).click();
  await expect(nameTitle(page)).toBeVisible();
  expect(hint.length).toBeGreaterThan(150);
  await expect(page.getByLabel('Hinweis für die Analyse', { exact: true })).toHaveValue(/Kantine/);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page.getByText('„Reis mit Hähnchen“ eingetragen')).toBeVisible();

  // Tap the group, save it as a new meal (no meal yet: no choice).
  await page.getByRole('link', { name: 'Reis mit Hähnchen', exact: true }).click();
  await expect(page).toHaveURL(/\/diary-group\//);
  await pickFromPage(page, 'Als Meal speichern', { how: 'tap' });
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await expect(dialog.getByLabel('Name')).toHaveValue('Reis mit Hähnchen');
  await dialog.getByRole('button', { name: 'Meal speichern' }).click();
  await expect(page.getByText('„Reis mit Hähnchen“ gespeichert')).toBeVisible();
  await expect(page).not.toHaveURL(/\/diary-group\//);

  // Now the group belongs to that meal: change an amount and update the meal.
  await page.getByRole('link', { name: 'Reis mit Hähnchen', exact: true }).click();
  await page.getByLabel('Menge', { exact: true }).first().fill('100');
  // Attached to a live saved meal: the head icon says it updates that meal (plan D3).
  // The update keeps the meal's name (plan 2026-12-angleichung, B); "Als neues Meal speichern" stands beside
  // it. It asks here, because the meal gets 100 g of 350 g less.
  expect(await pageMenuItems(page)).toContain('Als neues Meal speichern');
  await pickFromPage(page, '„Reis mit Hähnchen“ aktualisieren', { how: 'tap' });
  await expect(dialog).toHaveCount(0);
  const ask = page.getByRole('dialog', { name: '„Reis mit Hähnchen“ aktualisieren?' });
  await expect(ask).toContainText(/von 350\sg auf 250\sg/);
  await ask.getByRole('button', { name: 'Aktualisieren' }).tap();
  // The toast of the first save may still show: the last one is this update's.
  await expect(page.getByText('„Reis mit Hähnchen“ gespeichert').last()).toBeVisible();
  await expect(page).not.toHaveURL(/\/diary-group\//);

  await page.goto('/meals');
  await expect(page.getByRole('link', { name: /Reis/ })).toHaveCount(1);
  await page.getByRole('link', { name: /Reis mit Hähnchen/ }).click();
  await expect(page.getByLabel('Menge', { exact: true }).first()).toHaveValue('100');
});

test('a photo added to a logged meal goes into the own meal; a smaller amount asks first', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await register(page);
  await lunch(page);
  const row = page.getByRole('link', { name: 'Bowl', exact: true });
  await row.tap();
  await expect(page).toHaveURL(/\/diary-group\//);
  expect(await pageMenuItems(page)).not.toContain('„Bowl“ aktualisieren');

  // Only a photo is added: the update is offered and acts at once.
  await page.getByRole('button', { name: 'Foto aufnehmen oder wählen' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Foto aufnehmen oder wählen' });
  await sheet.locator('input[type=file]').setInputFiles('public/pwa-192x192.png');
  await sheet.getByRole('button', { name: 'Hinzufügen (1 Foto)' }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => pageMenuItems(page)).toContain('„Bowl“ aktualisieren');
  await pickFromPage(page, '„Bowl“ aktualisieren', { how: 'tap' });
  await expect(page).not.toHaveURL(/\/diary-group\//);

  // The meal has the photo and its ingredients, on the server too.
  const meal = () =>
    page.evaluate(async () => {
      const { changes } = await (await fetch('/api/sync/pull?since=0')).json();
      type Meal = { name: string; photoId: string | null; items: { name: string }[] };
      const found = (changes as { table: string; data: Meal }[])
        .filter((c) => c.table === 'meals')
        .map((c) => c.data)
        .find((m) => m.name === 'Bowl');
      const status = found?.photoId ? (await fetch(`/api/photos/${found.photoId}`)).status : null;
      return { status, items: found?.items.map((i) => i.name) };
    });
  await expect.poll(meal, { timeout: 15_000 }).toEqual({ status: 200, items: ['Joghurt', 'Beeren'] });
  await row.tap();
  await expect(page.getByRole('button', { name: 'Foto 1 anzeigen' })).toBeVisible();
  expect(await pageMenuItems(page)).not.toContain('„Bowl“ aktualisieren');

  // One of two ingredients gone: the question names both amounts (kcal, quick entries have no weight).
  await page.getByRole('button', { name: 'Joghurt entfernen' }).tap();
  await pickFromPage(page, '„Bowl“ aktualisieren', { how: 'tap' });
  const ask = page.getByRole('dialog', { name: '„Bowl“ aktualisieren?' });
  await expect(ask).toContainText(/von 200\skcal auf 50\skcal/);
  await ask.getByRole('button', { name: 'Abbrechen' }).tap();
  await expect(ask).toHaveCount(0);
  // Taking the removal back leaves nothing to update.
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: '„Joghurt“ entfernt' })
    .getByRole('button', { name: 'Rückgängig' })
    .tap();
  await expect.poll(() => pageMenuItems(page)).not.toContain('„Bowl“ aktualisieren');
  await page.getByRole('button', { name: 'Joghurt entfernen' }).tap();
  await pickFromPage(page, '„Bowl“ aktualisieren', { how: 'tap' });
  await ask.getByRole('button', { name: 'Aktualisieren' }).tap();
  await expect(page).not.toHaveURL(/\/diary-group\//);
  await expect.poll(meal, { timeout: 15_000 }).toEqual({ status: 200, items: ['Beeren'] });
});

test('a scanned ingredient: known and unknown barcode, back from the scanner, the draft stays', async ({
  page,
}) => {
  await register(page);
  await lunch(page);
  await page.route('**/api/ai/status', (r) => r.fulfill({ json: { enabled: false, model: null } }));
  await page.route('**/api/foods/barcode/**', (r) =>
    r.request().url().endsWith('4000417025005')
      ? r.fulfill({
          json: {
            food: {
              id: 'off:4000417025005',
              source: 'off',
              sourceId: '4000417025005',
              name: 'Schokolade Scan',
              nameEn: null,
              brand: null,
              group: null,
              unit: 'g',
              nutrients: { ENERCC: 500 },
              portions: [],
            },
          },
        })
      : r.fulfill({ status: 404, json: { error: 'not_found' } }),
  );
  // The position in the history: the way through search and scanner leaves nothing behind the editor.
  const position = () => page.evaluate(() => (history.state as { __TSR_index: number }).__TSR_index);
  const openScanner = async () => {
    await page.getByRole('button', { name: 'Zutat hinzufügen' }).click();
    await page.getByRole('link', { name: 'Barcode scannen' }).click();
    await expect(page).toHaveURL(/\/scan\?.*into=/);
  };
  const enterCode = async (code: string) => {
    await page.getByLabel('Code eingeben').fill(code);
    await page.getByRole('button', { name: 'Suchen', exact: true }).click();
  };
  const add = page.getByRole('button', { name: 'Hinzufügen', exact: true });
  const back = page.getByRole('button', { name: 'Zurück' });

  await page.goto('/meals');
  await page.getByRole('button', { name: 'Neues Meal', exact: true }).click();
  await expect(pageTitle(page, 'Neues Meal')).toBeVisible();
  const editorUrl = page.url();
  const editorAt = await position();

  await openScanner();
  await enterCode('4000417025005');
  await add.click();
  await expect(page).toHaveURL(editorUrl);
  await expect(page.getByText('Schokolade Scan', { exact: true })).toBeVisible();
  expect(await position()).toBe(editorAt);

  // Unknown product: an own food first, then into the meal. The unsaved first ingredient is still there.
  await openScanner();
  await enterCode('4000417099990');
  await page.getByRole('button', { name: 'Produkt anlegen' }).click();
  await expect(page.getByLabel('Barcode (optional)')).toHaveValue('4000417099990');
  await rename(page, 'Eigener Riegel');
  await page.getByLabel('Kalorien', { exact: true }).fill('400');
  await page.getByRole('button', { name: /^Speichern/ }).click();
  await add.click();
  await expect(page).toHaveURL(editorUrl);
  await expect(page.getByText('Schokolade Scan', { exact: true })).toBeVisible();
  await expect(page.getByText('Eigener Riegel', { exact: true })).toBeVisible();
  expect(await position()).toBe(editorAt);

  // Back without a code: to the search, then to the editor.
  await openScanner();
  await back.click();
  await expect(page).toHaveURL(/\/add\?/);
  await back.click();
  await expect(page).toHaveURL(editorUrl);
  await expect(page.getByText('Eigener Riegel', { exact: true })).toBeVisible();
  expect(await position()).toBe(editorAt);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The diary group editor, the second target with a way through the scanner.
  await page.goto('/');
  await mealCard(page, 'Mittagessen').getByRole('link', { name: 'Bowl', exact: true }).click();
  await expect(page).toHaveURL(/\/diary-group\//);
  const groupUrl = page.url();
  const groupAt = await position();
  await openScanner();
  await enterCode('4000417025005');
  await add.click();
  await expect(page).toHaveURL(groupUrl);
  await expect(page.getByText('Schokolade Scan', { exact: true })).toBeVisible();
  expect(await position()).toBe(groupAt);
});

test('a scanned ingredient while a meal is logged goes into that entry, not into the meal', async ({
  page,
}) => {
  await register(page);
  await lunch(page);
  await page.route('**/api/foods/barcode/**', (r) =>
    r.fulfill({
      json: {
        food: {
          id: 'off:4000417025005',
          source: 'off',
          sourceId: '4000417025005',
          name: 'Schokolade Scan',
          nameEn: null,
          brand: null,
          group: null,
          unit: 'g',
          nutrients: { ENERCC: 500 },
          portions: [],
        },
      },
    }),
  );
  await page.goto('/add?meal=2&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).tap();
  await expect(page.getByRole('button', { name: 'Eintragen', exact: true })).toBeVisible();
  const logUrl = page.url();
  await page.getByRole('button', { name: 'Zutat hinzufügen' }).tap();
  await page.getByRole('link', { name: 'Barcode scannen' }).tap();
  await expect(page).toHaveURL(/\/scan\?.*into=log/);
  await page.getByLabel('Code eingeben').fill('4000417025005');
  await page.getByRole('button', { name: 'Suchen', exact: true }).tap();
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
  await expect(page).toHaveURL(logUrl);
  await expect(page.getByText('Schokolade Scan', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  const scanned = () =>
    page.evaluate(async () => {
      const { changes } = await (await fetch('/api/sync/pull?since=0')).json();
      type Row = { name: string; mealId?: string | null; items?: { name: string }[] };
      const all = changes as { table: string; data: Row }[];
      const inMeals = all.filter((c) => c.table === 'meals').flatMap((c) => c.data.items ?? []);
      return {
        entries: all
          .filter((c) => c.table === 'foodEntries' && c.data.name === 'Schokolade Scan')
          .map((c) => !!c.data.mealId),
        inMeals: inMeals.some((i) => i.name === 'Schokolade Scan'),
      };
    });
  await expect.poll(scanned, { timeout: 15_000 }).toEqual({ entries: [true], inMeals: false });
});

test('a meal logged with its own name and photo: the own meal stays, "aktualisieren" can take them over', async ({
  page,
}) => {
  await register(page);
  await lunch(page);
  await page.goto('/add?meal=2&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).tap();
  await rename(page, 'Bowl mit Foto');
  await page.locator('main input[type=file]').nth(1).setInputFiles('public/pwa-192x192.png');
  await expect(page.getByRole('img', { name: 'Foto von Bowl mit Foto' })).toBeVisible();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  const meals = () =>
    page.evaluate(async () => {
      const { changes } = await (await fetch('/api/sync/pull?since=0')).json();
      type Row = { name: string; groupName?: string | null; photoId: string | null; mealId?: string | null };
      const all = changes as { table: string; data: Row }[];
      const entry = all.find((c) => c.table === 'foodEntries' && c.data.groupName === 'Bowl mit Foto')?.data;
      const status = entry?.photoId ? (await fetch(`/api/photos/${entry.photoId}`)).status : null;
      return {
        linked: !!entry?.mealId,
        status,
        meals: all.filter((c) => c.table === 'meals').map((c) => [c.data.name, c.data.photoId]),
      };
    });
  await expect
    .poll(meals, { timeout: 15_000 })
    .toEqual({ linked: true, status: 200, meals: [['Bowl', null]] });
  await page.getByRole('link', { name: 'Bowl mit Foto', exact: true }).tap();
  await expect.poll(() => pageMenuItems(page)).toContain('„Bowl“ aktualisieren');
});

test.describe('with a mocked analysis', () => {
  // In WebKit a request of a page the service worker controls goes past `page.route`.
  test.use({ serviceWorkers: 'block' });

  test('ingredients from a photo: added below the draft, back in the editor, cancelled without a trace', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await register(page);
    await lunch(page);
    await page.route('**/api/ai/status', (r) =>
      r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
    );
    const found = (name: string, grams: number) => ({
      name,
      grams,
      confidence: 'high',
      preparation: null,
      packaged: false,
      searchTerms: [],
      candidates: [
        {
          score: 1,
          food: {
            id: `bls:${name.replaceAll(' ', '-')}`,
            source: 'bls',
            sourceId: name,
            name,
            nameEn: null,
            brand: null,
            group: null,
            unit: 'g',
            nutrients: { ENERCC: 130 },
            portions: [],
          },
        },
      ],
    });
    let calls = 0;
    let hold: Promise<void> | null = null;
    await page.route('**/api/ai/analyze', async (r) => {
      calls++;
      await hold;
      // A cancelled request takes no answer any more.
      await r
        .fulfill({
          json: {
            analysisId: `00000000-0000-7000-8000-00000000000${calls}`,
            dishName: 'Reis mit Linsen',
            items: [found('Reis vom Foto', 200), found('Linsen vom Foto', 150)],
            notes: null,
            model: 'claude-opus-5-5',
            usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.01 },
          },
        })
        .catch(() => {});
    });
    const position = () => page.evaluate(() => (history.state as { __TSR_index: number }).__TSR_index);
    const sheet = page.getByRole('dialog', { name: 'Foto aufnehmen oder wählen' });
    const takePhoto = async () => {
      await page.getByRole('button', { name: 'Zutat hinzufügen' }).tap();
      await page.getByRole('button', { name: 'Foto aufnehmen' }).tap();
      await sheet.locator('input[type=file]').setInputFiles('public/pwa-192x192.png');
      await sheet.getByRole('button', { name: 'Analysieren (1 Foto)' }).tap();
    };
    const shown = (name: string) => page.getByText(name, { exact: true });

    // The logged group: its ingredients and its name stay, two more below them.
    await mealCard(page, 'Mittagessen').getByRole('link', { name: 'Bowl', exact: true }).tap();
    await expect(page).toHaveURL(/\/diary-group\//);
    const groupUrl = page.url();
    const groupAt = await position();
    await takePhoto();
    await expect(page).toHaveURL(groupUrl);
    expect(await position()).toBe(groupAt);
    for (const name of ['Joghurt', 'Beeren', 'Reis vom Foto', 'Linsen vom Foto'])
      await expect(shown(name)).toBeVisible();
    await expect(nameTitle(page)).toHaveText('Bowl');
    // The photo itself stays out of the group.
    await expect(page.getByRole('button', { name: 'Foto aufnehmen oder wählen' })).toBeVisible();
    await page.getByRole('button', { name: 'Änderungen übernehmen' }).tap();
    await expect(page).toHaveURL(/\/(\?.*)?$/);

    // Logging the own meal: cancelled during the analysis, nothing arrives later; then once more.
    await page.goto('/add?meal=2&tab=mine');
    await page.getByRole('link', { name: /Bowl/ }).tap();
    await expect(page.getByRole('button', { name: 'Eintragen', exact: true })).toBeVisible();
    let release = () => {};
    hold = new Promise<void>((r) => (release = r));
    await takePhoto();
    await expect(sheet.getByText('Analysiere Foto…')).toBeVisible();
    await sheet.getByRole('button', { name: 'Abbrechen' }).tap();
    await expect(sheet).toHaveCount(0);
    release();
    hold = null;
    await page.getByRole('button', { name: 'Zurück' }).tap();
    await expect(shown('Beeren')).toBeVisible();
    await expect(shown('Reis vom Foto')).toHaveCount(0);
    await takePhoto();
    await expect(sheet).toHaveCount(0);
    await expect(shown('Reis vom Foto')).toHaveCount(1);
    await expect(shown('Joghurt')).toBeVisible();
    await page.getByRole('button', { name: 'Eintragen', exact: true }).tap();
    await expect(page).toHaveURL(/\/(\?.*)?$/);
    expect(calls).toBe(3);
    // The own meal is what it was.
    await page.goto('/meals');
    await page.getByRole('link', { name: /Bowl/ }).tap();
    await expect(shown('Beeren')).toBeVisible();
    await expect(shown('Reis vom Foto')).toHaveCount(0);

    // Both ways to add: side by side, one below the other where their words do not fit half the line.
    await page.getByRole('button', { name: 'Zutat hinzufügen' }).tap();
    await expect(page.getByRole('button', { name: 'Foto aufnehmen' })).toBeEnabled();
    for (const [width, lines] of [
      [390, 1],
      [375, 1],
      [320, 2],
    ] as const) {
      await page.setViewportSize({ width, height: 700 });
      const ways = page.locator('[data-add-ways] > *');
      const boxes = await ways.evaluateAll((all) =>
        all.map((b) => ({
          top: Math.round(b.getBoundingClientRect().top),
          cut: b.scrollWidth > b.clientWidth,
        })),
      );
      expect(boxes.map((b) => b.cut)).toEqual([false, false]);
      expect(new Set(boxes.map((b) => b.top)).size).toBe(lines);
    }
  });
});
