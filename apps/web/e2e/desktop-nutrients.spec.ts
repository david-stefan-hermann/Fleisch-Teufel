import { expect, test, type Page } from '@playwright/test';
import { deskAccount, navLink } from './deskAccount';
import { appDay } from './days';

/** The nutrients of the desktop variant: targets by the profile, data shares, the chosen nutrient, the export. */

/** Two meals of yesterday from another device: one says how much vitamin C it has, the other does not. */
async function seedVitamins(page: Page) {
  const date = await appDay(page, -1);
  await page.evaluate(async (date) => {
    const food = (id: string, name: string, meal: number, nutrients: Record<string, number>) => ({
      table: 'foodEntries',
      data: {
        id,
        updatedAt: Date.now(),
        deleted: false,
        date,
        meal,
        loggedAt: new Date(`${date}T12:00:00`).getTime() + meal * 3_600_000,
        foodId: null,
        source: 'quick',
        name,
        brand: null,
        grams: 200,
        portionLabel: null,
        portionGrams: null,
        quantity: 1,
        per100: null,
        nutrients,
        mealId: null,
        aiAnalysisId: null,
      },
    });
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        records: [
          food('n-paprika', 'Paprika', 0, { ENERCC: 1000, VITC: 250, VITD: 1 }),
          food('n-riegel', 'Riegel', 1, { ENERCC: 1000 }),
        ],
      }),
    });
    if (!r.ok) throw new Error(`push ${r.status}`);
  }, date);
}

const table = (page: Page) => page.getByRole('table', { name: 'Nährstoffe' });
const row = (page: Page, name: string) => table(page).getByRole('row', { name, exact: true });

test('vitamins against the reference values of the profile, only as far as the data tell', async ({
  page,
}) => {
  await deskAccount(page, null);
  await page.goto('/settings/profile');
  await page.getByLabel('Geburtsdatum').fill('1990-05-01');
  await page.getByLabel('Größe').fill('180');
  await page.getByRole('radio', { name: 'Männlich' }).click();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await seedVitamins(page);
  await page.goto('/overview');
  await navLink(page, 'Nährstoffe').click();
  await expect(row(page, 'Vitamin C')).toContainText('mind. 110', { timeout: 30_000 });
  await expect(row(page, 'Vitamin C')).toContainText('1 von 1');
  await expect(row(page, 'Vitamin C')).toContainText('50 %');
  // Half of the kcal say nothing about vitamin D: below the value is not "too little".
  await expect(row(page, 'Vitamin D')).not.toContainText('0 von');
  await expect(page.getByText('50 % der gegessenen kcal mit Angaben zu Vitaminen')).toBeVisible();

  await row(page, 'Vitamin C').click();
  const detail = page.getByRole('complementary', { name: 'Vitamin C' });
  await expect(detail).toContainText('DGE-Referenzwert, Nichtraucher');
  await expect(detail.getByText('Paprika')).toBeVisible();
  await expect(detail.getByText('Riegel')).toHaveCount(0);

  await page.getByRole('button', { name: 'Export' }).click();
  await expect(page.getByRole('button', { name: 'Tageswerte' })).toBeVisible();
});

test('search and filter; without profile the amount alone', async ({ page }) => {
  await deskAccount(page);
  await page.goto('/nutrients');
  await expect(row(page, 'Kalorien')).toContainText('2.050', { timeout: 30_000 });
  await expect(row(page, 'Vitamin C')).toContainText(/Vitamin C\u2013/);
  await page.getByRole('searchbox', { name: 'Nährstoff suchen' }).fill('vitamin');
  await expect(row(page, 'Kalorien')).toHaveCount(0);
  await expect(row(page, 'Vitamin A')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Nährstoff suchen' }).fill('gibt es nicht');
  await expect(table(page)).toContainText('Nichts gefunden');
});

test('a narrow window shows the reports', async ({ page }) => {
  await deskAccount(page);
  await page.goto('/nutrients');
  await expect(table(page)).toBeVisible({ timeout: 30_000 });
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page).toHaveURL((u) => u.pathname === '/reports');
});
