import { expect, test, type Page } from '@playwright/test';

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`chart-touch-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

/** Weigh-ins every other day over the last 20 days, each with another weight. */
async function seedWeights(page: Page) {
  await page.evaluate(async () => {
    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const now = Date.now();
    const records: unknown[] = [];
    for (let i = 20; i >= 2; i -= 2) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const date = iso(d);
      records.push({
        table: 'weightEntries',
        data: { id: `w:${date}`, updatedAt: now, deleted: false, date, kg: 80 + i * 0.1 },
      });
    }
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    if (!r.ok) throw new Error(`push ${r.status}`);
  });
}

test('weight chart: a finger sliding sideways moves the day, a vertical swipe does not', async ({ page }) => {
  await register(page);
  await seedWeights(page);
  await page.goto('/progress');
  const chart = page.getByRole('img', { name: /^Gewicht der letzten 30 Tage/ });
  await expect(chart).toBeVisible();
  // The legend names the chosen day (the newest without one) above the values of that day.
  const day = page.getByTestId('chart-legend').locator('[data-slot=legend-title]');
  await expect(day).not.toHaveText('');
  await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const over = (await page.locator('figure.ft-chart .u-over').first().boundingBox())!;

  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const y = over.y + over.height / 2;

  // Sideways from the right half to the left: the legend follows the finger and stays after lifting it.
  const before = await day.textContent();
  const x0 = over.x + over.width * 0.8;
  const x1 = over.x + over.width * 0.2;
  await touch('touchStart', x0, y);
  for (let i = 1; i <= 10; i++) await touch('touchMove', x0 + ((x1 - x0) * i) / 10, y);
  await touch('touchEnd');
  await expect(day).not.toHaveText(before ?? '');
  const scrubbed = await day.textContent();
  await page.waitForTimeout(300);
  await expect(day).toHaveText(scrubbed ?? '');

  // Up and down only: the chosen day stays.
  const xs = over.x + over.width * 0.9;
  await touch('touchStart', xs, y);
  for (let i = 1; i <= 10; i++) await touch('touchMove', xs, y - i * 6);
  await touch('touchEnd');
  await page.waitForTimeout(300);
  await expect(day).toHaveText(scrubbed ?? '');
});

test('weight chart: the period sits under the title, a legend entry switches its series', async ({
  page,
}) => {
  await register(page);
  await seedWeights(page);
  await page.goto('/progress');
  const range = page.getByRole('radiogroup', { name: 'Zeitraum' });
  await expect(range.getByRole('radio', { name: '30 T' })).toHaveAttribute('aria-checked', 'true');
  // Full width of the card, under its title.
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Gewichtsverlauf' }) });
  const [cardBox, rangeBox] = [(await card.boundingBox())!, (await range.boundingBox())!];
  expect(rangeBox.width).toBeGreaterThan(cardBox.width - 40);
  await range.getByRole('radio', { name: '7 T' }).click();
  await expect(page.getByRole('img', { name: /^Gewicht der letzten 7 Tage/ })).toBeVisible();

  // A legend entry is a 44 px button that hides and shows its series.
  const mean = page.getByTestId('chart-legend').getByRole('button', { name: /7-Tage-Mittel/ });
  await expect(mean).toHaveAttribute('aria-pressed', 'true');
  expect((await mean.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await mean.click();
  await expect(mean).toHaveAttribute('aria-pressed', 'false');
  await mean.click();
  await expect(mean).toHaveAttribute('aria-pressed', 'true');
});
