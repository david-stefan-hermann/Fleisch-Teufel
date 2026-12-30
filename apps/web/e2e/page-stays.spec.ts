import { resolve } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { appDay } from './days';
import { seedHistory } from './historySeed';
import { openSeeded } from './openSeeded';

/*
 * A choice on a page leaves the page where it is: another photo of the day, a period without values, an
 * answered suggestion.
 */

const IMAGE = resolve(import.meta.dirname, '../test/fixtures/exif/jpeg-no-exif.jpg');

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).tap();
  await page
    .getByLabel('E-Mail')
    .fill(`stays-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).tap();
  await expect(page).toHaveURL(/\/onboarding$/);
}

const card = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) });
const height = async (l: Locator) => (await l.boundingBox())!.height;

test('another photo of the same day keeps the scroll position', async ({ page }) => {
  await register(page);
  await seedHistory(page, {
    days: 20,
    photos: [
      { ago: 2, pose: 'Vorne', time: '07:30' },
      { ago: 2, pose: 'Seite', time: '07:31' },
    ],
    images: [IMAGE],
  });
  const strip = page.getByRole('list', { name: 'Fotos dieses Tages' });
  await openSeeded(page, '/progress/photos/seed-photo-0', strip);
  // Where the finger is: the strip low on the screen, the page scrolled.
  await strip.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(50);
  await strip.getByRole('button', { name: /Seite/ }).tap();
  await expect(page).toHaveURL(/seed-photo-1$/);
  await expect(strip.getByRole('button', { name: /Seite/ })).toHaveAttribute('aria-current', 'true');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBe(y);
});

test('a period without values keeps the height of the page', async ({ page }) => {
  await register(page);
  await seedHistory(page, { days: 60, photos: [], images: [] });
  // The last ten days hold nothing.
  const from = await appDay(page, -10);
  await page.evaluate(async (from) => {
    const now = Date.now() + 1000;
    const records: unknown[] = [];
    for (let i = 0; i <= 11; i++) {
      const d = new Date(`${from}T12:00:00`);
      d.setDate(d.getDate() + i);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      records.push({
        table: 'weightEntries',
        data: { id: `w:${date}`, updatedAt: now, deleted: true, date, kg: 90 },
      });
      for (const meal of [0, 1])
        records.push({
          table: 'foodEntries',
          data: {
            id: `e2e-${date}-${meal}`,
            updatedAt: now,
            deleted: true,
            date,
            meal,
            loggedAt: now,
            foodId: null,
            source: 'quick',
            name: 'Weg',
            brand: null,
            grams: null,
            portionLabel: null,
            portionGrams: null,
            quantity: 1,
            per100: null,
            nutrients: {},
            mealId: null,
            aiAnalysisId: null,
          },
        });
    }
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    if (!r.ok) throw new Error(`push ${r.status}`);
  }, from);

  const weight = card(page, 'Gewichtsverlauf');
  await openSeeded(page, '/progress?range=30', weight.getByTestId('chart-legend').first());
  const full = await height(weight);
  await weight.getByRole('radio', { name: '7 T' }).tap();
  await expect(weight.getByText('Keine Werte in diesem Zeitraum')).toBeVisible();
  await expect(weight.getByRole('button', { name: 'Prognose' })).toBeVisible();
  expect(await height(weight)).toBe(full);
  // An open forecast stays and can be used: it does not depend on a weigh-in in the period.
  await weight.getByRole('button', { name: 'Prognose' }).tap();
  const day = weight.getByRole('slider', { name: 'Tag der Prognose' });
  await expect(day).toBeVisible();
  await weight.getByRole('radio', { name: '30 T' }).tap();
  await expect(weight.getByText('Keine Werte in diesem Zeitraum')).toBeHidden();
  await weight.getByRole('radio', { name: '7 T' }).tap();
  await expect(weight.getByText('Keine Werte in diesem Zeitraum')).toBeVisible();
  await expect(day).toBeVisible();

  // The reports: a week with values against this one without, for charts with one and with several series.
  const overview = page.locator('section').first();
  const chart = card(page, 'Verlauf');
  for (const metric of ['kcal', 'macros', 'weight']) {
    const measure = async (query: string, empty: boolean) => {
      await page.goto(`/reports?metric=${metric}${query}`);
      await expect(chart).toBeVisible();
      await expect(chart.getByText('Keine Daten in diesem Zeitraum')).toHaveCount(empty ? 1 : 0);
      await expect(overview.getByText('Keine Einträge in diesem Zeitraum')).toHaveCount(empty ? 1 : 0);
      return [await height(overview), await height(chart)];
    };
    const filled = await measure(`&end=${await appDay(page, -21)}`, false);
    expect(await measure('', true), metric).toEqual(filled);
  }
});

test('an answered suggestion keeps the height of its card', async ({ page }) => {
  await register(page);
  await seedHistory(page, { days: 40, photos: [], images: [] });
  const need = card(page, 'Bedarf am Tag');
  const later = need.getByRole('button', { name: 'Später' });
  await openSeeded(page, '/progress', later);
  const before = await height(need);
  await need.getByRole('button', { name: /^Ziel auf/ }).tap();
  await expect(need.getByText(/passt dazu$/)).toBeVisible();
  await expect(later).toBeHidden();
  expect(await height(need)).toBe(before);
});
