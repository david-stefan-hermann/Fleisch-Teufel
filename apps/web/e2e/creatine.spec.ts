import { expect, test, type Locator, type Page } from '@playwright/test';
import { appDay } from './days';
import { dialogsGone } from './layers';

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`creatine-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

/** "5. Dez." of the app's day `offset` days from today, as the app writes it. */
async function dayMonth(page: Page, offset: number): Promise<string> {
  const iso = await appDay(page, offset);
  return page.evaluate(
    (d) =>
      new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00`)),
    iso,
  );
}

/** 40 days up to today with two meals and a weigh-in each, and a kcal goal: the expenditure card has an estimate. */
async function seedDays(page: Page) {
  await page.evaluate(async () => {
    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const now = Date.now();
    const records: unknown[] = [];
    let first = '';
    for (let i = 40; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const date = iso(d);
      first ||= date;
      records.push({
        table: 'weightEntries',
        data: {
          id: `w:${date}`,
          updatedAt: now,
          deleted: false,
          date,
          kg: 88 - (40 - i) * 0.09 + (i % 3) * 0.1,
        },
      });
      for (const meal of [0, 1])
        records.push({
          table: 'foodEntries',
          data: {
            id: `e2e-${date}-${meal}`,
            updatedAt: now,
            deleted: false,
            date,
            meal,
            loggedAt: d.getTime() + meal * 3_600_000,
            foodId: null,
            source: 'quick',
            name: meal ? 'Abendessen' : 'Mittagessen',
            brand: null,
            grams: null,
            portionLabel: null,
            portionGrams: null,
            quantity: 1,
            per100: null,
            nutrients: { ENERCC: 900 },
            mealId: null,
            aiAnalysisId: null,
          },
        });
    }
    records.push({
      table: 'goals',
      data: {
        id: `g:${first}`,
        updatedAt: now,
        deleted: false,
        validFrom: first,
        days: Array.from({ length: 7 }, () => ({ kcal: 1500, proteinG: 150, fatG: 50, carbsG: 110 })),
        micros: {},
      },
    });
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    if (!r.ok) throw new Error(`push ${r.status}`);
  });
}

async function swipeLeft(page: Page, row: Locator) {
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = Math.min(box.x + 200, page.viewportSize()!.width - 30);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const dx of [10, 40, 80, 120, 160]) await page.mouse.move(x - dx, y);
  await page.mouse.up();
}

test('Mehr → Kreatin: a loading phase is logged, edited, given own water, deleted and restored; the progress card holds', async ({
  page,
}) => {
  await register(page);
  await seedDays(page);
  // Without a phase the card suggests a target.
  await page.goto('/progress');
  await expect(page.getByRole('button', { name: /^Ziel auf .* setzen$/ })).toBeVisible();
  // "Tag abschließen" calculates with the same measured value.
  const need = page.locator('section', { has: page.getByRole('heading', { name: 'Bedarf am Tag' }) });
  const kcal = /[\d.]+(?=\s±\s)/.exec((await need.locator('dl').first().textContent())!)![0];
  await page.goto(`/day/${await appDay(page)}/complete`);
  await expect(page.getByText(`Erhaltungsbedarf ${kcal} kcal`)).toBeVisible();
  await page.goto('/more');
  await page.getByRole('link', { name: /^Kreatin/ }).click();
  await expect(page).toHaveURL(/\/settings\/creatine$/);
  await expect(page.getByText('Noch keine Phasen')).toBeVisible();

  await page.getByRole('button', { name: 'Neue Phase' }).click();
  const dialog = page.getByRole('dialog', { name: 'Kreatin-Phase' });
  await dialog.getByLabel('Beginn').fill(await appDay(page, -2));
  await expect(dialog.getByText(`bis ${await dayMonth(page, 4)}`)).toBeVisible();
  await expect(dialog.getByText(`bis ${await dayMonth(page, 7)}`)).toBeVisible();
  await expect(dialog.getByText(`wird ab ${await dayMonth(page, 15)} berechnet`)).toBeVisible();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole('button', { name: /^Ladephase/ });
  await expect(row).toContainText('Tag 3 von 7');

  // Editing changes the duration.
  await row.click();
  await dialog.getByLabel('Dauer').fill('5');
  await expect(dialog.getByText(`bis ${await dayMonth(page, 2)}`)).toBeVisible();
  await dialog.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(row).toContainText('Tag 3 von 5');

  // Own water: marked, the link takes the computed one again; out of range locks the main button.
  await row.click();
  await dialog.getByLabel('Wasser').fill('1,5');
  await expect(dialog.getByRole('button', { name: 'Berechneten Wert verwenden' })).toBeVisible();
  await dialog.getByLabel('Wasser').fill('6');
  await expect(dialog.getByText('0 bis 5 kg')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Änderungen übernehmen' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Berechneten Wert verwenden' }).click();
  await expect(dialog.getByText('0 bis 5 kg')).toBeHidden();
  await dialog.getByLabel('Wasser').fill('1,5');
  await dialog.getByRole('button', { name: 'Änderungen übernehmen' }).click();
  await expect(row).toContainText('geändert');

  // Swipe and the red button delete, undo brings it back.
  await dialogsGone(page);
  await swipeLeft(page, row);
  await page.getByRole('button', { name: /^Ladephase vom .* löschen$/ }).click();
  await expect(page.getByText('Ladephase gelöscht')).toBeVisible();
  await expect(page.getByText('Noch keine Phasen')).toBeVisible();
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: 'Ladephase gelöscht' })
    .getByRole('button', { name: 'Rückgängig' })
    .click();
  await expect(row).toContainText('Tag 3 von 5');
  await expect(row).toContainText('geändert');

  // The red trash in the dialog's head deletes at once too, with undo.
  await row.click();
  await dialog.getByRole('button', { name: 'Phase löschen' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Noch keine Phasen')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).last().click();
  await expect(row).toContainText('Tag 3 von 5');

  // Mehr names the running phase.
  await page.goto('/more');
  await expect(page.getByRole('link', { name: /^Kreatin/ })).toContainText(
    `Ladephase bis ${await dayMonth(page, 2)}`,
  );

  // The progress card holds the estimate: no suggestion, the next one dated, a row to the page.
  await page.goto('/progress');
  await expect(page.getByText(`Neuer Vorschlag ab ${await dayMonth(page, 13)}`)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Ziel auf .* setzen$/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Kreatin-Ladephase · Tag 3 von 5' }).click();
  await expect(page).toHaveURL(/\/settings\/creatine$/);
});
