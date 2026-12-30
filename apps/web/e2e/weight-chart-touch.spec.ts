import { expect, test, type Page } from '@playwright/test';
import { createAccount } from './account';
import { seedHistory } from './historySeed';

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await createAccount(page, 'chart-touch');
}

/** Real touch events, as the browser gets them from a finger. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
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

  const touch = await finger(page);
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
  const mean = page.getByTestId('chart-legend').getByRole('button', { name: /^Trend/ });
  await expect(mean).toHaveAttribute('aria-pressed', 'true');
  expect((await mean.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await mean.click();
  await expect(mean).toHaveAttribute('aria-pressed', 'false');
  await mean.click();
  await expect(mean).toHaveAttribute('aria-pressed', 'true');
});

test('weight chart: its lines begin and end at the edges, a finger there finds real days', async ({
  page,
}) => {
  await register(page);
  await seedWeights(page);
  await page.goto('/progress');
  await page.getByRole('radio', { name: '7 T' }).click();
  const chart = page.getByRole('img', { name: /^Gewicht der letzten 7 Tage/ });
  await expect(chart).toBeVisible();
  await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const plot = page.locator('figure.ft-chart .u-over').first();
  // The line is drawn in the first and the last pixels of the plot, although nobody weighed today.
  const drawn = () =>
    plot.evaluate((over: HTMLElement) => {
      const canvas = over.parentElement!.querySelector('canvas')!;
      const k = canvas.width / canvas.clientWidth;
      const g = canvas.getContext('2d')!;
      const ink = (x: number) => {
        const { data } = g.getImageData(
          Math.round((over.offsetLeft + x) * k),
          over.offsetTop * k,
          1,
          over.clientHeight * k,
        );
        for (let i = 0; i < data.length; i += 4)
          if (Math.max(data[i]!, data[i + 1]!, data[i + 2]!) < 70 && data[i + 3]! > 200) return true;
        return false;
      };
      return [ink(2), ink(over.clientWidth - 3)];
    });
  await expect.poll(drawn).toEqual([true, true]);
  // It is the trend that is found there: hidden, nothing as dark is left at the edges.
  const trend = page.getByTestId('chart-legend').getByRole('button', { name: /^Trend/ });
  await trend.click();
  await expect.poll(drawn).toEqual([false, false]);
  await trend.click();
  await expect.poll(drawn).toEqual([true, true]);
  await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));

  const day = page.getByTestId('chart-legend').locator('[data-slot=legend-title]');
  const touch = await finger(page);
  const over = (await plot.boundingBox())!;
  const y = over.y + over.height / 2;
  const name = (ago: number) =>
    page.evaluate((n) => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      return `${d.getDate()}.`;
    }, ago);
  const slide = async (to: number) => {
    await touch('touchStart', over.x + over.width / 2, y);
    for (let i = 1; i <= 10; i++)
      await touch('touchMove', over.x + over.width / 2 + ((to - over.x - over.width / 2) * i) / 10, y);
    await touch('touchEnd');
  };
  // Weighed 6, 4 and 2 days ago in these seven days: the value from before the period is not a day to choose.
  await slide(over.x + 1);
  await expect(day).toContainText(` ${await name(6)} `);
  await slide(over.x + over.width - 1);
  await expect(day).toContainText(` ${await name(2)} `);
});

test('forecast chart: it goes on from the trend line, a finger chooses the day', async ({ page }) => {
  await register(page);
  await seedHistory(page, { days: 60, photos: [], images: [] });
  await page.goto('/progress');
  await page.getByRole('button', { name: 'Prognose', exact: true }).click();
  const chart = page.getByRole('slider', { name: 'Tag der Prognose' });
  await expect(chart).toBeVisible({ timeout: 15_000 });
  const legend = page.getByTestId('forecast-legend');
  await expect(legend).toContainText('Heute,');
  // The forecast begins where the trend stands on the chosen day.
  const joined = () =>
    page.locator('figure.ft-chart svg').evaluateAll((all) => {
      const line = all.flatMap((s) => [...s.querySelectorAll('path[stroke="var(--forecast)"]')])[0]!;
      const dot = all.flatMap((s) => [...s.querySelectorAll('circle[fill="var(--primary)"]')])[0]!;
      const [x, y] = /^M([\d.]+),([\d.]+)/.exec(line.getAttribute('d')!)!.slice(1).map(Number);
      return Math.max(
        Math.abs(x! - Number(dot.getAttribute('cx'))),
        Math.abs(y! - Number(dot.getAttribute('cy'))),
      );
    });
  expect(await joined()).toBeLessThan(0.2);

  await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await chart.boundingBox())!;
  const y = box.y + box.height / 2;
  const touch = await finger(page);
  await touch('touchStart', box.x + box.width * 0.6, y);
  for (let i = 1; i <= 10; i++) await touch('touchMove', box.x + box.width * (0.6 - i * 0.03), y);
  await touch('touchEnd');
  await expect(legend).not.toContainText('Heute,');
  expect(await joined()).toBeLessThan(0.2);
  // Out to the right, over the days ahead: today, never a day to come.
  await touch('touchStart', box.x + box.width * 0.3, y);
  for (let i = 1; i <= 10; i++) await touch('touchMove', box.x + box.width * (0.3 + i * 0.069), y);
  await touch('touchEnd');
  await expect(legend).toContainText('Heute,');
});
