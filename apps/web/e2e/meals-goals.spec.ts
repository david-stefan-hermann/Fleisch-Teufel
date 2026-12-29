import { expect, test, type Page } from '@playwright/test';
import { shiftDay } from './days';
import { addFoodTo, menuItems, pageMenuItems, pasteInto, pickFromHead, pickFromPage } from './headMenu';
import { nameTitle, pageTitle, rename, shownName } from './rename';
import { expectQuickEntrySaved } from './quickEntry';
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

async function quickAdd(page: Page, meal: number, name: string, kcal: string) {
  // "Eingeben" on the food page: a text and calories make a quick entry named after the text.
  await page.goto(`/photo?form=1&meal=${meal}`);
  await page.getByLabel('Was hast du gegessen?').fill(name);
  await page.getByLabel('Kalorien').fill(kcal);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

async function swipeLeft(page: Page, text: string) {
  const row = page.getByText(text, { exact: true }).first();
  // Centre the row: toasts sit at the bottom and would catch the pointer.
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 200, y);
  await page.mouse.down();
  for (const dx of [10, 40, 80, 120, 160]) await page.mouse.move(box.x + 200 - dx, y);
  await page.mouse.up();
}

/** Swipe to the right copies a diary row into the clipboard. */
async function swipeRight(page: Page, target: string | ReturnType<Page['getByText']>) {
  const row = typeof target === 'string' ? page.getByText(target, { exact: true }).first() : target;
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + 10;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const dx of [10, 40, 80, 120, 160]) await page.mouse.move(x + dx, y);
  await page.mouse.up();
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

/** No element may stick out of its card (the "Abmelden" button did). */
/** The kcal of the card "Nährwerte" on "Meal eintragen": the sum of what gets logged. */
const mealSum = (page: Page) =>
  page
    .locator('section', { has: page.getByRole('heading', { level: 2, name: 'Nährwerte' }) })
    .getByRole('button', { name: /kcal, Anteil/ })
    .first();

async function expectNoOverflow(page: Page) {
  const offenders = await page.evaluate(() => {
    const out: string[] = [];
    for (const section of document.querySelectorAll('main section')) {
      const r = section.getBoundingClientRect();
      for (const el of section.querySelectorAll('button, a, input, p, span')) {
        const b = el.getBoundingClientRect();
        if (b.width > 0 && b.right > r.right + 0.5)
          out.push((el.textContent ?? el.tagName).trim().slice(0, 40));
      }
    }
    return out;
  });
  expect(offenders).toEqual([]);
}

test('account page fits, toasts sit at the bottom, swipe action fills the card corner', async ({ page }) => {
  await register(page);
  await page.goto('/settings/account');
  await expect(page.getByRole('button', { name: 'Abmelden', exact: true })).toBeVisible();
  await expectNoOverflow(page);

  await quickAdd(page, 2, 'Leberkäse', '686');
  await swipeLeft(page, 'Leberkäse');
  const del = page.getByRole('button', { name: 'Leberkäse löschen' });
  const card = page.locator('section', { has: del });
  const [btn, sec] = [(await del.boundingBox())!, (await card.boundingBox())!];
  // Last row: the red button reaches the bottom edge of the card (border 1px), no gap.
  expect(Math.abs(btn.y + btn.height - (sec.y + sec.height - 1))).toBeLessThanOrEqual(1.5);
  await del.click();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: '„Leberkäse“ gelöscht' });
  await expect(toast).toBeVisible();
  const t = (await toast.boundingBox())!;
  expect(t.y).toBeGreaterThan(page.viewportSize()!.height / 2);
});

test('day overview: "Nährstoffe" keeps the target bars and the row in place', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Müsli', '350');
  await page.goto('/');
  const overview = page.getByRole('region', { name: 'Kalorienübersicht des Tages' });
  const targetBars = overview.getByRole('meter', { name: 'Protein' });
  await expect(targetBars).toHaveCount(1);
  await expect(overview.getByText('Ballaststoffe')).toHaveCount(0);

  const toggle = overview.getByRole('button', { name: 'Nährstoffe', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const toggleY = async () => (await toggle.boundingBox())!.y;
  const y0 = await toggleY();
  await toggle.click();
  // The three target bars stay (plus the protein meter of the overview), no kcal switch.
  await expect(overview.getByRole('img', { name: /^Energieverteilung/ })).toBeVisible();
  await expect(overview.getByText(/350\s\/\s2\.000/)).toBeVisible();
  await expect(overview.getByRole('button', { name: /Anteil am Tagesziel/ })).toHaveCount(0);
  await expect(overview.getByRole('meter', { name: 'Protein' })).toHaveCount(2);
  await expect.poll(toggleY).toBe(y0);
  // "Weitere Nährstoffe" is open in the day overview, with the daily targets.
  await expect(overview.getByText('Ballaststoffe')).toBeVisible();
  await expect(overview.getByText(/von mind\.\s30\sg/)).toBeVisible();
  await overview.getByRole('button', { name: 'Woher kommen die Zielwerte?' }).click();
  await expect(overview.getByText('DGE-Referenzwert: mind. 30 g/Tag')).toBeVisible();
  // The link belongs to "Weitere Nährstoffe": gone while it is closed.
  const micros = overview.getByRole('button', { name: 'Weitere Nährstoffe' });
  await micros.click();
  await expect(overview.getByRole('button', { name: 'Quellen ausblenden' })).toHaveCount(0);
  await micros.click();

  // The "Nährstoffe" row stays above the overview and closes it; there is no "Weniger".
  await expect(overview.getByRole('button', { name: 'Weniger' })).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(overview.getByText('Ballaststoffe')).toHaveCount(0);
  await expect(overview.getByRole('img', { name: /^Energieverteilung/ })).toHaveCount(0);
  await expect(targetBars).toBeVisible();
  await expect(targetBars).toHaveCount(1);
  await expect.poll(toggleY).toBe(y0);

  // The meal header opens the meal's own page: overview with "Summe" and its entries.
  await page.getByRole('link', { name: /^Frühstück/ }).click();
  await expect(page).toHaveURL(/\/diary-meal\?.*meal=0/);
  await expect(page.getByRole('heading', { level: 1, name: 'Mahlzeit' })).toBeVisible();
  await expect(pageTitle(page, 'Frühstück')).toBeVisible();
  await expect(page.getByText('Summe')).toBeVisible();
  const kcal = page.getByRole('button', { name: /Anteil am Tagesziel/ });
  await kcal.click();
  await expect(kcal).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Anteil am Tagesziel', { exact: true })).toBeVisible();
  const entries = page.locator('section', { has: page.getByRole('heading', { name: 'Einträge' }) });
  await expect(entries.getByText('Müsli', { exact: true })).toBeVisible();
  // Rows behave as in the diary: a tap edits the entry.
  await entries.getByText('Müsli', { exact: true }).click();
  await expect(page).toHaveURL(/quick-add/);
});

test('edit a saved meal: add an ingredient via search, change an amount, add a photo, save', async ({
  page,
}) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await saveDiaryMeal(page, 'Frühstück', 'Mein Frühstück');

  await page.goto('/meals');
  await page.getByRole('link', { name: /Mein Frühstück/ }).click();
  await expect(pageTitle(page, 'Mein Frühstück')).toBeVisible();
  const mealUrl = page.url();
  const save = page.getByRole('button', { name: 'Speichern', exact: true });
  // Nothing changed yet: nothing to save, and leaving does not ask.
  await expect(save).toBeDisabled();
  await expect(page.getByLabel('Mahlzeit')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Eintragen', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Zutat hinzufügen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Zutat hinzufügen' })).toBeVisible();
  // Other saved meals can go in as ingredients, but not the meal itself (the only one here).
  await page.getByRole('tab', { name: 'Eigene' }).click();
  await expect(page.getByRole('heading', { name: 'Eigene Lebensmittel' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Meals (0)' })).toBeVisible();
  // "Eigene" only searches own foods; the catalog search runs from the other tabs.
  await page.getByRole('tab', { name: 'Häufig' }).click();
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).click();
  await page.getByLabel('Menge', { exact: true }).fill('50');
  await expect(page.getByLabel('Mahlzeit')).toHaveCount(0);
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();

  // Back in the editor (search and food page left the history), the ingredient is an unsaved change.
  await expect(page).toHaveURL(mealUrl);
  await expect(page.getByText('Hafer Flocken', { exact: true })).toBeVisible();
  await expect(save).toBeEnabled();
  // It survives a reload (device draft) without reaching the server.
  await page.reload();
  await expect(page.getByText('Hafer Flocken', { exact: true })).toBeVisible();

  // Leaving with changes asks; "Weiter bearbeiten" stays.
  await page.getByRole('button', { name: 'Zurück' }).click();
  const ask = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  await expect(ask).toContainText('Du hast Mein Frühstück geändert.');
  await ask.getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page).toHaveURL(mealUrl);

  // Amount via the number field of the ingredient card (50 g → 100 g = 348 kcal).
  const oats = page.locator('section').filter({ hasText: 'Hafer Flocken' });
  const grams = oats.getByLabel('Menge', { exact: true });
  await expect(grams).toHaveValue('50');
  await grams.fill('100');
  await expect(page.getByText('348 kcal', { exact: true })).toBeVisible();
  // "Nährwerte" in the card shows the overview of the amount and follows the wheel.
  await page.getByRole('button', { name: 'Nährwerte' }).nth(1).click();
  await expect(page.getByRole('button', { name: /^348 kcal, Anteil/ })).toBeVisible();
  // The wheel turns in 5 g steps and the field follows.
  const wheel = page.getByRole('slider', { name: 'Menge Hafer Flocken' });
  await wheel.focus();
  await page.keyboard.press('ArrowUp');
  await expect(grams).toHaveValue('105');
  await expect(page.getByRole('button', { name: /^365 kcal, Anteil/ })).toBeVisible();
  // A scroll without any input (`scrollBy` from a script) is not a turn: the value stays, and the
  // wheel returns to it (what the wheel shows is the value).
  const top = await wheel.evaluate((el) => el.scrollTop);
  await wheel.evaluate((el) => el.scrollBy(0, 44));
  await expect(grams).toHaveValue('105');
  await expect.poll(() => wheel.evaluate((el) => el.scrollTop)).toBe(top);
  // Turned by scrolling (a trackpad: wheel events, then scroll events): two rows further is 115 g,
  // saved once it stops.
  await wheel.hover();
  await page.mouse.wheel(0, 88);
  await expect(grams).toHaveValue('115');
  await expect(wheel).toHaveAttribute('aria-valuenow', '115');

  await page.locator('input[type=file]').nth(1).setInputFiles('public/pwa-192x192.png');
  await expect(page.getByRole('img', { name: 'Foto von Mein Frühstück' })).toBeVisible();
  await rename(page, 'Porridge');
  await expect(pageTitle(page, 'Porridge')).toBeVisible();

  // Nothing reached the server so far.
  const serverMeal = () =>
    page.evaluate(async () => {
      const r = await fetch('/api/sync/pull?since=0');
      return (await r.json()).changes.find((c: { table: string }) => c.table === 'meals')?.data as
        { name: string; photoId: string | null; items: { name: string }[] } | undefined;
    });
  expect((await serverMeal())?.name).toBe('Mein Frühstück');

  // Back with changes → "Speichern" in the dialog saves and leaves.
  await page.getByRole('button', { name: 'Zurück' }).click();
  await ask.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('„Porridge“ gespeichert', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/meals$/);
  await expect(page.getByRole('link', { name: /Porridge/ })).toBeVisible();
  // Name, items and photo reach the server with the next sync, the photo included.
  await expect
    .poll(
      async () => {
        const meal = await serverMeal();
        if (!meal?.photoId) return null;
        const status = await page.evaluate(
          async (id) => (await fetch(`/api/photos/${id}`)).status,
          meal.photoId,
        );
        return [meal.name, meal.items.map((i) => i.name).join(', '), status];
      },
      { timeout: 15_000 },
    )
    .toEqual(['Porridge', 'Joghurt, Hafer Flocken', 200]);

  // An edit discarded in the dialog leaves the meal as it was.
  await page.getByRole('link', { name: /Porridge/ }).click();
  await rename(page, 'Verworfen');
  await page.getByRole('button', { name: 'Zurück' }).click();
  await ask.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page).toHaveURL(/\/meals$/);
  await expect(page.getByRole('link', { name: /Porridge/ })).toBeVisible();
  await page.getByRole('link', { name: /Porridge/ }).click();
  await expect.poll(() => shownName(page)).toBe('Porridge');
  await expect(save).toBeDisabled();

  // Saving from "Mehr" closes the editor too: back to the list, without asking.
  await rename(page, 'Porridge Deluxe');
  await save.click();
  await expect(page).toHaveURL(/\/meals$/);
  await expect(ask).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Porridge Deluxe/ })).toBeVisible();
});

test('log a saved meal: leave out an ingredient for this entry, total amount, pencil to the editor', async ({
  page,
}) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 0, 'Beeren', '50');
  await quickAdd(page, 0, 'Honig', '60');
  await saveDiaryMeal(page, 'Frühstück', 'Bowl');

  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await expect(pageTitle(page, 'Bowl')).toBeVisible();
  // Read-only ingredients: the head has the meal picker and a ⋯ with "Bearbeiten" and the pin, no delete.
  await expect(page.getByRole('banner').getByRole('button', { name: /^Mahlzeit: / })).toBeVisible();
  await expect.poll(() => pageMenuItems(page)).toEqual(['Bearbeiten', 'Anpinnen']);
  await expect(nameTitle(page)).toHaveCount(0);
  const logButton = page.getByRole('button', { name: 'Eintragen', exact: true });
  await expect(logButton).toHaveText('Eintragen');
  // The footer only says "Eintragen" (F4); the sum of what gets logged stands in "Nährwerte".
  const sum = (kcal: number) =>
    expect(mealSum(page)).toHaveAccessibleName(new RegExp(`^${kcal} kcal, Anteil`));
  await sum(260);

  // A tap shows the nutrients of one ingredient at a time.
  const joghurt = page.getByRole('button', { name: /^Joghurt/ });
  const honig = page.getByRole('button', { name: /^Honig/ });
  await joghurt.click();
  await expect(joghurt).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: /^150 kcal, Anteil/ })).toBeVisible();
  await honig.click();
  await expect(joghurt).toHaveAttribute('aria-expanded', 'false');
  await expect(honig).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: /^60 kcal, Anteil/ })).toBeVisible();

  // Swipe leaves Honig out of this entry only (its open overview goes with it); undo brings it back,
  // a second swipe removes it again.
  await swipeLeft(page, 'Honig');
  await page.getByRole('button', { name: 'Honig für diesen Eintrag entfernen' }).click();
  await sum(200);
  await expect(page.getByRole('button', { name: /^60 kcal, Anteil/ })).toHaveCount(0);
  // No footnote names it; "Wiederherstellen" in the page's ⋯ shows that something is left out.
  expect(await pageMenuItems(page)).toContain('Wiederherstellen');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await sum(260);
  expect(await pageMenuItems(page)).not.toContain('Wiederherstellen');
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  await swipeLeft(page, 'Honig');
  await page.getByRole('button', { name: 'Honig für diesen Eintrag entfernen' }).click();
  await sum(200);
  // Restore brings Honig back and keeps the amount (plan E3); its undo leaves it out again.
  await page.getByRole('button', { name: /^150\s%$/ }).click();
  await sum(300);
  await pickFromPage(page, 'Wiederherstellen');
  await sum(390);
  expect(await pageMenuItems(page)).not.toContain('Wiederherstellen');
  await page
    .locator('[data-sonner-toast]', { hasText: 'Zutaten wiederhergestellt' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await sum(300);

  // The amount: quick factors (the same "Gesamtmenge" as in the editors).
  await page.getByRole('button', { name: /^150\s%$/ }).click();
  await sum(300);
  await page.getByRole('button', { name: /^100\s%$/ }).click();
  await sum(200);

  await logButton.click();
  await expect(page.getByText('„Bowl“ eingetragen')).toBeVisible();
  const group = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { level: 2, name: 'Mittagessen' }) })
    .getByRole('button', { name: /^[^„]*Bowl/ });
  await expect(group).toContainText(/2\sZutaten/);
  // The saved meal still has all three.
  await page.goto('/meals');
  await expect(page.getByRole('link', { name: /Bowl/ })).toContainText(/3\sZutaten/);

  // "Bearbeiten" in the ⋯ opens the editor; saving closes it and logging shows the changes,
  // without asking about unsaved changes.
  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  const logUrl = page.url();
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await expect(page).toHaveURL(/\/meals\/[^?]+\?from=log$/);
  await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toBeDisabled();
  // Removing has an undo that puts the ingredient back; removed again, it stays gone.
  await page.getByRole('button', { name: 'Honig entfernen' }).click();
  await expect(page.getByText('„Honig“ entfernt')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByRole('button', { name: 'Honig entfernen' })).toBeVisible();
  await page.getByRole('button', { name: 'Honig entfernen' }).click();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('„Bowl“ gespeichert', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(logUrl);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await sum(200);
  await expect(page.getByText('Honig', { exact: true })).toHaveCount(0);

  // Deleting in the editor returns past "Meal eintragen" to the search; undo brings the meal back.
  await pickFromPage(page, 'Bearbeiten', { how: 'tap' });
  await pickFromPage(page, 'Meal löschen', { how: 'tap' });
  await expect(page).toHaveURL(/\/add\?/);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByRole('link', { name: /Bowl/ })).toBeVisible();
});

test('X lässt eine Zutat weg, Rückgängig holt sie zurück', async ({ page }) => {
  await register(page);
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 0, 'Honig', '60');
  await saveDiaryMeal(page, 'Frühstück', 'Bowl');

  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  const logButton = page.getByRole('button', { name: 'Eintragen', exact: true });
  await expect(logButton).toHaveText('Eintragen');
  const sum = (kcal: number) =>
    expect(mealSum(page)).toHaveAccessibleName(new RegExp(`^${kcal} kcal, Anteil`));
  await sum(210);

  // The visible second way to the swipe: the X at the end of the ingredient leaves it out of this entry.
  await page.getByRole('button', { name: '„Honig“ weglassen' }).click();
  await expect(page.getByText('„Honig“ entfernt')).toBeVisible();
  await sum(150);
  await expect(page.getByRole('button', { name: /^Honig/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await sum(210);
  await expect(page.getByRole('button', { name: /^Honig/ })).toBeVisible();

  // The last ingredient can go too: the list is empty, the page stays, logging waits.
  await page.getByRole('button', { name: '„Honig“ weglassen' }).click();
  await page.getByRole('button', { name: '„Joghurt“ weglassen' }).click();
  await expect(page.getByText('„Joghurt“ entfernt')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Joghurt|Honig)/ })).toHaveCount(0);
  await expect(pageTitle(page, 'Bowl')).toBeVisible();
  await expect(logButton).toHaveText('Eintragen');
  await expect(logButton).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Nährwerte' })).toHaveCount(0);
  await page
    .locator('[data-sonner-toast]', { hasText: '„Joghurt“ entfernt' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await sum(150);
  await expect(logButton).toBeEnabled();
});

test('AI result shows the photo, takes extra ingredients and becomes a meal with photo', async ({ page }) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  const food = (id: string, name: string, kcal: number) => ({
    food: {
      id,
      source: 'bls',
      sourceId: id,
      name,
      nameEn: null,
      brand: null,
      group: null,
      unit: 'g',
      nutrients: { ENERCC: kcal, PROT625: 5 },
      portions: [],
    },
    score: 1,
  });
  await page.route('**/api/ai/analyze', (r) =>
    r.fulfill({
      json: {
        analysisId: '00000000-0000-7000-8000-000000000001',
        dishName: 'Nudeln mit Soße',
        items: [
          {
            name: 'Nudeln',
            grams: 200,
            confidence: 'high',
            preparation: null,
            packaged: false,
            searchTerms: [],
            candidates: [food('bls:A', 'Teigwaren gekocht', 150)],
          },
        ],
        notes: null,
        model: 'claude-opus-5-5',
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
      },
    }),
  );
  let hint: string | null = null;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/ai/analyze'))
      hint =
        r
          .postDataBuffer()
          ?.toString('latin1')
          .match(/name="text"\r\n\r\n([^\r]*)/)?.[1] ?? '';
  });
  await page.goto('/photo?meal=1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Eintragen');
  await expect(page.getByRole('button', { name: 'Mahlzeit: Mittagessen' })).toBeVisible();
  // A picked gallery photo (no barcode in it) shows a preview first; nothing goes to the AI yet.
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await expect(page.getByRole('img', { name: 'Aufgenommenes Foto' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analysieren', exact: true })).toBeVisible();
  // The X of the only photo drops it, so does back (the page stays).
  await page.getByRole('button', { name: 'Foto 1 entfernen' }).click();
  await expect(page.getByRole('img', { name: 'Aufgenommenes Foto' })).toHaveCount(0);
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(/\/photo/);
  await expect(page.getByRole('img', { name: 'Aufgenommenes Foto' })).toHaveCount(0);
  expect(hint).toBeNull();
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByLabel('Hinweis für die Analyse (optional)').fill('viel Parmesan');
  await page.getByRole('button', { name: 'Analysieren' }).click();
  await expect(nameTitle(page)).toBeVisible();
  expect(hint).toBe('viel Parmesan');
  await expect(page.getByRole('img', { name: 'Analysiertes Foto' })).toBeVisible();
  await page.getByLabel('Menge', { exact: true }).first().fill('180');
  // Each ingredient card opens the nutrients of its grams (150 kcal per 100 g × 180 g).
  const pasta = page.locator('section').filter({ hasText: 'Teigwaren gekocht' });
  await pasta.getByRole('button', { name: 'Nährwerte' }).click();
  await expect(pasta.getByRole('button', { name: /^270 kcal, Anteil/ })).toBeVisible();
  await expect(
    pasta.locator('[data-slot=collapsible-content]').getByText('180 g', { exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Zutat hinzufügen' }).click();
  await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
  await page.getByRole('link', { name: /^Hafer Flocken BLS/ }).click();
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();

  await expect(nameTitle(page)).toBeVisible();
  await expect(page.getByText('von dir hinzugefügt')).toBeVisible();
  await expect(page.getByLabel('Menge', { exact: true }).first()).toHaveValue('180');

  // "Gesamtmenge" scales every ingredient; a manual change becomes the new 100 %.
  const summary = page.locator('section').filter({ hasText: 'Summe' });
  const before = Number((await page.getByLabel('Menge', { exact: true }).nth(1).inputValue()) || '0');
  await page.getByRole('button', { name: /^150\s%$/ }).click();
  // The output, not the 150 % quick factor.
  await expect(summary.locator('output')).toHaveText('150 %');
  await expect(page.getByLabel('Menge', { exact: true }).first()).toHaveValue('270');
  await expect(page.getByLabel('Menge', { exact: true }).nth(1)).toHaveValue(
    String(Math.round(before * 1.5)),
  );
  await page.getByRole('button', { name: /^75\s%$/ }).click();
  await expect(summary.locator('output')).toHaveText('75 %');
  await expect(page.getByLabel('Menge', { exact: true }).first()).toHaveValue('135');
  await page.getByLabel('Menge', { exact: true }).first().fill('200');
  await expect(summary.locator('output')).toHaveText('100 %');
  await expect(page.getByLabel('Menge', { exact: true }).nth(1)).toHaveValue(
    String(Math.round(before * 0.75)),
  );
  // "Gegessen gesamt" in grams sets the factor too.
  const total = page.getByLabel('Gegessen gesamt');
  await expect(total).toHaveValue(String(200 + Math.round(before * 0.75)));
  await total.fill(String(2 * (200 + Math.round(before * 0.75))));
  await expect(summary.locator('output')).toHaveText('200 %');
  await expect(page.getByLabel('Menge', { exact: true }).first()).toHaveValue('400');

  // Saving (item of the head's ⋯, name dialog) stores the meal with the photo but logs nothing yet.
  await expect(page.getByLabel('Name des Meals')).toHaveCount(0);
  await pickFromPage(page, 'Als Meal speichern', { how: 'tap' });
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await expect(dialog.getByText(/werden/)).toHaveCount(0);
  await expect(dialog.getByLabel('Name')).toHaveValue('Nudeln mit Soße');
  await dialog.getByRole('button', { name: 'Meal speichern' }).click();
  await expect(page.getByText('„Nudeln mit Soße“ gespeichert', { exact: true })).toBeVisible();
  // Saved and equal to the meal: nothing to save or update (plan 2026-12-koepfe-ein-menue, H2).
  await expect.poll(() => pageMenuItems(page)).toEqual(['Neu analysieren']);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();

  await expect(page.getByText('„Nudeln mit Soße“ eingetragen')).toBeVisible();
  await expect(page.getByRole('button', { name: /^[^„]*Nudeln mit Soße/ })).toBeVisible();
  await page.goto('/meals');
  await page.getByRole('link', { name: /Nudeln mit Soße/ }).click();
  await expect(page.getByRole('img', { name: 'Foto von Nudeln mit Soße' })).toBeVisible();
  await expect(page.getByText('Hafer Flocken', { exact: true })).toBeVisible();
});

test('AI result logged without saving becomes a named group without a saved meal', async ({ page }) => {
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
  await page.route('**/api/ai/analyze', (r) =>
    r.fulfill({
      json: {
        analysisId: '00000000-0000-7000-8000-000000000002',
        dishName: 'Reis mit Hähnchen',
        items: [item('Reis gekocht', 'bls:R', 130, 200), item('Hähnchenbrust', 'bls:H', 110, 150)],
        notes: null,
        model: 'claude-opus-5-5',
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
      },
    }),
  );
  await page.goto('/photo?meal=1');
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByRole('button', { name: 'Analysieren' }).click();
  await expect(nameTitle(page)).toBeVisible();
  // Regression (WebKit, broken thumbnails): many review writes, a reload, the photo still shows.
  const grams = page.getByLabel('Menge', { exact: true }).first();
  for (const g of ['210', '220', '230', '240', '200']) await grams.fill(g);
  await page.reload();
  await expect(nameTitle(page)).toBeVisible();
  await expect(page.getByRole('img', { name: 'Analysiertes Foto' })).toHaveJSProperty('complete', true);
  await expect
    .poll(() =>
      page.getByRole('img', { name: 'Analysiertes Foto' }).evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBe(192);
  await expect(page.getByLabel('Menge', { exact: true }).first()).toHaveValue('200');
  // The review has one way back (V13): the header's back arrow.
  await page.getByRole('button', { name: 'Zurück', exact: true }).click();
  // "Offene Analysen" is closed by default, with the number in its title; the state is kept per device.
  const open = page.getByRole('button', { name: 'Offene Analysen (1)' });
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  // The camera, "Eingeben · Suchen" and "Offene Analysen" are blocks of the page with one gap between them.
  const gaps = await page.locator('[data-log-ways]').evaluate((ways) => {
    const box = ways.getBoundingClientRect();
    return {
      above: box.top - ways.previousElementSibling!.getBoundingClientRect().bottom,
      below: ways.nextElementSibling!.getBoundingClientRect().top - box.bottom,
    };
  });
  expect(gaps.above).toBeGreaterThan(8);
  expect(Math.abs(gaps.above - gaps.below)).toBeLessThanOrEqual(1);
  await expect(page.getByRole('button', { name: /Lebensmittel erkannt/ })).toHaveCount(0);
  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => localStorage.getItem('ft:photo:queueOpen'))).toBe('1');
  const thumb = page.locator('section', { hasText: 'Offene Analysen' }).locator('img');
  await expect.poll(() => thumb.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(192);
  // The hint is the title, the state a badge. The trash (the visible way next to the swipe) discards
  // the analysis, with undo like in the diary.
  await expect(page.getByRole('button', { name: 'Verwerfen' })).toHaveCount(0);
  await expect(page.getByText('2 Lebensmittel erkannt', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Foto-Analyse löschen' }).click();
  await expect(page.getByText('Foto-Analyse gelöscht')).toBeVisible();
  await expect(page.getByRole('button', { name: /Lebensmittel erkannt/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await page.getByRole('button', { name: /Lebensmittel erkannt/ }).click();
  await expect.poll(() => pageMenuItems(page)).toEqual(['Neu analysieren', 'Als Meal speichern']);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();

  // Without saving, the group takes the dish name of the analysis.
  await expect(page.getByText('„Reis mit Hähnchen“ eingetragen')).toBeVisible();
  const group = page.getByRole('button', { name: /^[^„]*Reis mit Hähnchen/ });
  await expect(group).toBeVisible();
  await expect(group).toContainText(/2\sZutaten/);
  // The analysed photo is kept on the entries and shown on the row.
  const groupPhoto = page.getByRole('listitem').filter({ has: group }).locator('img').first();
  await expect.poll(() => groupPhoto.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(192);
  await group.click();
  await expect(page.getByRole('list', { name: 'Zutaten von Reis mit Hähnchen' })).toContainText(
    'Reis gekocht',
  );

  // No saved meal, and the name reaches the server with the entries.
  await page.goto('/meals');
  await expect(page.getByText('Noch keine Meals')).toBeVisible();
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const r = await fetch('/api/sync/pull?since=0');
          const entries = (await r.json()).changes.filter(
            (c: { table: string }) => c.table === 'foodEntries',
          );
          return entries.map((c: { data: { groupName: string | null } }) => c.data.groupName);
        }),
      { timeout: 15_000 },
    )
    .toEqual(['Reis mit Hähnchen', 'Reis mit Hähnchen']);
});

test('a double tap on "Meal eintragen" logs the analysis once', async ({ page }) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  await page.route('**/api/ai/analyze', (r) =>
    r.fulfill({
      json: {
        analysisId: '00000000-0000-7000-8000-000000000003',
        dishName: 'Nudeln mit Pesto',
        items: [
          {
            name: 'Nudeln gekocht',
            grams: 250,
            confidence: 'high',
            preparation: null,
            packaged: false,
            searchTerms: [],
            candidates: [
              {
                food: {
                  id: 'bls:N',
                  source: 'bls',
                  sourceId: 'bls:N',
                  name: 'Nudeln gekocht',
                  nameEn: null,
                  brand: null,
                  group: null,
                  unit: 'g',
                  nutrients: { ENERCC: 150, PROT625: 5, CHO: 30, FAT: 1 },
                  portions: [],
                },
                score: 1,
              },
            ],
          },
        ],
        notes: null,
        model: 'claude-opus-5-5',
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
      },
    }),
  );
  await page.goto('/photo?meal=1');
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByRole('button', { name: 'Analysieren' }).click();
  await expect(nameTitle(page)).toBeVisible();
  // Two taps in one go (the second lands while the first still writes): both in the same task, because
  // Playwright's click would wait for the button to be enabled again, and a second separate dispatch can
  // come after the logged review is gone (no button left to click).
  const log = page.getByRole('button', { name: 'Eintragen', exact: true });
  await log.evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await expect(page.getByText('„Nudeln mit Pesto“ eingetragen')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^[^„]*Nudeln mit Pesto/ })).toHaveCount(1);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const r = await fetch('/api/sync/pull?since=0');
          return (await r.json()).changes.filter((c: { table: string }) => c.table === 'foodEntries').length;
        }),
      { timeout: 15_000 },
    )
    .toBe(1);
});

test('goals: muscle gain after two years starts with the template "Muskelaufbau"', async ({ page }) => {
  await register(page);
  await page.getByRole('radio', { name: 'Männlich' }).click();
  await page.getByLabel('Geburtsdatum').fill('1990-01-01');
  await page.getByLabel('Größe').fill('180');
  await page.getByLabel('Aktuelles Gewicht').fill('80');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Weiter' }).click();
  const goal = page.getByRole('radio', { name: /Ab 2 Jahren Krafttraining/ });
  await expect(goal).toContainText('+0,08 kg pro Woche');
  await goal.click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByRole('radio', { name: /Muskelaufbau/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByLabel('Protein')).toHaveValue('160'); // 2.0 g/kg × 80 kg
  await expect(page.getByText('Das sind 2 g Eiweiß pro kg Körpergewicht.')).toBeVisible();
  await page.getByRole('button', { name: 'Ziele speichern' }).click();
  await expect(page.getByText('Ziele gespeichert')).toBeVisible();
  // A fresh account has its goal: no offer to recalculate.
  await expect(page.getByRole('region', { name: 'Kalorienübersicht des Tages' })).toBeVisible();
  await expect(page.getByText('Neue Bedarfsrechnung')).toHaveCount(0);
  await page.goto('/settings/profile');
  await expect(page.getByRole('radio', { name: 'Muskeln aufbauen · ab 2 Jahren' })).toBeChecked();
});

test('macro templates: protein follows body weight', async ({ page }) => {
  await register(page);
  await page.getByRole('radio', { name: 'Männlich' }).click();
  await page.getByLabel('Geburtsdatum').fill('1990-01-01');
  await page.getByLabel('Größe').fill('180');
  await page.getByLabel('Aktuelles Gewicht').fill('80');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Weiter' }).click();
  // The default goal "Abnehmen" starts with "Diät / Muskelerhalt": 2.2 g/kg.
  await expect(page.getByRole('radio', { name: /Diät \/ Muskelerhalt/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByLabel('Protein')).toHaveValue('176');
  await page.getByRole('radio', { name: /Proteinreich/ }).click();
  await expect(page.getByLabel('Protein')).toHaveValue('160');
  await page.getByRole('radio', { name: /Eigene/ }).click();
  const proteinPerKg = page.getByLabel('Eiweiß', { exact: true });
  await proteinPerKg.fill('1,9');
  await expect(page.getByLabel('Protein')).toHaveValue('152'); // 1.9 g/kg × 80 kg
  // No cap on protein: 3.0 g/kg are 240 g.
  await proteinPerKg.fill('3');
  await expect(page.getByLabel('Protein')).toHaveValue('240');
  await proteinPerKg.fill('0,8');
  await page.getByRole('button', { name: 'Ziele speichern' }).click();
  await expect(page.getByText('Ziele gespeichert')).toBeVisible();

  await page.goto('/goals');
  await expect(page.getByRole('radio', { name: /Eigene/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByLabel('Eiweiß', { exact: true })).toHaveValue('0,8');
  await page.getByRole('radio', { name: /Low Carb/ }).click();
  await page.getByRole('button', { name: 'Makros übernehmen' }).click();
  const kcal = Number(await page.getByLabel('Kalorien', { exact: true }).inputValue());
  await expect(page.getByLabel('Kohlenh.')).toHaveValue(String(Math.round((kcal * 0.2) / 4)));
});

test('AI review: the hint stays editable, ↻ analyzes again (asking after changes)', async ({ page }) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  const result = (dish: string, name: string, grams: number) => ({
    analysisId: '00000000-0000-7000-8000-000000000002',
    dishName: dish,
    items: [
      {
        name,
        grams,
        confidence: 'high',
        preparation: null,
        packaged: false,
        searchTerms: [],
        candidates: [
          {
            food: {
              id: `bls:${name}`,
              source: 'bls',
              sourceId: name,
              name: `${name} gekocht`,
              nameEn: null,
              brand: null,
              group: null,
              unit: 'g',
              nutrients: { ENERCC: 150, PROT625: 5 },
              portions: [],
            },
            score: 1,
          },
        ],
      },
    ],
    notes: `Erkannt: ${dish}.`,
    model: 'claude-opus-5-5',
    usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
  });
  const hints: string[] = [];
  let release: (() => void) | null = null;
  await page.route('**/api/ai/analyze', async (r) => {
    const hint =
      r
        .request()
        .postDataBuffer()
        ?.toString('utf8')
        .match(/name="text"\r\n\r\n([^\r]*)/)?.[1] ?? '';
    hints.push(hint);
    if (hints.length === 1) return r.fulfill({ json: result('Nudeln mit Soße', 'Nudeln', 200) });
    // The second analysis waits until the test lets it finish (to see the busy state).
    await new Promise<void>((resolve) => (release = resolve));
    await r.fulfill({ json: result('Reis mit Gemüse', 'Reis', 150) });
  });

  await page.goto('/photo?meal=1');
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByLabel('Hinweis für die Analyse (optional)').fill('mit Butter');
  await page.getByRole('button', { name: 'Analysieren' }).click();
  await expect(nameTitle(page)).toBeVisible();

  // The hint of the preview is in the review, under the note of the AI.
  const hint = page.getByLabel('Hinweis für die Analyse', { exact: true });
  await expect(hint).toHaveValue('mit Butter');
  await expect(page.getByText('Erkannt: Nudeln mit Soße.')).toBeVisible();

  // After a change to the ingredients ↻ asks first; "Abbrechen" keeps everything.
  await page.getByLabel('Menge', { exact: true }).first().fill('180');
  await pickFromPage(page, 'Neu analysieren', { how: 'tap' });
  const ask = page.getByRole('dialog', { name: 'Neu analysieren?' });
  await expect(ask).toContainText('Das Ergebnis ersetzt die Zutaten');
  await ask.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByLabel('Menge', { exact: true }).first()).toHaveValue('180');

  // New hint, ↻, confirm: the review is greyed out under the overlay, ↻ is locked meanwhile.
  await hint.fill('ohne Butter, mit Reis');
  await pickFromPage(page, 'Neu analysieren', { how: 'tap' });
  await ask.getByRole('button', { name: 'Neu analysieren', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Analysiere Foto…' })).toBeVisible();
  // The head is locked too (the meal picker and the ⋯'s items share the `busy` of the review).
  const picker = page.getByRole('banner').getByRole('button', { name: /^Mahlzeit: / });
  await expect(picker).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Eintragen', exact: true })).toBeDisabled();
  await expect(hint).toBeDisabled();
  // The overlay shows before the request leaves: wait until the route has it (and set `release`).
  await expect.poll(() => hints).toEqual(['mit Butter', 'ohne Butter, mit Reis']);
  release!();

  // The new result replaces the rows; one queue item, the hint stays.
  await expect(page.getByText('Erkannt: Reis mit Gemüse.')).toBeVisible();
  await expect(page.getByLabel('Menge', { exact: true }).first()).toHaveValue('150');
  await expect(picker).toBeEnabled();
  await expect(page.getByLabel('Hinweis für die Analyse', { exact: true })).toHaveValue(
    'ohne Butter, mit Reis',
  );
  // Still one analysis in the list (replaced, not added).
  // The review has one way back (V13): the header's back arrow.
  await page.getByRole('button', { name: 'Zurück', exact: true }).click();
  await page.getByRole('button', { name: 'Offene Analysen (1)' }).click();
  await expect(page.getByText(/1 Lebensmittel erkannt/)).toHaveCount(1);
});

test('a photo taken offline shows in the diary right away and is logged once analysed', async ({
  page,
  context,
}) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  await page.goto('/photo?meal=1');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await context.setOffline(true);
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByRole('button', { name: 'Analysieren' }).click();

  // Offline: straight to the diary, where the photo waits in its meal without kcal.
  await expect(page.getByText(/^Offline gespeichert\./)).toBeVisible();
  await expect(page).toHaveURL(/\/\?date=|\/$/);
  const lunch = page.locator('section', {
    has: page.getByRole('heading', { level: 2, name: 'Mittagessen' }),
  });
  const waiting = lunch.getByRole('listitem').filter({ hasText: 'Foto-Analyse' });
  await expect(waiting).toContainText('Gespeichert, wird analysiert, sobald du online bist');
  await expect(waiting.getByLabel('noch keine Kalorien')).toBeVisible();
  await expect(lunch.getByRole('link', { name: /^Mittagessen/ })).toHaveCount(0);
  await expect.poll(() => waiting.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(192);

  // Back online the analysis runs and the result is logged by itself, as a normal group.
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
  let serverDown = true;
  await page.route('**/api/ai/analyze', (r) =>
    serverDown
      ? r.fulfill({ status: 500, json: { error: 'Analyse nicht möglich' } })
      : r.fulfill({
          json: {
            analysisId: '00000000-0000-7000-8000-000000000008',
            dishName: 'Reis mit Hähnchen',
            items: [item('Reis gekocht', 'bls:R', 130, 200), item('Hähnchenbrust', 'bls:H', 110, 150)],
            notes: null,
            model: 'claude-opus-5-5',
            usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
          },
        }),
  );
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  // A failed analysis stays in the diary: swipe deletes it (with undo), "Wiederholen" runs it again.
  const retry = lunch.getByRole('button', { name: 'Wiederholen' });
  await expect(retry).toBeVisible();
  await swipeLeft(page, 'Foto-Analyse');
  await page.getByRole('button', { name: 'Foto-Analyse löschen' }).click();
  await expect(waiting).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(retry).toBeVisible();
  await expect.poll(() => waiting.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(192);
  serverDown = false;
  await retry.click();
  await expect(page.getByText('„Reis mit Hähnchen“ analysiert und eingetragen')).toBeVisible();
  await expect(waiting).toHaveCount(0);
  await expect(lunch.getByText('Reis mit Hähnchen', { exact: true })).toBeVisible();
  await expect(lunch.getByRole('link', { name: /^Mittagessen/ })).toContainText('425 kcal');
  // Nothing is left to review on the food page.
  await page.goto('/photo?meal=1');
  await expect(page.getByRole('button', { name: /Lebensmittel erkannt/ })).toHaveCount(0);
});

test('a photo taken offline for a new meal waits in it and creates it once analysed', async ({
  page,
  context,
}) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  await page.goto('/photo?dm=new');
  const picker = page.getByRole('button', { name: /^Mahlzeit: / });
  await expect(picker).toContainText('Frühstück');
  await expect(picker).toContainText('Neu');
  await context.setOffline(true);
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByRole('button', { name: 'Analysieren' }).click();
  await expect(page.getByText(/^Offline gespeichert\./)).toBeVisible();

  const breakfast = page.locator('section', {
    has: page.getByRole('heading', { level: 2, name: 'Frühstück' }),
  });
  const waiting = breakfast.getByRole('listitem').filter({ hasText: 'Foto-Analyse' });
  await expect(waiting).toContainText('Gespeichert, wird analysiert, sobald du online bist');

  // The "+" of the tab bar stays in the meal the photo waits in: its name and time are fixed already.
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Eintragen', exact: true })
    .getByRole('button', { name: 'Essen eintragen' })
    .click();
  await expect(picker).toContainText('Frühstück');
  await expect(picker).not.toContainText('Neu');
  const time = (await picker.textContent())!.match(/\d\d:\d\d/)![0];
  await page.goBack();

  await page.route('**/api/ai/analyze', (r) =>
    r.fulfill({
      json: {
        analysisId: '00000000-0000-7000-8000-00000000000a',
        dishName: 'Porridge',
        items: [
          {
            name: 'Porridge',
            grams: 200,
            confidence: 'high',
            preparation: null,
            packaged: false,
            searchTerms: [],
            candidates: [
              {
                food: {
                  id: 'bls:P',
                  source: 'bls',
                  sourceId: 'P',
                  name: 'Porridge',
                  nameEn: null,
                  brand: null,
                  group: null,
                  unit: 'g',
                  nutrients: { ENERCC: 100, PROT625: 5, CHO: 15, FAT: 2 },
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
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('„Porridge“ analysiert und eingetragen')).toBeVisible();
  await expect(waiting).toHaveCount(0);
  await expect(breakfast.getByText('Porridge', { exact: true })).toBeVisible();

  // The meal now exists with the name and time it got when the photo was queued.
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Eintragen', exact: true })
    .getByRole('button', { name: 'Essen eintragen' })
    .click();
  await expect(picker).toContainText('Frühstück');
  await expect(picker).toContainText(time);
});

test('leaving during the analysis goes to the diary; the result is logged there, the review never opens', async ({
  page,
}) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  const result = (dish: string) => ({
    analysisId: '00000000-0000-7000-8000-000000000009',
    dishName: dish,
    items: [
      {
        name: dish,
        grams: 200,
        confidence: 'high',
        preparation: null,
        packaged: false,
        searchTerms: [],
        candidates: [
          {
            food: {
              id: `bls:${dish}`,
              source: 'bls',
              sourceId: dish,
              name: dish,
              nameEn: null,
              brand: null,
              group: null,
              unit: 'g',
              nutrients: { ENERCC: 100, PROT625: 5 },
              portions: [],
            },
            score: 1,
          },
        ],
      },
    ],
    notes: null,
    model: 'claude-opus-5-5',
    usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
  });
  // Each analysis waits until the test lets it answer.
  const releases: (() => void)[] = [];
  let photos = 0;
  await page.route('**/api/ai/analyze', async (r) => {
    photos = (
      r
        .request()
        .postDataBuffer()
        ?.toString('latin1')
        .match(/name="image"/g) ?? []
    ).length;
    const dish = releases.length === 0 ? 'Linsensuppe' : 'Tomatensuppe';
    await new Promise<void>((resolve) => releases.push(resolve));
    await r.fulfill({ json: result(dish) });
  });
  const lunch = page.locator('section', {
    has: page.getByRole('heading', { level: 2, name: 'Mittagessen' }),
  });

  // 1. The back arrow: straight to the diary, the photo waits there as "Wird analysiert…".
  await page.goto('/photo?meal=1');
  await page
    .locator('input[type=file]:not([capture])')
    .setInputFiles(['public/pwa-192x192.png', 'public/pwa-512x512.png']);
  await expect(page.getByRole('button', { name: 'Analysieren (2 Fotos)' })).toBeVisible();
  await page.getByRole('button', { name: 'Analysieren (2 Fotos)' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Analysiere Foto…' })).toBeVisible();
  await expect.poll(() => releases.length).toBe(1);
  expect(photos).toBe(2);
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(/\/(\?date=.*)?$/);
  const waiting = lunch.getByRole('listitem').filter({ hasText: 'Foto-Analyse' });
  await expect(waiting).toContainText('Wird analysiert…');
  await expect(waiting.getByLabel('2 Fotos')).toBeVisible();
  releases[0]!();
  await expect(page.getByText('„Linsensuppe“ analysiert und eingetragen')).toBeVisible();
  await expect(lunch.getByText('Linsensuppe', { exact: true })).toBeVisible();
  await expect(lunch.getByLabel('2 Fotos')).toBeVisible();
  await expect(page).not.toHaveURL(/review=/);
  await expect(nameTitle(page)).toHaveCount(0);

  // 2. Browser back (the swipe on the iPhone) works the same; in the app, not a new page load.
  await addFoodTo(page, 'Mittagessen');
  await expect(page).toHaveURL(/\/photo/);
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByRole('button', { name: 'Analysieren' }).click();
  await expect.poll(() => releases.length).toBe(2);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/photo/);
  releases[1]!();
  await expect(page.getByText('„Tomatensuppe“ analysiert und eingetragen')).toBeVisible();
  await expect(page).not.toHaveURL(/\/photo/);
  await expect(nameTitle(page)).toHaveCount(0);
});

test('several photos: preview, review and diary group editor add photos, ↻ sends all of them', async ({
  page,
}) => {
  await register(page);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({ json: { enabled: true, model: 'claude-opus-5-5' } }),
  );
  const sent: number[] = [];
  await page.route('**/api/ai/analyze', (r) => {
    sent.push(
      (
        r
          .request()
          .postDataBuffer()
          ?.toString('latin1')
          .match(/name="image"/g) ?? []
      ).length,
    );
    return r.fulfill({
      json: {
        analysisId: `00000000-0000-7000-8000-00000000001${sent.length}`,
        dishName: 'Schnitzel mit Tiramisu',
        items: [
          {
            name: 'Schnitzel',
            grams: 180,
            confidence: 'high',
            preparation: 'gebraten',
            packaged: false,
            searchTerms: [],
            candidates: [
              {
                food: {
                  id: 'bls:S',
                  source: 'bls',
                  sourceId: 'S',
                  name: 'Schnitzel paniert',
                  nameEn: null,
                  brand: null,
                  group: null,
                  unit: 'g',
                  nutrients: { ENERCC: 220, PROT625: 20 },
                  portions: [],
                },
                score: 1,
              },
            ],
          },
        ],
        notes: null,
        model: 'claude-opus-5-5',
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
      },
    });
  });
  async function addInSheet(title: string, file: string) {
    const sheet = page.getByRole('dialog', { name: title });
    await expect(sheet).toBeVisible();
    await sheet.locator('input[type=file]').setInputFiles(file);
    await sheet.getByRole('button', { name: 'Hinzufügen (1 Foto)' }).click();
    await expect(sheet).toHaveCount(0);
  }

  // Preview: a second photo through "+", one call with both.
  await page.goto('/photo?meal=1');
  await page.locator('input[type=file]:not([capture])').setInputFiles('public/pwa-192x192.png');
  await page.getByRole('button', { name: 'Fotos hinzufügen' }).click();
  await addInSheet('Fotos hinzufügen', 'public/pwa-512x512.png');
  await page.getByRole('button', { name: 'Analysieren (2 Fotos)' }).click();
  await expect(nameTitle(page)).toBeVisible();
  expect(sent).toEqual([2]);
  await expect(page.getByRole('button', { name: /^Foto \d anzeigen$/ })).toHaveCount(2);

  // Review: a third photo waits as "Neu" until ↻.
  await page.getByRole('button', { name: 'Fotos hinzufügen' }).click();
  await addInSheet('Fotos hinzufügen', 'public/pwa-192x192.png');
  await expect(page.getByText('1 Foto noch nicht analysiert')).toBeVisible();
  // The badge on the photo; the meal select of the review can say "Neu" too.
  const newPhotoBadge = page.locator('span.pointer-events-none', { hasText: /^Neu$/ });
  await expect(newPhotoBadge).toBeVisible();
  await pickFromPage(page, 'Neu analysieren', { how: 'tap' });
  await expect.poll(() => sent).toEqual([2, 3]);
  await expect(newPhotoBadge).toHaveCount(0);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();

  // Diary: one group row with three photos.
  const lunch = page.locator('section', {
    has: page.getByRole('heading', { level: 2, name: 'Mittagessen' }),
  });
  await expect(lunch.getByLabel('3 Fotos')).toBeVisible();
  await lunch.getByRole('link', { name: 'Schnitzel mit Tiramisu' }).click();

  // Group editor: all photos, one more is kept as a draft and sent with ↻.
  await expect(page.getByRole('button', { name: /^Foto \d anzeigen$/ })).toHaveCount(3);
  await page.getByRole('button', { name: 'Foto aufnehmen oder wählen' }).click();
  await addInSheet('Foto aufnehmen oder wählen', 'public/pwa-512x512.png');
  await expect(page.getByRole('button', { name: /^Foto \d anzeigen$/ })).toHaveCount(4);
  await pickFromPage(page, 'Neu analysieren', { how: 'tap' });
  const redo = page.getByRole('dialog', { name: 'Neu analysieren?' });
  await expect(redo).toContainText('Das Ergebnis ersetzt die Zutaten');
  await redo.getByRole('button', { name: 'Neu analysieren', exact: true }).click();
  await expect.poll(() => sent).toEqual([2, 3, 4]);
  await expect(page.getByText('Analyse fertig', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(lunch.getByLabel('4 Fotos')).toBeVisible();

  // All four reach the server with the next sync.
  await page
    .getByRole('button', { name: /^Synchronisiert|^Sync/ })
    .first()
    .click();
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const dbs = await indexedDB.databases();
        const name = dbs.find((d) => d.name?.startsWith('ft-user-'))!.name!;
        const db = await new Promise<IDBDatabase>((resolve) => {
          const req = indexedDB.open(name);
          req.onsuccess = () => resolve(req.result);
        });
        const rows = await new Promise<{ uploaded: number }[]>((resolve) => {
          const req = db.transaction('photos').objectStore('photos').getAll();
          req.onsuccess = () => resolve(req.result as { uploaded: number }[]);
        });
        db.close();
        return rows.filter((r) => r.uploaded === 1).length;
      }),
    )
    .toBe(4);
});

test('clipboard: swipe right copies a diary row, paste into other meals and days, save as meal, clear', async ({
  page,
}) => {
  await register(page);
  await quickAdd(page, 2, 'Tee', '5');
  await quickAdd(page, 3, 'Nüsse', '100');
  await quickAdd(page, 0, 'Joghurt', '150');
  await quickAdd(page, 0, 'Beeren', '50');
  await saveDiaryMeal(page, 'Frühstück', 'Bowl');
  // Log the saved meal into Mittagessen: one group row "Bowl".
  await page.goto('/add?meal=1&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  const bowlRows = page.getByRole('link', { name: 'Bowl', exact: true });
  await expect(bowlRows).toHaveCount(1);

  // Nothing copied yet: no paste item in a meal's ⋯, no clipboard in the diary head's ⋯.
  const dayMenu = () => page.getByRole('button', { name: 'Aktionen für den Tag' });
  await dayMenu().tap();
  expect(await menuItems(page)).toEqual(['Tag teilen']);
  await expect(page.getByRole('menu').getByText('Kopiert')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await swipeRight(page, bowlRows.first());
  await expect(page.getByText('„Bowl“ kopiert')).toBeVisible();
  // The swipe did not open the group editor.
  await expect(page).not.toHaveURL(/diary-group/);
  for (const meal of ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks']) {
    await page.getByRole('button', { name: `Aktionen für ${meal}` }).tap();
    // Third after "Essen eintragen" and "Wie gestern eintragen" (none here: no day before).
    expect((await menuItems(page)).slice(0, 2)).toEqual(['Essen eintragen', '„Bowl“ einfügen']);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  }
  // Head order: cloud, then the one ⋯ last; the clipboard is the group after "Tag teilen", its red item last.
  const xOf = async (name: string | RegExp) =>
    (await page.getByRole('banner').getByRole('button', { name }).boundingBox())!.x;
  expect(await xOf(/synchronisier|Änderung/i)).toBeLessThan(await xOf('Aktionen für den Tag'));
  await dayMenu().tap();
  await expect(page.getByRole('menu').getByText('Kopiert')).toBeVisible();
  expect(await menuItems(page)).toEqual(['Tag teilen', 'Als Meal speichern', 'Zwischenablage leeren']);
  await page.keyboard.press('Escape');

  // Paste into Abendessen, undo, paste again.
  await pasteInto(page, 'Abendessen', 'Bowl', { how: 'tap' });
  await expect(page.getByText('„Bowl“ in Abendessen eingetragen')).toBeVisible();
  await expect(bowlRows).toHaveCount(2);
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: '„Bowl“ in Abendessen eingetragen' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(bowlRows).toHaveCount(1);
  await pasteInto(page, 'Abendessen', 'Bowl');
  await expect(bowlRows).toHaveCount(2);

  // The clipboard survives a reload and stays filled after pasting: paste on the day before.
  await page.reload();
  await shiftDay(page, -1);
  await pasteInto(page, 'Frühstück', 'Bowl');
  await expect(bowlRows).toHaveCount(1);
  await expect(page.getByRole('button', { name: '2 Zutaten von Bowl' })).toBeVisible();

  // One ingredient of an expanded group copies only that ingredient, pasted as a plain entry.
  await page.getByRole('button', { name: '2 Zutaten von Bowl' }).click();
  await swipeRight(page, 'Beeren');
  await expect(page.getByText('„Beeren“ kopiert')).toBeVisible();
  await dayMenu().click();
  const menu = page.getByRole('menu');
  await expect(menu.getByText('Beeren', { exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Als Meal speichern' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await pasteInto(page, 'Frühstück', 'Beeren');
  await expect(page.getByText('„Beeren“ in Frühstück eingetragen')).toBeVisible();
  await expect(page.getByRole('button', { name: '1 Zutat von Beeren' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Beeren/ })).toHaveCount(2);

  // Copy the group again and save it as a meal from the head menu.
  await swipeRight(page, bowlRows.first());
  await expect(page.getByText('„Bowl“ kopiert')).toBeVisible();
  await pickFromHead(page, 'Aktionen für den Tag', 'Als Meal speichern');
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await expect(dialog.getByLabel('Name')).toHaveValue('Bowl');
  await dialog.getByLabel('Name').fill('Bowl Kopie');
  await dialog.getByRole('button', { name: 'Meal speichern' }).click();
  await expect(page.getByText('„Bowl Kopie“ gespeichert')).toBeVisible();

  // Clearing removes the paste items and the clipboard group.
  await pickFromHead(page, 'Aktionen für den Tag', 'Zwischenablage leeren', { how: 'tap' });
  await expect(page.getByText('Zwischenablage geleert')).toBeVisible();
  await dayMenu().click();
  expect(await menuItems(page)).toEqual(['Tag teilen']);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Aktionen für Frühstück' }).click();
  await expect(page.getByRole('menuitem', { name: /einfügen$/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.goto('/meals');
  await expect(page.getByText('Bowl Kopie', { exact: true })).toBeVisible();
});
