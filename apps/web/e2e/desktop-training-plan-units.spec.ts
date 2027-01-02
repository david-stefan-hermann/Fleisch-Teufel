import { CYCLE_REST, freeSessionId, trainingRowId } from '@ft/shared';
import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { appDay } from './days';
import { deskAccount, toast } from './deskAccount';

/**
 * The view "Plan" of the training plan, its exercise windows without the 3D files, and what a plan can do. The plan is
 * invented.
 */
test.use({ viewport: { width: 1600, height: 900 }, userAgent: devices['Desktop Chrome'].userAgent });

const UNIT_A = 'unitaaaaaa';
const UNIT_B = 'unitbbbbbb';
const [ROW, PULL, SQUAT] = ['exrowwwwww', 'expullllll', 'exsquatttt'];

const exercise = (id: string, name: string, over: object = {}) => ({
  ...{ id, name, warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' },
  ...{ superset: false, alt: null, note: '', clip: null },
  ...over,
});

/** Two units and one finished training of the first a week ago. */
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
        ...base('e2e-plan-units'),
        name: 'Beispielplan',
        units: [
          {
            id: UNIT_A,
            code: 'A1',
            name: 'Rücken',
            exercises: [exercise(ROW, 'Rudern'), exercise(PULL, 'Klimmzug', { load: 'band' })],
          },
          { id: UNIT_B, code: 'B1', name: 'Beine', exercises: [exercise(SQUAT, 'Kniebeuge')] },
        ],
        cycle: [UNIT_A, CYCLE_REST, UNIT_B],
        purgedAt: null,
      },
    },
    {
      table: 'trainingSessions',
      data: {
        ...base(session),
        ...{ planId: 'e2e-plan-units', unitId: UNIT_A, unitName: 'A1 Rücken', date: day, state: 'done' },
        ...{ log: null, baseMs: null, minutes: 45, logged: false, seen: null, marks: null, purgedAt: null },
      },
    },
    row(ROW, 'Rudern', 0, { '1': cell('40', '10'), '2': cell('42', '9') }),
    row(PULL, 'Klimmzug', 1, { '1': cell('lila', '6'), '2': cell('lila', '5') }),
  ];
  const res = await page.request.post('/api/sync/push', { data: { records } });
  expect(res.ok()).toBe(true);
  expect(((await res.json()) as { rejected: unknown[] }).rejected).toEqual([]);
}

/** The finished set of the week before in the sheet. */
const PAST = /^Rudern(?: eng)?, Satz 2, \d\d\.\d\d\., Last$/;
const column = (page: Page, code: string) => page.locator(`[data-plan-column][aria-label="${code}"]`);
const names = (page: Page, code: string) => column(page, code).locator('[data-plan-name]');
const columns = (page: Page) => page.locator('[data-plan-column]');
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
const view = (page: Page, name: string) =>
  page.getByRole('radiogroup', { name: 'Ansicht' }).getByRole('radio', { name });
const planMenu = (page: Page, name: string) =>
  page.getByRole('button', { name: `Plan ${name}`, exact: true }).click();
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });

async function open(page: Page) {
  await deskAccount(page, null);
  await seed(page);
  await page.goto('/training-plan');
  await view(page, 'Plan').click({ timeout: 30_000 });
  await expect(names(page, 'A1')).toHaveText(['Rudern', 'Klimmzug'], { timeout: 30_000 });
}

/** Drags with the real mouse; `over` looks at the page while the button is still down. */
async function drag(page: Page, from: Locator, to: { x: number; y: number }, over?: () => Promise<void>) {
  const box = (await from.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await over?.();
  await page.mouse.up();
}
const line = (page: Page) => page.locator('[data-drop-line]');

/** The window once it stands in the middle of the screen. */
async function centred(window: Locator) {
  await expect(window).toHaveAttribute('data-near', 'open');
  const box = (await window.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - window.page().viewportSize()!.width / 2)).toBeLessThan(2);
  return box;
}

test('a unit is dragged to where the line stands, and nothing else is marked', async ({ page }) => {
  await open(page);
  const heads = () => columns(page).evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  expect(await heads()).toEqual(['A1', 'Pause', 'B1']);
  await expect(column(page, 'A1').getByRole('heading')).toHaveText('Rücken');
  await expect(column(page, 'A1').getByText('Einheit A1')).toBeVisible();
  const first = (await column(page, 'A1').boundingBox())!;
  const last = (await column(page, 'B1').boundingBox())!;
  await drag(
    page,
    column(page, 'B1').locator('[data-plan-grip]'),
    { x: first.x + 20, y: last.y + 40 },
    async () => {
      const mark = (await line(page).boundingBox())!;
      expect(mark.height).toBeGreaterThan(mark.width);
      expect(mark.x + mark.width).toBeLessThanOrEqual(first.x);
      // The whole column is what goes.
      await expect(column(page, 'B1')).toHaveAttribute('data-drag-source', '');
    },
  );
  await expect(line(page)).toHaveCount(0);
  await expect.poll(heads).toEqual(['B1', 'A1', 'Pause']);
  await toast(page, 'Ablauf umgestellt').getByRole('button', { name: 'Rückgängig' }).click();
  await expect.poll(heads).toEqual(['A1', 'Pause', 'B1']);
});

test('an exercise lands where the line lay, also in another unit', async ({ page }) => {
  await open(page);
  const row = (name: string) => page.locator(`[data-plan-row][data-name="${name}"]`);
  const squat = (await row('Kniebeuge').boundingBox())!;
  await drag(page, row('Klimmzug'), { x: squat.x + squat.width / 2, y: squat.y + 4 }, async () => {
    const mark = (await line(page).boundingBox())!;
    expect(mark.width).toBeGreaterThan(mark.height);
    expect(Math.abs(mark.y + mark.height / 2 - squat.y)).toBeLessThan(6);
  });
  await expect(names(page, 'B1')).toHaveText(['Klimmzug', 'Kniebeuge']);
  await expect(names(page, 'A1')).toHaveText(['Rudern']);
  // No editor opens after a drag.
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a change of the plan shows in "Training" at once and leaves what was done', async ({ page }) => {
  await open(page);
  await column(page, 'A1')
    .getByRole('button', { name: /Rudern/ })
    .click();
  const editor = dialog(page, 'Übung');
  await editor.getByLabel('Name', { exact: true }).fill('Rudern eng');
  await editor.getByLabel('Arbeitssätze', { exact: true }).fill('3');
  await expect(names(page, 'A1')).toHaveText(['Rudern eng', 'Klimmzug']);
  await editor.getByRole('button', { name: 'Fertig' }).click();
  await expect(toast(page, 'Plan geändert')).toBeVisible();

  await view(page, 'Training').click();
  await page.getByRole('tab', { name: /^A1/ }).click();
  const sheet = page.locator('[data-sheet]');
  await expect(sheet.getByLabel('Rudern eng, Satz 3, Last', { exact: true })).toBeVisible();
  await expect(sheet.getByLabel(PAST)).toHaveValue('42');

  await toast(page, 'Plan geändert').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(sheet.getByLabel('Rudern, Satz 2, Last', { exact: true })).toBeVisible();
  await expect(sheet.getByLabel(/Satz 3, Last/)).toHaveCount(0);
});

test('without 3D files the windows show history and search alone, centred and equal', async ({ page }) => {
  await open(page);
  await view(page, 'Training').click();
  await page.getByRole('tab', { name: /^A1/ }).click();
  await page.locator('[data-sheet]').getByRole('button', { name: 'Rudern', exact: true }).click();
  const history = dialog(page, 'Rudern');
  await expect(history).toContainText('42 × 9');
  await expect(history.locator('[data-3d]')).toHaveCount(0);
  const first = await centred(history);
  await history.getByRole('button', { name: 'Schließen' }).click();

  await view(page, 'Plan').click();
  await column(page, 'B1').getByRole('button', { name: 'Neue Übung' }).click();
  const search = dialog(page, 'Übung hinzufügen');
  const second = await centred(search);
  expect(second.width).toBe(first.width);
  expect(Math.abs(second.height - first.height)).toBeLessThan(2);
  await search.getByRole('combobox', { name: 'Übung suchen oder neu' }).fill('Beinpresse');
  await expect(search.getByRole('option', { name: '„Beinpresse“ verwenden' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(names(page, 'B1')).toHaveText(['Kniebeuge', 'Beinpresse']);
});

test('a removed unit comes back with its finished training', async ({ page }) => {
  await open(page);
  await planMenu(page, 'Beispielplan');
  await expect(item(page, 'Entfernte Einheit zurückholen')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await column(page, 'A1').getByRole('button', { name: 'Aktionen für A1' }).click();
  await item(page, 'Entfernen').click();
  await expect(column(page, 'A1')).toHaveCount(0);
  await planMenu(page, 'Beispielplan');
  await item(page, 'Entfernte Einheit zurückholen').click();
  const back = dialog(page, 'Entfernte Einheit zurückholen');
  await expect(back).toContainText('A1 Rücken');
  await expect(back).toContainText('Zuletzt');
  await back.getByRole('button', { name: 'Zurückholen' }).click();
  await expect(names(page, 'A1')).toHaveText(['Rudern', 'Klimmzug']);
  await view(page, 'Training').click();
  await page.getByRole('tab', { name: /^A1/ }).click();
  await expect(page.locator('[data-sheet]').getByLabel(PAST)).toHaveValue('42');
});

test('a new plan begins empty with a button for its first unit; duplicate, switch, rename', async ({
  page,
}) => {
  await open(page);
  await planMenu(page, 'Beispielplan');
  await item(page, 'Neuer Plan').click();
  await page.getByRole('textbox', { name: 'Name des Plans' }).fill('Zweiter');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Noch keine Einheit', { exact: true })).toBeVisible();
  await expect(columns(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Neue Einheit' }).click();
  await page.getByRole('textbox', { name: 'Kurzname, etwa C1' }).fill('C1');
  await page.keyboard.press('Enter');
  await expect(column(page, 'C1')).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(columns(page)).toHaveCount(2);

  await planMenu(page, 'Zweiter');
  await item(page, 'Duplizieren').click();
  await expect(page.getByRole('button', { name: 'Plan Zweiter Kopie' })).toBeVisible();
  await expect(column(page, 'C1')).toBeVisible();
  await planMenu(page, 'Zweiter Kopie');
  await item(page, 'Beispielplan').click();
  await expect(names(page, 'A1')).toHaveText(['Rudern', 'Klimmzug']);
});
