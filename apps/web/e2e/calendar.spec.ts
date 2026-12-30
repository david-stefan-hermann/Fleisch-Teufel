import { expect, test, type Page } from '@playwright/test';
import { appDay } from './days';
import { openSeeded } from './openSeeded';
import { focusRingViolations } from './focusRing';
import { smallTargets } from './tapTargets';

/**
 * The diary's calendar (`/calendar`, `/calendar/years`) with a finger, in both engines. Chromium scrolls with
 * real touch moves; Playwright sends none to WebKit, so the page is scrolled by script there. WebKit has no
 * scroll anchoring: that nothing moves while months are filled above the view is checked in both.
 */

/** An account with a goal and one closed day with a meal on each of `days` (offsets from today: `[from, to]`). */
async function open(page: Page, days: [number, number][] = [[-70, 0]]) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`cal-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
  const today = await appDay(page);
  await page.evaluate(
    async ([days, today]) => {
      const pad = (n: number) => String(n).padStart(2, '0');
      const now = Date.now();
      const records: unknown[] = [
        {
          table: 'goals',
          data: {
            id: 'g:2020-01-01',
            updatedAt: now,
            deleted: false,
            validFrom: '2020-01-01',
            days: Array.from({ length: 7 }, () => ({ kcal: 2000, proteinG: 150, fatG: 70, carbsG: 200 })),
            micros: {},
          },
        },
      ];
      const [y, m, d] = (today as string).split('-').map(Number);
      for (const [from, to] of days as [number, number][])
        for (let i = from; i <= to; i++) {
          const t = new Date(y!, m! - 1, d! + i, 12);
          const date = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
          records.push({
            table: 'foodEntries',
            data: {
              id: `e2e-${date}`,
              updatedAt: now,
              deleted: false,
              date,
              meal: 1,
              loggedAt: t.getTime(),
              foodId: null,
              source: 'quick',
              name: 'Eintopf',
              brand: null,
              grams: null,
              portionLabel: null,
              portionGrams: null,
              quantity: 1,
              per100: null,
              nutrients: { ENERCC: i % 5 === 0 ? 2300 : 1960 },
              mealId: null,
              aiAnalysisId: null,
            },
          });
          // Closed: one meal is the whole day, so it has a verdict within the target too.
          records.push({
            table: 'dayNotes',
            data: { id: `n:${date}`, updatedAt: now, deleted: false, date, note: '', completedAt: now },
          });
        }
      const r = await fetch('/api/sync/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ records }),
      });
      if (!r.ok || ((await r.json()) as { rejected: unknown[] }).rejected.length) throw new Error('push');
    },
    [days, today] as const,
  );
  await openSeeded(page, '/', page.getByText('Eintopf').first());
  return today;
}

const dateLink = (page: Page) =>
  page.getByRole('heading', { level: 1 }).getByRole('link', { name: /, Kalender$/ });
const yearLink = (page: Page) =>
  page.getByRole('heading', { level: 1 }).getByRole('link', { name: /, Jahre$/ });
const day = (page: Page, date: string) => page.locator(`[data-date="${date}"]`);
const month = (page: Page, m: string) => page.locator(`[data-month="${m}"]`);
const todayButton = (page: Page) => page.getByRole('button', { name: 'Heute', exact: true });
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

/** A finger drags the page by `dy` px (down: towards earlier months). */
async function drag(page: Page, dy: number, browserName: string) {
  if (browserName !== 'chromium') {
    await page.evaluate((by) => window.scrollBy(0, -by), dy);
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const x = 200;
  const y = dy > 0 ? 200 : 600;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + (dy * i) / 12 }],
    });
    await page.waitForTimeout(16);
  }
  // At rest before it lifts: while the page still coasts, the next tap only stops it.
  for (let i = 0; i < 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('the date opens the months, a day opens in the diary, back never leads into the calendar', async ({
  page,
  browserName,
}) => {
  const today = await open(page);
  await dateLink(page).tap();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(day(page, today)).toBeInViewport({ ratio: 1 });
  await expect(day(page, today)).toHaveAttribute('data-verdict', 'over');
  await expect(todayButton(page)).toHaveAttribute('aria-disabled', 'true');
  // Only the months near the view hold days.
  expect(await page.getByRole('grid').count()).toBeLessThan(10);

  // Away with the finger, back with "Heute".
  const before = await scrollY(page);
  await drag(page, 350, browserName);
  await drag(page, 350, browserName);
  await drag(page, 350, browserName);
  await expect.poll(() => scrollY(page)).toBeLessThan(before - 600);
  await expect(todayButton(page)).not.toHaveAttribute('aria-disabled');
  await todayButton(page).tap();
  await expect(day(page, today)).toBeInViewport({ ratio: 1 });
  await expect(todayButton(page)).toHaveAttribute('aria-disabled', 'true');

  // The shown day closes the calendar, another one takes its place in the history.
  await day(page, today).tap();
  await expect(page).toHaveURL(/\/$/);
  await dateLink(page).tap();
  const other = await appDay(page, -3);
  await day(page, other).scrollIntoViewIfNeeded();
  await day(page, other).tap();
  await expect(page).toHaveURL(new RegExp(`/\\?date=${other}$`));
  await dateLink(page).tap();
  await expect(page.getByRole('gridcell', { selected: true }).locator('button')).toHaveAttribute(
    'data-date',
    other,
  );
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(page).toHaveURL(new RegExp(`/\\?date=${other}$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(dateLink(page)).toHaveText(/^Heute/);
});

test('"Jahre": whole years, "Heute", a month, and the months keep their place', async ({
  page,
  browserName,
}) => {
  const today = await open(page);
  const year = Number(today.slice(0, 4));
  await dateLink(page).tap();
  await expect(day(page, today)).toBeInViewport();
  await drag(page, 300, browserName);
  await page.waitForTimeout(300);
  const place = await scrollY(page);
  await yearLink(page).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Jahre' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(
    [-2, -1, 0, 1, 2].map((n) => String(year + n)),
  );
  await expect(page.locator('[data-month]')).toHaveCount(60);
  // Opens where the months stood, never at the top.
  await expect(page.locator('[data-month][aria-current]')).toBeInViewport({ ratio: 1 });
  await expect(page.locator(`[data-month="${today.slice(0, 7)}"] [data-kind=ok]`).first()).toBeAttached();
  await page.goBack();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect.poll(() => scrollY(page)).toBe(place);

  // "Heute" from the far end.
  await yearLink(page).tap();
  await expect(page.locator('[data-month][aria-current]')).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(todayButton(page)).not.toHaveAttribute('aria-disabled');
  await todayButton(page).tap();
  await expect(month(page, today.slice(0, 7))).toBeInViewport({ ratio: 1 });
  await expect(todayButton(page)).toHaveAttribute('aria-disabled', 'true');

  // An empty month two years back stands right under the head, one step in the history.
  await page.evaluate(() => window.scrollTo(0, 0));
  await month(page, `${year - 2}-05`).tap();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(day(page, `${year - 2}-05-01`)).toBeInViewport({ ratio: 1 });
  const gap = await page.evaluate(
    (m) =>
      document.querySelector(`[data-card="${m}"]`)!.getBoundingClientRect().top -
      document.querySelector('header')!.getBoundingClientRect().bottom,
    `${year - 2}-05`,
  );
  expect(gap).toBeCloseTo(16, 0);
  await expect(yearLink(page)).toHaveText(new RegExp(`^${year - 2}`));
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(page).toHaveURL(/\/$/);
});

test('older entries put more years on top without moving the view; scrolling up never jumps', async ({
  page,
  browserName,
}) => {
  // One entry more than three years back.
  const today = await open(page, [
    [-1500, -1500],
    [-20, 0],
  ]);
  const first = Number((await appDay(page, -1500)).slice(0, 4));
  await dateLink(page).tap();
  await expect(page.locator('[data-card]').first()).toHaveAttribute('data-card', `${first}-01`);
  await expect(day(page, today)).toBeInViewport({ ratio: 1 });
  // Over three to four months in WebKit (the CI's slowest job), over a year in Chromium.
  const moved = await page.evaluate(
    async (steps) => {
      const frame = () => new Promise((ok) => requestAnimationFrame(ok));
      const out: string[] = [];
      const height = document.documentElement.scrollHeight;
      for (let i = 0; i < steps; i++) {
        const card = [...document.querySelectorAll<HTMLElement>('[data-card]')].find(
          (c) => c.getBoundingClientRect().bottom > 200,
        )!;
        const top = card.getBoundingClientRect().top;
        window.scrollBy(0, -120);
        await frame();
        await frame();
        const by = card.getBoundingClientRect().top - top;
        if (Math.abs(by - 120) > 1) out.push(`${card.dataset.card}: ${by}`);
        const empty = [...document.querySelectorAll('[data-card]')].filter((c) => {
          const r = c.getBoundingClientRect();
          return r.bottom > 110 && r.top < innerHeight && !c.querySelector('[role=grid]');
        });
        if (empty.length) out.push(`empty: ${empty.length}`);
      }
      if (document.documentElement.scrollHeight !== height) out.push('the height changed');
      return out;
    },
    browserName === 'webkit' ? 14 : 40,
  );
  expect(moved).toEqual([]);
});

test('days are 44 px at 320 px, the focus mark is whole, keys walk over the end of a month', async ({
  page,
}) => {
  await open(page, [[-3, 0]]);
  await page.setViewportSize({ width: 320, height: 640 });
  // November 2026 has six rows and begins on a Sunday, its first day stands at the card's right edge.
  await page.goto('/calendar?date=2026-11-30');
  await expect(day(page, '2026-11-30')).toBeInViewport({ ratio: 1 });
  expect(await smallTargets(page)).toEqual([]);
  const box = (await day(page, '2026-11-30').boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(43.99);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  for (const d of ['2026-11-23', '2026-11-29', '2026-11-30'])
    expect(await focusRingViolations(page, day(page, d), d)).toEqual([]);

  await day(page, '2026-11-30').focus();
  await page.keyboard.press('ArrowRight');
  await expect(day(page, '2026-12-01')).toBeFocused();
  await expect(day(page, '2026-12-01')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('PageDown');
  await page.keyboard.press('PageDown');
  await expect(day(page, '2027-02-01')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/\?date=2027-02-01$/);
  // Opened with the keyboard: the shown day has the focus.
  await dateLink(page).focus();
  await page.keyboard.press('Enter');
  await expect(day(page, '2027-02-01')).toBeFocused();
  await page.goto('/calendar/years?month=2026-11');
  await expect(month(page, '2026-11')).toBeInViewport({ ratio: 1 });
  expect(await smallTargets(page)).toEqual([]);
  expect(await focusRingViolations(page, month(page, '2026-12'), '2026-12')).toEqual([]);
});

test('works offline', async ({ page, context, browserName }) => {
  const today = await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  // Chromium starts the app from the service worker too; WebKit stays in the running app.
  if (browserName === 'chromium') await page.goto('/calendar');
  else await dateLink(page).tap();
  await expect(day(page, today)).toHaveAttribute('data-verdict', 'over');
  await yearLink(page).tap();
  await expect(page.locator(`[data-month="${today.slice(0, 7)}"] [data-kind=ok]`).first()).toBeAttached();
  await page.goBack();
  const other = await appDay(page, -1);
  await day(page, other).scrollIntoViewIfNeeded();
  await day(page, other).tap();
  await expect(page).toHaveURL(new RegExp(`date=${other}$`));
  await expect(page.getByText('Eintopf').first()).toBeVisible();
  await context.setOffline(false);
});
