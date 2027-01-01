import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createAccount } from './account';
import { seedHistory, type SeedPhoto } from './historySeed';
import { dialogsGone } from './layers';

const IMAGE = resolve(import.meta.dirname, '../test/fixtures/exif/jpeg-exif-be.jpg');

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await createAccount(page, 'verlauf');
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
  await expect(page.getByRole('button', { name: 'Gewicht eintragen' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Großansicht' })).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: 'Großansicht' }).click();
  await expect(page).toHaveURL(/\/progress\/verlauf$/);

  // A: the photo bar has pictures, the panel shows the last photo up to today.
  const chart = page.getByTestId('verlauf-weight');
  await expect(chart).toBeVisible({ timeout: 15_000 });
  // Everything the chart draws is named: the forecast and its band as on `/progress`.
  const legend = page.locator('figure', { has: chart }).getByRole('list', { name: 'Legende' });
  await expect(legend).toContainText('Prognose');
  await expect(legend).toContainText('Spanne');
  // View and period sit in the page header (`headerExtra`), the upload button carries its word.
  const header = page.locator('header');
  await expect(header.getByRole('radiogroup', { name: 'Ansicht' })).toBeVisible();
  await expect(header.getByRole('radiogroup', { name: 'Zeitraum' })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Fotos hochladen' })).toBeVisible();
  // A photo of the bar is reached with the keyboard.
  const thumb = page.getByTestId('verlauf-thumb').first();
  await thumb.focus();
  await expect(thumb).toBeFocused();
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
  // Pressing and moving drags the held day along; it stays held after letting go.
  const startDay = Number(await chart.getAttribute('aria-valuenow'));
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, { steps: 8 });
  await expect(page.getByText('festgehalten')).toBeVisible();
  const dragging = Number(await chart.getAttribute('aria-valuenow'));
  expect(dragging).toBeLessThan(startDay);
  // Beyond the chart's edge the drag goes on (pointer capture).
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height + 60, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByText('festgehalten')).toBeVisible();
  expect(Number(await chart.getAttribute('aria-valuenow'))).toBeLessThan(dragging);
  await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.6);
  await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.6);
  await expect(page.getByText('festgehalten')).toHaveCount(0);

  // The kcal per week: bars for the weeks of the range; the switch shows single days.
  const kcal = page.getByTestId('verlauf-kcal');
  await expect(kcal.locator('[data-week]').first()).toBeVisible();
  const weekBars = await kcal.locator('[data-week]').count();
  await page.getByRole('radio', { name: 'Tag', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Kalorien pro Tag/ })).toBeVisible();
  await expect(kcal.locator('[data-week]')).toHaveCount(0);
  expect(await kcal.locator('[data-day]').count()).toBeGreaterThan(weekBars * 5);
  // Kept per device.
  await page.reload();
  await expect(page.getByTestId('verlauf-kcal')).toHaveAttribute('data-mode', 'day');
  await page.getByRole('radio', { name: 'Woche', exact: true }).click();
  await expect(page.getByTestId('verlauf-kcal')).toHaveAttribute('data-mode', 'week');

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
  await expect(page.getByRole('list', { name: 'Legende' })).toContainText('Trend');

  // C: the time lapse plays to the end.
  await page.getByRole('radio', { name: 'Zeitraffer' }).click();
  await expect(page.getByTestId('timelapse-count')).toHaveText('1 / 3');
  await expect(page.getByRole('list', { name: 'Legende' })).toContainText('Gezeigt');
  await page.getByRole('radiogroup', { name: 'Tempo' }).getByRole('radio', { name: 'schnell' }).click();
  await page.getByRole('button', { name: 'Abspielen' }).click();
  await expect(page.getByTestId('timelapse-count')).toHaveText('3 / 3', { timeout: 5_000 });
  await expect(page.getByRole('button', { name: 'Abspielen' })).toBeVisible({ timeout: 3_000 });

  // D: gallery; "Hinten" stays a filter after it left the offered poses.
  await page.goto('/settings/poses');
  await page.getByRole('button', { name: '„Hinten“ löschen' }).click();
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
  // The film strip's frames are 44 px wide; the day opens the dialog of day and time.
  const frames = box2.getByRole('list', { name: 'Filmstreifen' }).getByRole('button');
  expect((await frames.first().boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await box2.getByRole('button', { name: /^Tag und Uhrzeit:/ }).click();
  await expect(page.getByRole('dialog', { name: 'Tag und Uhrzeit' })).toBeVisible();
  await page.keyboard.press('Escape');
  await dialogsGone(page);
  await expect(box2.getByRole('button', { name: 'Löschen' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box2).toHaveCount(0);
  await expect(page.getByTestId('gallery-tile')).toHaveCount(3);
});

test('history view: switching the range with a creatine phase in it never breaks the page', async ({
  page,
}) => {
  await register(page);
  await seedHistory(page, { days: 170, photos: PHOTOS, images: [IMAGE] });
  // A loading phase 13 days ago (the weeks of a longer range once crashed the kcal chart of a shorter one).
  await page.evaluate(async () => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const d = new Date();
    d.setDate(d.getDate() - 13);
    const start = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const r = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        records: [
          {
            table: 'settings',
            data: {
              id: 'profile',
              updatedAt: Date.now(),
              deleted: false,
              sex: 'male',
              birthDate: '1990-01-01',
              heightCm: 180,
              activityLevel: 'light',
              targetWeightKg: 80,
              weeklyRateKg: -0.5,
              goalKind: 'lose',
              mealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
              addExerciseCalories: true,
              onboardedAt: Date.now(),
              macroPlan: null,
              weightStepKg: null,
              weightRangeKg: null,
              stepsMinimum: null,
              addStepsCalories: null,
              customMealNames: null,
              legacyMealNames: null,
              dayStartHour: null,
              waterPhases: [{ kind: 'creatine_load', start, days: 7, bufferDays: 7, offsetKg: null }],
              poses: null,
              look: null,
            },
          },
        ],
      }),
    });
    if (!r.ok) throw new Error(`settings ${r.status}`);
  });
  for (const view of ['verlauf', 'galerie']) {
    await page.goto(`/progress/verlauf?view=${view}`);
    await expect(page.getByRole('radio', { name: '6 M' })).toBeVisible({ timeout: 15_000 });
    for (const range of ['1 M', '3 M', '1 J', 'Alles', '6 M', '1 M']) {
      await page.getByRole('radio', { name: range }).click();
      await expect(page.getByRole('radio', { name: range })).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByText(/konnte nicht geladen/)).toHaveCount(0);
    }
  }
  await expect(page.getByTestId('gallery-tile').first()).toBeVisible();
});

test('history view: another range keeps the page and a held day, the weeks are whole ones', async ({
  page,
}) => {
  await register(page);
  await seedHistory(page, { days: 170, photos: [], images: [] });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto('/progress/verlauf?range=3m');
  const chart = page.getByTestId('verlauf-weight');
  await expect(chart).toBeVisible({ timeout: 15_000 });
  const when = page.getByTestId('verlauf-panel-when');
  const held = page.getByText('festgehalten');
  const click = async (x: number) => {
    const box = (await chart.boundingBox())!;
    await page.mouse.click(box.x + box.width * x, box.y + box.height * 0.6);
  };
  // A day about ten days ago lies in every range.
  await click(0.78);
  await expect(held).toBeVisible();
  const day = await when.textContent();
  // Whether the chart was ever gone, looked at on every change of the page.
  await page.evaluate(() => {
    const w = window as unknown as { gone: number };
    w.gone = 0;
    new MutationObserver(() => {
      if (!document.querySelector('[data-testid="verlauf-weight"]')) w.gone++;
    }).observe(document.body, { childList: true, subtree: true });
  });
  const weeks = page.getByTestId('verlauf-kcal').locator('[data-week]');
  for (const [range, title] of [
    ['1 M', 'letzter Monat'],
    ['6 M', 'letzte 6 Monate'],
    ['Alles', 'gesamt'],
    ['3 M', 'letzte 3 Monate'],
  ] as const) {
    await page.getByRole('radio', { name: range, exact: true }).click();
    await expect(page.getByText(`${title}, 14 Tage voraus`)).toBeVisible();
    await expect(held).toBeVisible();
    await expect(when).toHaveText(day!);
    // Every bar stands for seven days: all of one width.
    const widths = await weeks.evaluateAll((all) => all.map((b) => Number(b.getAttribute('width'))));
    expect(widths.length).toBeGreaterThan(2);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.5);
  }
  expect(await page.evaluate(() => (window as unknown as { gone: number }).gone)).toBe(0);
  await expect(page.getByTestId('verlauf-panel')).toContainText(/Ø kcal \d+\.(\d+\.)? bis \d+\.\d+\./);

  // A held day outside the new range is let go.
  await click(0.78);
  await click(0.1);
  await expect(held).toBeVisible();
  await page.getByRole('radio', { name: '1 M', exact: true }).click();
  await expect(page.getByText('letzter Monat, 14 Tage voraus')).toBeVisible();
  await expect(held).toHaveCount(0);
});
