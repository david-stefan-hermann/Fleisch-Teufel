import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createAccount } from './account';
import { seedHistory, type SeedPhoto } from './historySeed';

const IMAGE = resolve(import.meta.dirname, '../test/fixtures/exif/jpeg-exif-be.jpg');
const PHONE = { width: 390, height: 844 };
const PHOTOS: SeedPhoto[] = Array.from({ length: 9 }, (_, k) => ({
  ago: 321 - k * 40,
  pose: 'Vorne',
}));

async function open(page: Page, query: string, photos = PHOTOS) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await createAccount(page, 'compare');
  await seedHistory(page, { days: 330, photos, images: [IMAGE] });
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

for (const [what, photos] of [
  ['one photo a day', PHOTOS],
  ['days with several photos', [...PHOTOS, { ago: 1, pose: 'Seite', time: '07:45' }]],
] as const)
  test(`comparison: photos and strip fit the window together, ${what}`, async ({ page }) => {
    await open(page, 'view=vergleich', [...photos]);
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

/** Two days with one photo, three with several; the times say the order within a day. */
const DAY_PHOTOS: SeedPhoto[] = [
  { ago: 300, pose: 'Vorne', time: '07:30' }, // 0
  { ago: 200, pose: 'Seite', time: '07:30' }, // 1
  { ago: 200, pose: 'Vorne', time: '07:31' }, // 2
  { ago: 200, pose: 'Hinten', time: '07:32' }, // 3
  { ago: 100, pose: 'Seite', time: '07:30' }, // 4
  { ago: 0, pose: 'Seite', time: '07:30' }, // 5
  { ago: 0, pose: 'Vorne', time: '07:31' }, // 6
  { ago: 0, pose: 'Vorne', time: '07:32' }, // 7
];

const chosen = (page: Page) =>
  page.evaluate(() => {
    const q = new URLSearchParams(location.search);
    return [q.get('a'), q.get('b')].map((id) => id?.replace('seed-photo-', '') ?? null);
  });

test('comparison: every photo of a day is reached with the mouse and the keyboard', async ({ page }) => {
  await open(page, 'view=vergleich', DAY_PHOTOS);
  const strip = page.getByTestId('compare-strip');
  await expect(strip).toBeVisible({ timeout: 15_000 });
  const a = page.getByRole('group', { name: 'Fotos dieses Tages, A' });
  const b = page.getByRole('group', { name: 'Fotos dieses Tages, B' });
  // From the first photo to the one of the same pose on the last day; a day with one photo offers no choice.
  await expect(page.getByRole('img', { name: /^Foto B, .*07:31$/ })).toBeVisible();
  await expect(a).toHaveCount(0);
  await expect(b.getByRole('button')).toHaveCount(3);
  await expect(b.getByRole('button', { name: /07:31, Vorne$/ })).toHaveAttribute('aria-pressed', 'true');

  const stripTop = async () => Math.round((await strip.boundingBox())!.y);
  const top = await stripTop();
  const markX = async (which: 'a' | 'b') => {
    const box = (await page.getByTestId(`compare-mark-${which}`).boundingBox())!;
    return box.x + box.width / 2;
  };
  const box = (await strip.boundingBox())!;
  const y = box.y + box.height * 0.6;
  const [x300, x0] = [await markX('a'), await markX('b')];
  const xOf = (ago: number) => x300 + ((300 - ago) / 300) * (x0 - x300);

  // A click takes the day, in the pose of the other photo.
  await page.mouse.click(xOf(200), y);
  await expect.poll(() => chosen(page)).toEqual(['2', '6']);
  await expect(a.getByRole('button')).toHaveCount(3);
  expect(await stripTop()).toBe(top);

  // The thumbnails take each photo of it; a press on the same day keeps the choice.
  await a.getByRole('button', { name: /07:32, Hinten$/ }).click();
  await expect.poll(() => chosen(page)).toEqual(['3', '6']);
  await expect(page.getByRole('img', { name: /^Foto A, .*07:32$/ })).toBeVisible();
  await page.mouse.click(xOf(199), y);
  await page.waitForTimeout(200);
  expect(await chosen(page)).toEqual(['3', '6']);

  // The arrow keys go through the same days with the same photos as the mouse, there and back.
  const mark = page.getByTestId('compare-mark-a');
  await mark.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => chosen(page)).toEqual(['4', '6']);
  await expect(a).toHaveCount(0);
  expect(await stripTop()).toBe(top);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => chosen(page)).toEqual(['2', '6']);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => chosen(page)).toEqual(['0', '6']);
  // Dragging too.
  await page.mouse.move(x300, box.y + 13);
  await page.mouse.down();
  await page.mouse.move(xOf(200), box.y + 13, { steps: 6 });
  await expect.poll(() => chosen(page)).toEqual(['2', '6']);
  await page.mouse.move(xOf(100), box.y + 13, { steps: 6 });
  await expect.poll(() => chosen(page)).toEqual(['4', '6']);
  await page.mouse.up();

  // Thumbnails with the keyboard: Tab reaches them, Enter chooses, the focus stays.
  const side = b.getByRole('button', { name: /07:30, Seite$/ });
  await side.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const last = b.getByRole('button', { name: /07:32, Vorne$/ });
  await expect(last).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => chosen(page)).toEqual(['4', '7']);
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  const size = (await last.boundingBox())!;
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);

  // With a pose only its photos of the day are offered; the slider has the same choice.
  await page.getByRole('button', { name: 'Vorne', exact: true }).click();
  await expect(b.getByRole('button')).toHaveCount(2);
  await page.getByRole('radio', { name: 'Schieber' }).click();
  await b.getByRole('button', { name: /07:32, Vorne$/ }).click();
  await expect.poll(() => chosen(page)).toEqual(['0', '7']);
});

test('comparison: a row of thumbnails wider than its place is clicked through to its end', async ({
  page,
}) => {
  const day = Array.from({ length: 8 }, (_, k) => ({ ago: 0, pose: null, time: `07:3${k}` }));
  await open(page, 'view=vergleich', [{ ago: 100, pose: null }, ...day]);
  await page.getByRole('radio', { name: 'Schieber' }).click();
  const row = page.getByRole('group', { name: 'Fotos dieses Tages, B' });
  await expect(row.getByRole('button')).toHaveCount(8);
  expect(await row.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  for (let k = 1; k < 8; k++) {
    // Only what is seen of the next one is clicked (a locator's click would scroll to it).
    const [r, next] = [(await row.boundingBox())!, (await row.getByRole('button').nth(k).boundingBox())!];
    const seen = Math.min(next.x + next.width, r.x + r.width) - next.x;
    expect(seen, `photo ${k + 1}`).toBeGreaterThan(8);
    await page.mouse.click(next.x + seen / 2, next.y + next.height / 2);
    await expect(row.getByRole('button').nth(k)).toHaveAttribute('aria-pressed', 'true');
  }
});

test('the trend of the strip runs from edge to edge and through the points of the photos', async ({
  page,
}) => {
  await open(page, 'view=vergleich');
  const strip = page.getByTestId('compare-strip');
  await expect(strip.locator('path')).toBeVisible({ timeout: 15_000 });
  const off = await strip.evaluate((svg) => {
    const line = svg.querySelector<SVGPathElement>('path')!;
    const total = line.getTotalLength();
    const [first, last] = [line.getPointAtLength(0), line.getPointAtLength(total)];
    // The plot is the clip area; the line begins and ends at its sides.
    const plot = svg.querySelector('clipPath rect')!;
    const left = Number(plot.getAttribute('x'));
    const right = left + Number(plot.getAttribute('width'));
    const steps = Array.from({ length: 2000 }, (_, k) => line.getPointAtLength((total * k) / 1999));
    const points = [...svg.querySelectorAll('circle[r="3.5"]')].map((c) => {
      const [x, y] = [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))];
      return Math.min(...steps.map((p) => Math.hypot(p.x - x, p.y - y)));
    });
    return { edges: [Math.abs(first.x - left), Math.abs(last.x - right)], points };
  });
  expect(Math.max(...off.edges)).toBeLessThan(1);
  expect(off.points.length).toBe(PHOTOS.length);
  expect(Math.max(...off.points)).toBeLessThan(1);
});
