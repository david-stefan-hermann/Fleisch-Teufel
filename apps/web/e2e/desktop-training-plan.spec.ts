import { CYCLE_REST, freeSessionId, trainingRowId } from '@ft/shared';
import { devices, expect, test, type Page } from '@playwright/test';
import { appDay } from './days';
import { deskAccount, navLink, sideNav, toast } from './deskAccount';

/** The page of the training plan: its place, its menu and a whole training. The plan is invented. */

const UNIT_A = 'unitaaaaaa';
const UNIT_B = 'unitbbbbbb';
const [ROW, PULL, SQUAT] = ['exrowwwwww', 'expullllll', 'exsquatttt'];

const exercise = (id: string, name: string, over: object = {}) => ({
  ...{ id, name, warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' },
  ...{ superset: false, alt: null, note: '', clip: null },
  ...over,
});

/** A plan with two units on the server and one finished training of the first, a week ago. */
async function seed(page: Page) {
  const day = await appDay(page, -7);
  const base = (id: string) => ({ id, updatedAt: Date.now() - 60_000, deleted: false });
  const session = freeSessionId(UNIT_A, day, []);
  const cell = (l: string, r: string) => ({ l, r, done: true, at: null, open: null, auto: false });
  const row = (id: string, name: string, position: number, sets: object) => ({
    table: 'trainingRows',
    data: {
      ...base(trainingRowId(session, id)),
      ...{ sessionId: session, exerciseId: id, name, position, extra: false, target: null },
      ...{ added: null, skipped: false, by: null, sets, seen: null, marks: null },
    },
  });
  const records = [
    {
      table: 'trainingPlans',
      data: {
        ...base('e2e-training-plan'),
        name: 'Beispielplan',
        units: [
          {
            id: UNIT_A,
            code: 'A1',
            name: 'Rücken',
            exercises: [exercise(ROW, 'Rudern', { warmup: 1 }), exercise(PULL, 'Klimmzug', { load: 'band' })],
          },
          {
            id: UNIT_B,
            code: 'B1',
            name: 'Beine',
            exercises: [exercise(SQUAT, 'Kniebeuge', { sets: 1, perSide: true })],
          },
        ],
        cycle: [UNIT_A, CYCLE_REST, UNIT_B, CYCLE_REST],
        purgedAt: null,
      },
    },
    {
      table: 'trainingSessions',
      data: {
        ...base(session),
        ...{ planId: 'e2e-training-plan', unitId: UNIT_A, unitName: 'A1 Rücken', date: day, state: 'done' },
        ...{ log: null, baseMs: null, minutes: 45, logged: false, seen: null, marks: null, purgedAt: null },
      },
    },
    row(ROW, 'Rudern', 0, { W1: cell('20', '12'), '1': cell('40', '10'), '2': cell('42', '9') }),
    row(PULL, 'Klimmzug', 1, { '1': cell('lila', '6'), '2': cell('lila', '5') }),
  ];
  const res = await page.request.post('/api/sync/push', { data: { records } });
  expect(res.ok()).toBe(true);
  expect(((await res.json()) as { rejected: unknown[] }).rejected).toEqual([]);
}

const sheet = (page: Page) => page.locator('[data-sheet]');
const field = (page: Page, name: string) => sheet(page).getByLabel(name, { exact: true });
const tick = (page: Page, name: string) => sheet(page).getByRole('checkbox', { name: `${name} gemacht` });
const clock = (page: Page) => page.locator('[data-timer-time]');
const tab = (page: Page, code: string) => page.getByRole('tab', { name: new RegExp(`^${code}`) });

/** The seeded account on the page of the plan, with a clock that stands at noon of the day before. */
async function open(page: Page, { at = true } = {}) {
  if (at) {
    const noon = new Date();
    noon.setDate(noon.getDate() - 1);
    noon.setHours(12, 0, 0, 0);
    await page.clock.install({ time: noon });
  }
  const email = await deskAccount(page, null);
  await seed(page);
  await page.goto('/training-plan');
  // The unit after the one done last is chosen.
  await expect(tab(page, 'B1')).toContainText('Heute', { timeout: 30_000 });
  await tab(page, 'A1').click();
  await expect(field(page, 'Rudern, Satz 1, Last')).toHaveValue('40', { timeout: 30_000 });
  return email;
}

test('stands below the diary; an empty account makes a plan and deletes it again', async ({ page }) => {
  await deskAccount(page, null);
  await page.goto('/overview');
  const links = sideNav(page).getByRole('link');
  await expect(navLink(page, 'Trainingsplan')).toBeVisible();
  const names = (await links.allInnerTexts()).map((t) => t.trim());
  expect(names.indexOf('Trainingsplan')).toBe(names.indexOf('Tagebuch') + 1);
  expect(names.indexOf('Wochenplan')).toBe(names.indexOf('Trainingsplan') + 1);
  await page.keyboard.press('g');
  await page.keyboard.press('p');
  await expect(page).toHaveURL(/\/training-plan/);
  await expect(page.getByText('Noch kein Plan')).toBeVisible();
  await page.getByRole('button', { name: 'Neuer Plan' }).click();
  const name = page.getByLabel('Name des Plans');
  await name.fill('Erster Plan');
  await name.press('Enter');
  await page.getByRole('button', { name: 'Plan Erster Plan' }).click();
  await page.getByRole('menuitem', { name: 'Duplizieren' }).click();
  await expect(page.getByRole('button', { name: 'Plan Erster Plan Kopie' })).toBeVisible();
  await page.getByRole('button', { name: 'Plan Erster Plan Kopie' }).click();
  await page.getByRole('menuitem', { name: 'Plan löschen' }).click();
  await expect(page.getByRole('button', { name: 'Plan Erster Plan', exact: true })).toBeVisible();
  await toast(page, '„Erster Plan Kopie“ gelöscht').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByRole('button', { name: 'Plan Erster Plan Kopie' })).toBeVisible();
});

test('suggests the last values; Enter ticks and starts the clock', async ({ page }) => {
  await open(page);
  await expect(field(page, 'Rudern, Satz 2, Wiederholungen')).toHaveValue('9');
  await expect(field(page, 'Klimmzug, Satz 1, Last')).toHaveValue('lila');
  await expect(page.getByRole('button', { name: 'Starten' })).toBeVisible();
  const reps = field(page, 'Rudern, Satz 1, Wiederholungen');
  await reps.click();
  await page.keyboard.type('11');
  await page.keyboard.press('Enter');
  await expect(tick(page, 'Rudern, Satz 1')).toBeChecked();
  await expect(reps).toHaveValue('11');
  await expect(page.getByRole('button', { name: 'Pausieren' })).toBeVisible();
  await expect(field(page, 'Rudern, Satz 2, Wiederholungen')).toBeFocused();
  await expect(
    navLink(page, 'Trainingsplan').or(sideNav(page).getByRole('link', { name: /^Trainingsplan/ })),
  ).toBeVisible();
  await expect(sideNav(page).locator('[data-nav-end]')).toHaveText(/^\d\d:\d\d$/);
  // Hover greys the cell, a ticked set keeps its look.
  const cell = sheet(page).locator('td', { has: page.getByLabel('Rudern, Satz 2, Last', { exact: true }) });
  const ground = () => cell.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.mouse.move(0, 0);
  const resting = await ground();
  await cell.hover();
  await expect.poll(ground).not.toBe(resting);
});

test('adds a set and takes it back, leaves one out and takes an exercise for today', async ({ page }) => {
  await open(page);
  const menu = (name: string) => sheet(page).getByRole('button', { name: `Aktionen für ${name}` });
  await menu('Rudern').click();
  await page.getByRole('menuitem', { name: 'Satz hinzufügen' }).click();
  await expect(field(page, 'Rudern, Satz 3, Last')).toBeVisible();
  await toast(page, 'Satz zu „Rudern“ hinzugefügt').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(field(page, 'Rudern, Satz 3, Last')).toHaveCount(0);
  await menu('Klimmzug').click();
  await page.getByRole('menuitem', { name: 'Heute weglassen' }).click();
  await sheet(page).getByRole('button', { name: 'doch machen' }).click();
  await expect(field(page, 'Klimmzug, Satz 1, Last')).toBeVisible();
  await page.getByRole('button', { name: 'Übung nur heute hinzufügen' }).click();
  await page.getByRole('dialog').getByRole('combobox').fill('Seitheben');
  await page.getByRole('dialog').getByRole('option', { name: '„Seitheben“ verwenden' }).click();
  await expect(field(page, 'Seitheben, Satz 2, Wiederholungen')).toBeVisible();
});

test('a note is changed by a click on it; "je Seite" stays in it, also with one set', async ({ page }) => {
  await open(page);
  await tab(page, 'B1').click();
  const note = (text: string) =>
    sheet(page).getByRole('button', { name: `Notiz zu Kniebeuge: ${text}`, exact: true });
  const input = sheet(page).getByRole('textbox', { name: 'Notiz', exact: true });
  await note('je Seite').click();
  await expect(input).toHaveValue('je Seite');
  await input.fill('je Seite, tief');
  await input.press('Enter');
  await expect(note('je Seite, tief')).toBeVisible();
  await toast(page, 'Notiz geändert').getByRole('button', { name: 'Rückgängig' }).click();
  await note('je Seite').click();
  await input.fill('tief');
  await input.press('Enter');
  await note('je Seite, tief').click();
  await input.fill('');
  await input.press('Enter');
  await expect(note('je Seite')).toBeVisible();
  await expect(toast(page, 'Notiz gelöscht')).toBeVisible();

  // An exercise without one gets it from the menu.
  await tab(page, 'A1').click();
  await sheet(page).getByRole('button', { name: 'Aktionen für Rudern' }).click();
  await page.getByRole('menuitem', { name: 'Notiz', exact: true }).click();
  await input.fill('eng');
  await input.press('Enter');
  await expect(sheet(page).getByRole('button', { name: 'Notiz zu Rudern: eng' })).toBeVisible();
});

test('a whole training offline, reloaded on the way, ends once in the diary', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Starten' }).click();
  await expect(page.getByRole('button', { name: 'Pausieren' })).toBeVisible();
  await page.clock.fastForward('40:00');
  await expect(clock(page)).toHaveText(/^40:/);
  await tick(page, 'Rudern, Satz 1').click();
  await expect(tick(page, 'Rudern, Satz 1')).toBeChecked();
  // The tick shows at once; the value turns bold when the set is saved.
  await expect(field(page, 'Rudern, Satz 1, Last')).toHaveClass(/font-semibold/);
  await page.reload();
  await expect(tick(page, 'Rudern, Satz 1')).toBeChecked({ timeout: 30_000 });
  await expect(clock(page)).toHaveText(/^4\d:/);

  // A pause that was forgotten.
  await page.getByRole('button', { name: 'Verlauf' }).click();
  const log = page.locator('[data-slot="popover-content"]');
  await expect(log.getByText('Rücken', { exact: true })).toBeVisible();
  expect(await log.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.getByRole('button', { name: 'Pause nachtragen' }).click();
  const start = await page.getByLabel('Uhrzeit Gestartet').inputValue();
  const later = (minutes: number) => {
    const [h, m] = start.split(':').map(Number) as [number, number];
    const t = h * 60 + m + minutes;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  await page.getByLabel('Pause von').fill(later(10));
  await page.getByLabel('Pause bis').fill(later(20));
  await page.getByRole('button', { name: 'Eintragen', exact: true }).last().click();
  await expect(page.locator('[data-log-total]')).toHaveText(/^3\d min$/);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Beenden' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('4 Sätze offen');
  await dialog.getByRole('button', { name: 'Alle übernehmen' }).click();
  await expect(page.locator('[data-timer-ended]')).toHaveText(/^Beendet, 3\d min$/);
  await expect(toast(page, /„A1“ eingetragen, 3\d min/)).toBeVisible();
  // The column is past now, the cycle moved on.
  await expect(sheet(page).locator('th[data-day]')).toHaveCount(2);
  await expect(sheet(page).locator('th[data-today-head]')).toContainText('Nächstes Mal');
  await expect(tab(page, 'B1')).toContainText('Nächste');

  // Going on takes the entry away, finishing brings back one.
  await page.getByRole('button', { name: 'Weiter trainieren' }).click();
  await expect(tick(page, 'Rudern, Satz 1')).toBeChecked();
  await page.getByRole('button', { name: 'Beenden' }).click();
  await expect(page.locator('[data-timer-ended]')).toBeVisible();

  await page.reload();
  await expect(page.locator('[data-timer-ended]')).toHaveText(/^Beendet, 3\d min$/, { timeout: 30_000 });
  await expect(sheet(page).locator('th[data-day]')).toHaveCount(2);
  await context.setOffline(false);
  await expect
    .poll(async () => {
      const res = await page.request.get('/api/sync/pull?cursor=0');
      return JSON.stringify(await res.json()).match(/"te:unitaaaaaa/g)?.length ?? 0;
    })
    .toBeGreaterThan(0);

  const phone = await browser.newContext({
    ...devices['iPhone 14'],
    baseURL: baseURL!,
    storageState: await context.storageState(),
  });
  const small = await phone.newPage();
  await small.clock.install({ time: await page.evaluate(() => Date.now()) });
  await small.goto('/trainings');
  await small.goto('/');
  await expect(small.getByText('A1 Rücken')).toHaveCount(1, { timeout: 30_000 });
  await phone.close();
});

test.describe('around the start of the day', () => {
  // One zone for the test and the browser: the start of the day is a wall clock hour.
  test.use({ timezoneId: 'UTC' });

  test('a page left open goes over to the new day', async ({ page }) => {
    const early = new Date(Date.now() - 24 * 60 * 60_000);
    early.setUTCHours(4, 58, 0, 0);
    await page.clock.install({ time: early });
    await deskAccount(page, null);
    await seed(page);
    await page.goto('/training-plan');
    const head = sheet(page).locator('th[data-today-head]');
    const label = (d: Date) => `${d.toISOString().slice(8, 10)}.${d.toISOString().slice(5, 7)}.`;
    await expect(head).toContainText(label(new Date(early.getTime() - 24 * 60 * 60_000)), {
      timeout: 30_000,
    });
    await page.clock.fastForward('03:00');
    await expect(head).toContainText(label(early));
  });
});
