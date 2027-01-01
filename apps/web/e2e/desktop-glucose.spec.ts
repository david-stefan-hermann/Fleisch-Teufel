import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { signIn } from './account';
import { appDay } from './days';
import { navLink, toast } from './deskAccount';
import { seedHistory } from './historySeed';

/** The glucose page of the desktop variant: readings from the server beside the meals of the diary. All values invented. */

const DAYS = 20;

/** An account with the feature (`BOLUS_ACCOUNTS` in playwright.config.ts): one per test and try. */
async function glucoseAccount(page: Page, name: string, days: number | null = DAYS) {
  await signIn(page, `desk-glucose-${name}-${Math.min(test.info().retry, 1)}@example.com`);
  await seedHistory(page, { days: days ?? 0, photos: [], images: [] });
}

/** Creates the access and uploads like the program does: every 5 minutes, without values from 13:00 to 15:00. */
async function upload(page: Page, days: number) {
  const { token } = await page.evaluate(async () => {
    const r = await fetch('/api/glucose/token', { method: 'POST' });
    return (await r.json()) as { token: string };
  });
  if (!days) return;
  const headers = { 'api-secret': createHash('sha1').update(token).digest('hex') };
  const now = Date.now();
  const entries = [];
  for (let t = now - days * 86_400_000; t < now - 60_000; t += 300_000) {
    const hour = hourOf(t);
    if (hour >= 13 && hour < 15) continue;
    entries.push({ type: 'sgv', date: t, sgv: hour === 9 ? 200 : 120, direction: 'Flat' });
  }
  for (let i = 0; i < entries.length; i += 1000) {
    const r = await page.request.post('/api/v1/entries', { headers, data: entries.slice(i, i + 1000) });
    expect(r.ok()).toBe(true);
  }
}
const HOUR = new Intl.DateTimeFormat('en-GB', {
  hour: 'numeric',
  hourCycle: 'h23',
  timeZone: 'Europe/Berlin',
});
const hourOf = (t: number) => Number(HOUR.format(t));

const main = (page: Page) => page.locator('main');
const card = (page: Page, title: string | RegExp) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: title }) });
/** As when the window comes back to the foreground: the page asks the server again. */
const look = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('figures, all days on each other, one day, the meals; never a dose', async ({ page }) => {
  test.setTimeout(90_000);
  await glucoseAccount(page, 'page');
  await upload(page, DAYS);
  await page.goto('/overview');
  await navLink(page, 'Blutzucker').click();
  await expect(page).toHaveURL(/\/glucose$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Blutzucker' })).toBeVisible();

  // Seven days: the range has its share, the long-term figures wait for 14 days.
  await expect(main(page).getByText('Time in Range')).toBeVisible();
  await expect(main(page).getByText(/^darunter 0\s%, darüber \d+\s%$/)).toBeVisible();
  await expect(main(page).getByText(/Langzeitwert/)).toHaveCount(0);
  await page.getByRole('radio', { name: '30 T' }).click();
  await expect(main(page).getByText(/^Langzeitwert geschätzt \d,\d\s%$/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('overview.png'), fullPage: true });

  // Two hours a day were not measured: no line there.
  const days = card(page, 'Tag für Tag');
  const yesterday = await appDay(page, -1);
  const name = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' }).format(
    new Date(`${yesterday}T12:00:00`),
  );
  const row = days.getByRole('button', { name: new RegExp(`${name}.* öffnen$`) });
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByRole('heading', { level: 2, name: new RegExp(name) })).toBeVisible();
  const day = card(page, new RegExp(name));
  const line = day.locator('svg path[d]').filter({ hasNot: page.locator('title') });
  const breaks = await line.evaluateAll((all) =>
    Math.max(...all.map((p) => (p.getAttribute('d')!.match(/M/g) ?? []).length)),
  );
  expect(breaks).toBe(2);

  // A meal of the day in its window, from there into the diary.
  await card(page, /^Mahlzeiten/)
    .locator('tbody tr')
    .first()
    .click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByText('3 Stunden danach')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Im Tagebuch öffnen' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  // Back is the period again.
  await page.goBack();
  await expect(days).toBeVisible();

  await page.getByRole('radio', { name: 'Mahlzeiten' }).click();
  await expect(card(page, 'Mahlzeiten im Vergleich')).toBeVisible();
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('meals.png'), fullPage: true });
  expect(await main(page).innerText()).not.toMatch(/insulin|bolus|korrektur|dosis|\bIE\b/i);

  // The period as CSV.
  await page.getByRole('button', { name: 'Aktionen für Blutzucker' }).click();
  const file = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Zeitraum als CSV' }).click();
  expect((await file).suggestedFilename()).toMatch(/^blutzucker-.*\.csv$/);

  // A narrow window has the phone's page, a wide one leads back.
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page).toHaveURL(/\/settings\/glucose$/);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page).toHaveURL(/\/glucose$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Blutzucker' })).toBeVisible();
});

test('an own range from the settings shows and counts on the page', async ({ page }) => {
  await glucoseAccount(page, 'range');
  await upload(page, 8);
  await page.goto('/more');
  const settings = page.locator('[data-column-card="credit"]');
  const [low, high] = [settings.getByLabel('Von'), settings.getByLabel('Bis')];
  await expect(low).toHaveValue('3,9', { timeout: 30_000 });
  await expect(high).toHaveValue('10,0');
  await high.fill('3,5');
  await high.press('Tab');
  await expect(settings.getByText('Zwischen 5 und 15 mmol/l')).toBeVisible();
  // The readings are 6.7, for an hour a day 11.1 mmol/l.
  await high.fill('6,5');
  await high.press('Enter');
  await expect(toast(page, 'Zielbereich geändert')).toBeVisible();
  await low.fill('4,5');
  await low.press('Tab');
  await settings.scrollIntoViewIfNeeded();
  await settings.screenshot({ path: test.info().outputPath('range-card.png') });

  const tile = page.getByRole('region', { name: 'Time in Range' });
  await navLink(page, 'Blutzucker').click();
  await expect(main(page).getByText(/^darunter 0\s%, darüber 100\s%$/)).toBeVisible();
  await expect(tile).toContainText(/4,5\sbis\s6,5\smmol\/l/);
  await expect(main(page).getByText(/^Bereich 4,5\sbis\s6,5\smmol\/l$/)).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath('range-page.png') });

  // Emptied it is the usual range again, also after a reload.
  await page.goto('/more');
  await expect(high).toHaveValue('6,5');
  for (const field of [low, high]) {
    await field.fill('');
    await field.press('Enter');
  }
  await expect(low).toHaveValue('3,9');
  await expect(high).toHaveValue('10,0');
  await page.goto('/glucose');
  await expect(tile).toContainText(/3,9\sbis\s10,0\smmol\/l/);
  await expect(main(page).getByText(/^darunter 0\s%, darüber [1-9]\s%$/)).toBeVisible();
});

test('without access, without readings, with the first few', async ({ page }) => {
  await glucoseAccount(page, 'empty', 0);
  await page.goto('/glucose');
  await expect(page.getByText('Kein Zugang eingerichtet')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('no-access.png') });
  await page.getByRole('button', { name: 'Zugang einrichten' }).click();
  await expect(page.getByRole('button', { name: 'Zugang erstellen' })).toBeVisible();
  await page.keyboard.press('Escape');
  await upload(page, 0);
  await page.reload();
  await expect(page.getByText('Noch keine Werte')).toBeVisible();
  await upload(page, 2);
  await look(page);
  await expect(main(page).getByText('Time in Range')).toBeVisible();
  // Not a typical day yet, and no long-term figure.
  await expect(main(page).getByText(/Langzeitwert/)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('few.png'), fullPage: true });
});

test('offline the last state stays with its time; after a reload the page says there is no connection', async ({
  page,
  context,
}) => {
  await glucoseAccount(page, 'offline');
  await upload(page, 3);
  await page.goto('/glucose');
  await expect(main(page).getByText('Time in Range')).toBeVisible();
  await context.setOffline(true);
  await look(page);
  await expect(page.getByRole('status').filter({ hasText: /Stand (\d\d\.\d\d\. )?\d\d:\d\d/ })).toBeVisible();
  await expect(main(page).getByText('Time in Range')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('stale.png') });
  await context.setOffline(false);
  await expect(page.getByRole('status').filter({ hasText: 'Stand' })).toHaveCount(0);

  // The server does not answer from the start: nothing was kept on the device.
  await page.route('**/api/glucose/history*', (r) => r.abort());
  await page.reload();
  await expect(page.getByRole('button', { name: 'Erneut versuchen' })).toBeVisible();
  await expect(main(page).getByText('Time in Range')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('no-answer.png') });
  await page.unroute('**/api/glucose/history*');
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(main(page).getByText('Time in Range')).toBeVisible();
});

test('"Alle Werte löschen" removes them from the server', async ({ page }) => {
  await glucoseAccount(page, 'delete');
  await upload(page, 3);
  await page.goto('/glucose');
  await expect(main(page).getByText('Time in Range')).toBeVisible();
  await page.getByRole('button', { name: 'Aktionen für Blutzucker' }).click();
  await page.getByRole('menuitem', { name: 'Alle Werte löschen' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByText('Noch keine Werte')).toBeVisible();
  const { first } = await page.evaluate(async () => {
    const r = await fetch(`/api/glucose/history?from=${Date.now() - 86_400_000 * 5}&to=${Date.now()}`);
    return (await r.json()) as { first: number | null };
  });
  expect(first).toBeNull();
});
