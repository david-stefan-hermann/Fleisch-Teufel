import { currentBolusRules, today } from '@ft/shared';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { visit } from './routeRun';
import { rowEndViolations } from './rowEnds';
import { animationsDone, contrastViolations, headLineViolations, smallTargets } from './tapTargets';

const PASSWORD = 'e2e-password-123';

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
  await signIn(page, 'bolus-e2e@example.com');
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
  await signIn(page, `glucose-e2e-${test.info().retry}@example.com`);
  await logQuick(page, 'Brot mit Marmelade', { kcal: 280, protein: 9, carbs: 50, fat: 5 });
  const found: string[] = [];

  // Mehr → Blutzucker: no access yet, then its password once.
  await page.goto('/more');
  await expect(page.getByText('Nicht eingerichtet')).toHaveCount(2);
  await page.getByRole('link', { name: /^Blutzucker/ }).tap();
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
  found.push(...(await pageProblems(page, 'light')));

  // Zukka: `API_SECRET` as its SHA-1 in the header, readings as a list. Invented values.
  const headers = { 'api-secret': createHash('sha1').update(password).digest('hex') };
  expect((await request.get(`${address}/api/v1/experiments/test`, { headers })).ok()).toBe(true);
  const upload = async (minutesOld: number, sgv: number, direction: string) => {
    const date = Date.now() - minutesOld * 60_000;
    const entry = { type: 'sgv', date, dateString: new Date(date).toISOString(), sgv, direction };
    expect((await request.post(`${address}/api/v1/entries`, { headers, data: [entry] })).ok()).toBe(true);
  };

  // A reading that is too old: the panel as it was.
  await upload(14, 160, 'SingleUp');
  await visit(page, '/', 'light');
  const card = mealCard(page, 'Mittagessen');
  const answer = page.waitForResponse('**/api/glucose/latest');
  await card.getByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' }).tap();
  expect(((await (await answer).json()) as { reading: { mgdl: number } }).reading.mgdl).toBe(160);
  const heading = card.getByRole('heading', { name: /^Zucker in mmol\/l und Trend/ });
  await expect(heading).toHaveText('Zucker in mmol/l und Trend');
  const panelShot = async (name: string) => {
    await heading.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(name);
  };
  const plain = (await heading.boundingBox())!.height;

  // A fresh one arrives while the app is in the background: back in front the panel shows it.
  await upload(2, 122, 'FortyFiveUp');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(heading).toHaveText(/6,8↗vor\s2\sMin\.$/);
  await expect(heading.getByRole('img', { name: 'leicht steigend' })).toBeVisible();
  expect((await heading.boundingBox())!.height).toBe(plain);
  await expect(card.getByRole('button', { name: /^Essbeginn bei / }).first()).toBeVisible();
  found.push(...(await pageProblems(page, 'light')));
  await panelShot('panel-light');
  // The narrowest phone: the value keeps its line, the page its width.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: size.height });
  found.push(...(await pageProblems(page, 'light')).map((f) => `320 px: ${f}`));
  await panelShot('panel-320');
  await page.setViewportSize(size);

  await visit(page, '/', 'dark');
  await card.getByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' }).tap();
  await expect(heading).toHaveText(/6,8↗/);
  found.push(...(await pageProblems(page, 'dark')));
  await panelShot('panel-dark');

  // Offline the value stays while it is fresh, a new panel has none, and no message comes.
  await page.context().setOffline(true);
  await card.getByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' }).tap();
  await expect(heading).toHaveCount(0);
  await card.getByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' }).tap();
  await expect(heading).toHaveText('Zucker in mmol/l und Trend');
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
