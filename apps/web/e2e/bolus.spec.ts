import { currentBolusRules, today } from '@ft/shared';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PASSWORD } from './account';
import { createHash } from 'node:crypto';
import { visit } from './routeRun';
import { rowEndViolations } from './rowEnds';
import { animationsDone, contrastViolations, headLineViolations, smallTargets } from './tapTargets';

/** Registers (or, on a retry, signs in) the account BOLUS_ACCOUNTS names in playwright.config.ts. */
async function signIn(page: Page, email: string) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill(PASSWORD);
  const registered = page.waitForResponse((r) => r.url().endsWith('/api/auth/register'));
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  if ((await registered).status() === 409) {
    await page.goto('/login');
    await page.getByLabel('E-Mail').fill(email);
    await page.getByLabel('Passwort').fill(PASSWORD);
    await page.getByRole('button', { name: 'Anmelden' }).click();
  }
  await expect(page).toHaveURL(/\/(onboarding)?(\?.*)?$/);
  // Drawn, not only its address: see `createAccount`.
  await expect(page.locator('main').first()).toBeVisible();
}

/** A quick entry with macros into a meal of today ("Eingeben" on the food page). */
async function logQuick(
  page: Page,
  text: string,
  v: { kcal: number; protein: number; carbs: number; fat: number },
) {
  await expect(async () => {
    await page.goto('/photo?form=1&meal=1');
    await expect(page.getByLabel('Was hast du gegessen?')).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await page.getByLabel('Was hast du gegessen?').fill(text);
  await page.getByLabel('Kalorien').fill(String(v.kcal));
  await page.getByLabel('Protein').fill(String(v.protein));
  await page.getByLabel('Kohlenh.').fill(String(v.carbs));
  await page.getByLabel('Fett').fill(String(v.fat));
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page.getByText(`${v.kcal} kcal eingetragen`)).toBeVisible();
}

const mealCard = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });

async function swipeLeft(page: Page, row: Locator) {
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = Math.min(box.x + 200, page.viewportSize()!.width - 30);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const dx of [10, 40, 80, 120, 160]) await page.mouse.move(x - dx, y);
  await page.mouse.up();
}

test('bolus advice: syringe, panel, a glucose row sets the time, "geändert", swipe deletes and undo', async ({
  page,
}) => {
  await signIn(page, `bolus-${test.info().project.name}@example.com`);
  await logQuick(page, 'Pizza Salami', { kcal: 917, protein: 39, carbs: 95, fat: 42 });
  await page.goto('/');
  const card = mealCard(page, 'Mittagessen');
  const syringe = card.getByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' });
  await syringe.click();
  await expect(syringe).toHaveAttribute('aria-expanded', 'true');
  await expect(card.getByText('Pizza-Typ')).toBeVisible();
  await expect(card.getByText('70 / 30')).toBeVisible();
  await expect(card.getByText('30 % über 3 Std.')).toBeVisible();
  await expect(card.getByText('direkt', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('bolus-panel.png') });

  // The rows of the rules that apply on the browser's app day (from version 6 a fourth one for a high start).
  const now = await page.evaluate(() => {
    const d = new Date();
    return [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()] as const;
  });
  const high = currentBolusRules(today(new Date(...now))).glucose.highFromMmol !== undefined;
  const marks = card.getByRole('button', { name: /^Essbeginn bei / });
  await expect(marks).toHaveCount(high ? 4 : 3);
  await card
    .getByRole('button', { name: high ? /^Essbeginn bei 5,6 bis 8,0/ : /^Essbeginn bei über 5,6/ })
    .click();
  const toast = page.getByText(/^Bolus eingetragen, \d\d:\d\d$/);
  await expect(toast).toBeVisible();
  const time = (await toast.textContent())!.slice(-5);
  await expect(
    page.getByLabel(new RegExp(`^Mittagessen um ${time}(, Nacht auf [^,]+)?, Uhrzeit ändern$`)),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: 'Essenszeit' })).toBeVisible();
  const row = card.getByRole('button', { name: /^Bolus\s*95 g KH · direkt vorher · 70\/30 über 3 Std\.$/ });
  await expect(row).toBeVisible();
  await expect(syringe).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('bolus-row.png') });

  // Another entry in the meal: the row says "geändert", its panel offers the new advice.
  await logQuick(page, 'Apfelschorle', { kcal: 72, protein: 0, carbs: 16, fat: 0 });
  await page.goto('/');
  await expect(card.getByText('geändert')).toBeVisible();
  await card
    .getByRole('button', { name: /^Bolus/ })
    .first()
    .click();
  await expect(card.getByText('Gespeichert: 95 g KH · direkt vorher · 70/30 über 3 Std.')).toBeVisible();
  await expect(card.getByText('111 g')).toBeVisible();
  await expect(marks).toHaveCount(high ? 4 : 3);
  await card
    .getByRole('button', { name: /^Bolus/ })
    .first()
    .click();

  // Swipe deletes the bolus (the time stays), undo brings it back.
  await swipeLeft(page, card.getByText('Bolus', { exact: true }));
  await page.getByRole('button', { name: 'Bolus löschen' }).click();
  await expect(page.getByText('Bolus gelöscht')).toBeVisible();
  await expect(card.getByText('Bolus', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Essenszeit' })).toHaveCount(0);
  await expect(
    page.getByLabel(new RegExp(`^Mittagessen um ${time}(, Nacht auf [^,]+)?, Uhrzeit ändern$`)),
  ).toBeVisible();
  await expect(card.getByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' })).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(card.getByText('Bolus', { exact: true })).toBeVisible();
  await expect(card.getByText('geändert')).toBeVisible();
});

test('an account without BOLUS_ACCOUNTS sees no syringe', async ({ page }) => {
  await signIn(page, `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await logQuick(page, 'Pizza Salami', { kcal: 917, protein: 39, carbs: 95, fat: 42 });
  await page.goto('/');
  await expect(page.getByText('Pizza Salami')).toBeVisible();
  await expect(page.getByRole('button', { name: /Bolus-Empfehlung/ })).toHaveCount(0);
});

const ARROW_NAMES = {
  Flat: 'gleichbleibend',
  FortyFiveUp: 'leicht steigend',
  SingleUp: 'steigend',
  DoubleUp: 'stark steigend',
  FortyFiveDown: 'leicht fallend',
  SingleDown: 'fallend',
  DoubleDown: 'stark fallend',
} as const;

/**
 * How far (px) the drawn arrow stands below the middle of the digits, and the pair right of the middle of its
 * column. By the ink, not the boxes: the digits by the font's own metrics, the arrow by its strokes.
 */
const valueOffsets = (page: Page) =>
  page.locator('[data-glucose-value]').evaluate((el) => {
    const text = el.firstElementChild!.firstChild!;
    const range = document.createRange();
    range.selectNodeContents(text);
    const digits = range.getBoundingClientRect();
    const style = getComputedStyle(el.firstElementChild!);
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const m = ctx.measureText('0');
    // The text box is the font's content area: ascent above the baseline, descent below it.
    const baseline =
      digits.top +
      (digits.height * m.fontBoundingBoxAscent) / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
    const middle = baseline - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    const strokes = [...el.querySelectorAll('svg path')].map((p) => p.getBoundingClientRect());
    const top = Math.min(...strokes.map((r) => r.top));
    const bottom = Math.max(...strokes.map((r) => r.bottom));
    const right = Math.max(...strokes.map((r) => r.right));
    const column = el.closest('div')!.getBoundingClientRect();
    return {
      direction: el.querySelector('[role=img]')?.getAttribute('aria-label') ?? null,
      vertical: (top + bottom) / 2 - middle,
      pair: (digits.left + right) / 2 - (column.left + column.right) / 2,
      gap: Math.min(...strokes.map((r) => r.left)) - digits.right,
    };
  });

/** What the route run checks on every page (its account lacks the feature), here in both themes. */
async function pageProblems(page: Page, theme: 'light' | 'dark'): Promise<string[]> {
  const found = [
    ...(await smallTargets(page)),
    ...(await contrastViolations(page)),
    // Not on the diary: the 32 px check of the panel's rows (`RowIcon filled`) stands 2 px off the head's ⋯.
    ...(new URL(page.url()).pathname === '/' ? [] : await rowEndViolations(page)),
    ...(await headLineViolations(page)),
  ];
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (wide > 0) found.push(`${wide} px wider than the screen`);
  return found.map((f) => `${theme} ${f}`);
}

test('glucose: access under Mehr, a reading uploaded like Zukka does, the value in the panel', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const shot = (name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
  await signIn(page, `glucose-${test.info().retry}-${test.info().project.name}@example.com`);
  await logQuick(page, 'Brot mit Marmelade', { kcal: 280, protein: 9, carbs: 50, fat: 5 });
  const found: string[] = [];

  // Mehr → Blutzucker: no access yet, then its password once.
  await page.goto('/more');
  await page.getByRole('link', { name: /^Blutzucker\s*Nicht eingerichtet$/ }).tap();
  await expect(page).toHaveURL(/\/settings\/glucose$/);
  for (const theme of ['light', 'dark'] as const) {
    await visit(page, '/settings/glucose', theme);
    await expect(page.getByText('nicht eingerichtet')).toBeVisible();
    found.push(...(await pageProblems(page, theme)));
    await shot(`access-none-${theme}`);
  }
  await page.getByRole('button', { name: 'Zugang erstellen' }).tap();
  const password = await page.getByRole('group', { name: 'Passwort' }).locator('code').innerText();
  expect(password.length).toBeGreaterThan(20);
  await shot('access-new-dark');
  const address = await page.getByRole('group', { name: 'Adresse' }).locator('code').innerText();
  expect(address).toBe(new URL(page.url()).origin);
  found.push(...(await pageProblems(page, 'dark')));
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  // The buttons change their colours in a transition.
  await animationsDone(page);
  found.push(...(await pageProblems(page, 'light')));

  // Zukka: `API_SECRET` as its SHA-1 in the header, readings as a list. Invented values.
  const headers = { 'api-secret': createHash('sha1').update(password).digest('hex') };
  expect((await request.get(`${address}/api/v1/experiments/test`, { headers })).ok()).toBe(true);
  /** Readings every 5 minutes, the last one `minutesOld`; each call replaces what was there. */
  const upload = async (minutesOld: number, sgvs: number[], direction: string) => {
    expect(
      (
        await request.delete(
          `${address}/api/v1/entries.json?find[date][$gte]=0&find[date][$lte]=${Date.now() + 600_000}`,
          { headers },
        )
      ).ok(),
    ).toBe(true);
    const data = sgvs.map((sgv, i) => {
      const date = Date.now() - (minutesOld + (sgvs.length - 1 - i) * 5) * 60_000;
      return { type: 'sgv', date, dateString: new Date(date).toISOString(), sgv, direction };
    });
    expect((await request.post(`${address}/api/v1/entries`, { headers, data })).ok()).toBe(true);
  };

  // Readings that are too old: no value, no row, one line that says so.
  await upload(14, [160, 160, 160], 'SingleUp');
  await visit(page, '/', 'light');
  const card = mealCard(page, 'Mittagessen');
  const syringe = card.getByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' });
  await syringe.tap();
  const note = card.getByRole('status');
  const value = card.locator('[data-glucose-value]');
  const suggested = card.locator('[data-suggested]');
  const rows = card.getByRole('list', { name: 'Nach Blutzucker und Trend' });
  await expect(note).toHaveText('kein aktueller Wert, Zeile selbst wählen');
  await expect(value).toHaveCount(0);
  await expect(suggested).toHaveCount(0);
  const panelShot = async (name: string) => {
    await rows.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(name);
  };
  const rowsBelowHead = async () => (await rows.boundingBox())!.y - (await syringe.boundingBox())!.y;
  const place = await rowsBelowHead();
  found.push(...(await pageProblems(page, 'light')));
  await panelShot('panel-none-light');

  // Fresh ones arrive while the app is in the background: back in front the panel shows value and row.
  await upload(2, [121, 121, 122, 122], 'FortyFiveUp');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(value).toHaveText('6,8\u00a0mmol/l');
  await expect(value.getByRole('img', { name: 'leicht steigend' })).toBeVisible();
  await expect(card.getByText(/^vor\s2\sMin\.$/)).toBeVisible();
  await expect(suggested).toHaveCount(1);
  await expect(suggested).toHaveAccessibleName(/^Essbeginn bei 5,6 bis 8,0 .*, passt zum aktuellen Wert$/);
  await expect(note).toHaveText('');
  expect(await rowsBelowHead(), 'the rows stay where they are').toBe(place);
  found.push(...(await pageProblems(page, 'light')));
  await panelShot('panel-light');

  // Every arrow sits centred on the digits, and value plus arrow under the heading.
  const size = page.viewportSize()!;
  for (const [sgvs, direction] of [
    [[121, 121, 121], 'Flat'],
    [[121, 121, 121], 'FortyFiveUp'],
    [[121, 121, 121], 'SingleUp'],
    [[121, 121, 121], 'DoubleUp'],
    [[140, 130, 120], 'FortyFiveDown'],
    [[140, 130, 120], 'SingleDown'],
    [[140, 130, 120], 'DoubleDown'],
  ] as const) {
    await upload(2, [...sgvs], direction);
    const answer = page.waitForResponse('**/api/glucose/recent');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await answer;
    await expect(value).toBeVisible();
    await expect
      .poll(() => valueOffsets(page), { message: direction })
      .toMatchObject({ direction: ARROW_NAMES[direction] });
    const off = await valueOffsets(page);
    expect(Math.abs(off.vertical), `${direction}: arrow against the digits`).toBeLessThanOrEqual(0.75);
    expect(Math.abs(off.pair), `${direction}: pair against the heading`).toBeLessThanOrEqual(0.75);
  }

  // The narrowest phone: the figures keep their lines, the page its width; here with a row about to be low.
  await upload(2, [110, 104, 98, 92], 'SingleDown');
  await page.setViewportSize({ width: 320, height: size.height });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(suggested).toHaveAccessibleName(/^Essbeginn bei unter 4,3 oder bald unter 3,9: sofort essen/);
  found.push(...(await pageProblems(page, 'light')).map((f) => `320 px: ${f}`));
  await panelShot('panel-320');
  await page.setViewportSize(size);

  await visit(page, '/', 'dark');
  await syringe.tap();
  await expect(suggested).toHaveCount(1);
  found.push(...(await pageProblems(page, 'dark')));
  await panelShot('panel-dark');

  // Offline the value stays while it is fresh, a new panel has none, and no toast comes.
  await page.context().setOffline(true);
  await expect(value).toBeVisible();
  await syringe.tap();
  await expect(rows).toHaveCount(0);
  await syringe.tap();
  await expect(note).toHaveText('kein aktueller Wert, Zeile selbst wählen');
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  await page.context().setOffline(false);

  // The access names the reception; deleting it asks, and the program is refused from then on.
  for (const theme of ['light', 'dark'] as const) {
    await visit(page, '/more', theme);
    await expect(page.getByText(/^Zuletzt empfangen heute, /)).toBeVisible();
    await page.getByText('Blutzucker').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(`more-${theme}`);
    await visit(page, '/settings/glucose', theme);
    await expect(page.getByText(/^heute, /)).toBeVisible();
    await expect(page.getByText(password)).toHaveCount(0);
    found.push(...(await pageProblems(page, theme)));
    await shot(`access-set-${theme}`);
  }
  await page.getByRole('button', { name: 'Zugang löschen' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Zugang löschen?' });
  await expect(dialog).toBeVisible();
  await animationsDone(page);
  await shot('access-delete');
  await dialog.getByRole('button', { name: 'Löschen' }).tap();
  await expect(page.getByRole('button', { name: 'Zugang erstellen' })).toBeVisible();
  expect((await request.get(`${address}/api/v1/experiments/test`, { headers })).status()).toBe(401);
  expect(found).toEqual([]);
});
