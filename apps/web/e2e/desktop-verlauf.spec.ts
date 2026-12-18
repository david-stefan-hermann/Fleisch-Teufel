import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { seedHistory, type SeedPhoto } from './historySeed';

const IMAGE = resolve(import.meta.dirname, '../test/fixtures/exif/jpeg-exif-be.jpg');

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`verlauf-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

const POSES = ['Vorne', 'Seite', 'Hinten'];
// Nine photo days 20 days apart (the oldest 161 days ago), the last day with two photos.
const PHOTOS: SeedPhoto[] = [
  ...Array.from({ length: 9 }, (_, k) => ({ ago: 161 - k * 20, pose: POSES[k % 3]! })),
  { ago: 1, pose: 'Seite', time: '07:45' },
];

test('history view on a computer: chart with photos, comparison, time lapse, gallery and big view', async ({
  page,
}) => {
  await register(page);
  await seedHistory(page, { days: 170, photos: PHOTOS, images: [IMAGE] });

  // "Großansicht" only on a wide window.
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('/progress');
  await expect(page.getByRole('button', { name: 'Gewicht eintragen' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Großansicht' })).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: 'Großansicht' }).click();
  await expect(page).toHaveURL(/\/progress\/verlauf$/);

  // A: the photo bar has pictures, the panel shows the last photo up to today.
  const chart = page.getByTestId('verlauf-weight');
  await expect(chart).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('verlauf-thumb').first()).toBeVisible();
  const when = page.getByTestId('verlauf-panel-when');
  await expect(when).toContainText('07:30');
  const initial = (await when.textContent())!;
  const box = (await chart.boundingBox())!;
  // The mouse over the left part of the chart chooses an older day: another photo.
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6);
  await expect(when).not.toHaveText(initial);
  const hovered = await when.textContent();
  // A click holds the day: moving away keeps it.
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.6);
  await expect(page.getByText('festgehalten')).toBeVisible();
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.6);
  await expect(when).toHaveText(hovered!);
  // The arrow keys move the held day.
  const before = await chart.getAttribute('aria-valuenow');
  await chart.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(chart).toHaveAttribute('aria-valuenow', String(Number(before) - 1));
  // A second click lets it go.
  await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.6);
  await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.6);
  await expect(page.getByText('festgehalten')).toHaveCount(0);
  // The kcal per week: bars for the weeks of the range.
  await expect(page.getByTestId('verlauf-kcal').locator('[data-week]').first()).toBeVisible();

  // B: comparison with the slider.
  await page.getByRole('radio', { name: 'Vergleich' }).click();
  await expect(page).toHaveURL(/view=vergleich/);
  await page.getByRole('button', { name: 'Vorne', exact: true }).click();
  await expect(page.getByTestId('compare-between')).toContainText('in 120 Tagen');
  await page.getByRole('radio', { name: 'Schieber' }).click();
  const slider = page.getByTestId('compare-slider');
  const s = (await slider.boundingBox())!;
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width * 0.25, s.y + s.height / 2, { steps: 6 });
  await page.mouse.up();
  const handle = page.getByRole('slider', { name: 'Schieber' });
  const atAfterDrag = Number(await handle.getAttribute('aria-valuenow'));
  expect(atAfterDrag).toBeGreaterThan(20);
  expect(atAfterDrag).toBeLessThan(30);
  await expect(page.getByTestId('compare-top')).toHaveAttribute('style', /inset\(0px 0px 0px 2\d/);
  await handle.focus();
  await page.keyboard.press('ArrowRight');
  await expect(handle).toHaveAttribute('aria-valuenow', String(Math.round(atAfterDrag + 5)));
  // Mark A dragged right snaps to the next photo of the series.
  const markA = page.getByTestId('compare-mark-a');
  const m = (await markA.boundingBox())!;
  await page.mouse.move(m.x + m.width / 2, m.y + 8);
  await page.mouse.down();
  await page.mouse.move(m.x + m.width / 2 + 330, m.y + 8, { steps: 8 });
  await page.mouse.up();
  await expect(page).toHaveURL(/a=seed-photo-3/);
  await expect(page.getByTestId('compare-between')).toContainText('in 60 Tagen');

  // C: the time lapse plays to the end.
  await page.getByRole('radio', { name: 'Zeitraffer' }).click();
  await expect(page.getByTestId('timelapse-count')).toHaveText('1 / 3');
  await page.getByRole('combobox', { name: 'Tempo' }).click();
  await page.getByRole('option', { name: 'schnell' }).click();
  await page.getByRole('button', { name: 'Abspielen' }).click();
  await expect(page.getByTestId('timelapse-count')).toHaveText('3 / 3', { timeout: 5_000 });
  await expect(page.getByRole('button', { name: 'Abspielen' })).toBeVisible({ timeout: 3_000 });

  // D: gallery; "Hinten" stays a filter after it left the offered poses.
  await page.goto('/settings/poses');
  await page.getByRole('button', { name: '„Hinten“ löschen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Hinten', { exact: true })).toHaveCount(0);
  await page.goto('/progress/verlauf?view=galerie&range=alles');
  await expect(page.getByTestId('gallery-tile')).toHaveCount(10);
  await expect(page.getByRole('button', { name: 'Hinten', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hinten', exact: true }).click();
  await expect(page.getByTestId('gallery-tile')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Alle herunterladen' })).toHaveAttribute(
    'href',
    '/api/progress-media/archive.zip',
  );

  // E: the big view steps through the gallery's photos and closes with Esc.
  await page.getByTestId('gallery-tile').first().getByRole('button').click();
  const box2 = page.getByTestId('lightbox');
  await expect(box2).toBeVisible();
  await expect(page).toHaveURL(/foto=seed-photo-8/);
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(/foto=seed-photo-5/);
  await expect(box2.getByText('Hinten')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box2).toHaveCount(0);
  await expect(page.getByTestId('gallery-tile')).toHaveCount(3);
});
