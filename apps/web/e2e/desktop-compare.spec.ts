import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { seedHistory, type SeedPhoto } from './historySeed';

const IMAGE = resolve(import.meta.dirname, '../test/fixtures/exif/jpeg-exif-be.jpg');
const PHONE = { width: 390, height: 844 };
const PHOTOS: SeedPhoto[] = Array.from({ length: 9 }, (_, k) => ({
  ago: 321 - k * 40,
  pose: 'Vorne',
}));

async function open(page: Page, query: string) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`compare-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await seedHistory(page, { days: 330, photos: PHOTOS, images: [IMAGE] });
  await page.goto(`/progress/verlauf?${query}`);
}

/**
 * What is wrong with the lettering of a chart: text drawn at another size than its token (the drawing is
 * scaled), and labels on top of each other or cut off by the edge.
 */
function lettering(page: Page, testId: string) {
  return page.getByTestId(testId).evaluate((el) => {
    const svg = el.closest('svg')!;
    const frame = svg.getBoundingClientRect();
    const problems: string[] = [];
    const texts = [...svg.querySelectorAll('text')].map((t) => ({
      word: t.textContent,
      r: t.getBoundingClientRect(),
      scale: t.getScreenCTM()!.a,
    }));
    if (!texts.length) problems.push('no text');
    for (const [i, a] of texts.entries()) {
      if (Math.abs(a.scale - 1) > 0.02) problems.push(`${a.word}: scaled ${a.scale.toFixed(2)}`);
      if (a.r.left < frame.left - 0.5 || a.r.right > frame.right + 0.5) problems.push(`${a.word}: cut`);
      for (const b of texts.slice(i + 1))
        if (
          a.r.left < b.r.right &&
          b.r.left < a.r.right &&
          a.r.top + 2 < b.r.bottom &&
          b.r.top + 2 < a.r.bottom
        )
          problems.push(`${a.word} over ${b.word}`);
    }
    return problems;
  });
}

test('the words of the comparison switch stay inside their segments', async ({ page }) => {
  await open(page, 'view=vergleich');
  const group = page.getByRole('radiogroup', { name: 'Darstellung' });
  for (const size of [PHONE, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    await expect(group).toBeVisible({ timeout: 15_000 });
    const over = await group
      .getByRole('radio')
      .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
    expect(over, `${size.width} px`).toEqual([]);
  }
});

test('the charts of the history view write in the token size, also on a phone', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await open(page, 'view=vergleich&range=alles');
  const charts = [
    ['vergleich', 'compare-strip'],
    ['zeitraffer', 'timelapse-chart'],
    ['verlauf', 'verlauf-weight'],
    ['verlauf', 'verlauf-kcal'],
  ] as const;
  for (const size of [PHONE, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    for (const range of ['1m', '6m', '1j', 'alles']) {
      for (const [view, testId] of charts) {
        // The comparison and the time lapse have no range.
        if (view !== 'verlauf' && range !== '6m') continue;
        await page.goto(`/progress/verlauf?view=${view}&range=${range}`);
        await expect(page.getByTestId(testId)).toBeVisible({ timeout: 15_000 });
        await expect
          .poll(() => lettering(page, testId), { message: `${testId} ${range} ${size.width} px` })
          .toEqual([]);
      }
    }
  }
});

test('comparison: photos and strip fit the window together', async ({ page }) => {
  await open(page, 'view=vergleich');
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    for (const mode of ['Nebeneinander', 'Schieber']) {
      await page.getByRole('radio', { name: mode }).click();
      const strip = page.getByTestId('compare-strip');
      await expect(strip).toBeVisible({ timeout: 15_000 });
      const image = page.getByRole('img', { name: /^Foto A/ });
      await expect(image).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      const what = `${mode} ${size.width}x${size.height}`;
      await expect
        .poll(() => strip.evaluate((e) => e.getBoundingClientRect().bottom), { message: what })
        .toBeLessThanOrEqual(size.height);
      // The photos stay worth comparing.
      expect((await image.boundingBox())!.height, what).toBeGreaterThanOrEqual(250);
    }
  }
});
