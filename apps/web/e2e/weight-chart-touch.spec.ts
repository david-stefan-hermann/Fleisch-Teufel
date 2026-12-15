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
  const day = page.locator('figure.ft-chart .u-legend .u-series').first().locator('.u-value');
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
