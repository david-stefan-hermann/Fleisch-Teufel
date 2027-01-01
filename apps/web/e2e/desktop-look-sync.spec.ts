import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { PASSWORD } from './account';
import { deskAccount, navLink, openDeskPage, sideNav } from './deskAccount';

/** What the account's settings say of the look, on the server. */
const serverLook = (page: Page) =>
  page.evaluate(async () => {
    const { changes } = (await (await fetch('/api/sync/pull?since=0')).json()) as {
      changes: { table: string; data: { look?: Record<string, { v: unknown }> | null; updatedAt: number } }[];
    };
    const settings = changes.findLast((c) => c.table === 'settings')?.data;
    return {
      updatedAt: settings?.updatedAt,
      look: Object.fromEntries(Object.entries(settings?.look ?? {}).map(([k, e]) => [k, e.v])),
    };
  });

async function signIn(browser: Browser, email: string, use: object = {}): Promise<Page> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, ...use });
  await context.addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  return page;
}
/** Back to the window: the app asks the server. */
const comeBack = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('focus')));

test('the app looks the same on a second computer and on the phone', async ({ page, browser }) => {
  const email = await deskAccount(page, 3);
  // The seed brings no settings; a person has some from the setup on.
  await page.evaluate(async () => {
    const data = {
      id: 'profile',
      updatedAt: Date.now(),
      deleted: false,
      sex: 'male',
      birthDate: '1990-05-01',
      heightCm: 180,
      activityLevel: 'light',
      targetWeightKg: null,
      weeklyRateKg: 0,
      goalKind: null,
      mealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
      addExerciseCalories: true,
      onboardedAt: 1,
    };
    await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ records: [{ table: 'settings', data }] }),
    });
  });
  await openDeskPage(page, '/overview');
  const course = (p: Page) => p.getByRole('heading', { name: 'Verlauf', exact: true });
  await expect(course(page)).toBeVisible();

  await sideNav(page).getByRole('button', { name: 'Dunkle Darstellung' }).click();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await page.getByRole('button', { name: 'Karten' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Verlauf' }).click();
  await page.keyboard.press('Escape');
  await expect(course(page)).toBeHidden();
  await expect
    .poll(async () => (await serverLook(page)).look, { timeout: 15_000 })
    .toMatchObject({ 'app.theme': 'dark', 'desk.overview.hidden': ['course'] });

  // A second computer.
  const second = await signIn(browser, email, { viewport: { width: 1440, height: 900 } });
  await expect(second.locator('html')).toHaveClass(/\bdark\b/, { timeout: 15_000 });
  await openDeskPage(second, '/overview');
  await expect(course(second)).toBeHidden();
  // Going through the pages writes nothing.
  const before = await serverLook(second);
  await navLink(second, 'Analyse').click();
  await expect(second.getByRole('heading', { level: 1, name: 'Analyse' })).toBeVisible();
  await navLink(second, 'Übersicht').click();
  await second.waitForTimeout(2500);
  expect(await serverLook(second)).toEqual(before);

  // A phone gets the theme.
  const phone = await signIn(browser, email, devices['iPhone 15']);
  await expect(phone.locator('html')).toHaveClass(/\bdark\b/, { timeout: 15_000 });
  await phone.reload();
  await expect(phone.locator('html')).toHaveClass(/\bdark\b/);

  // Changed on the second computer, the first takes it over while it is open.
  await sideNav(second).getByRole('button', { name: 'Helle Darstellung' }).click();
  await expect
    .poll(async () => (await serverLook(second)).look['app.theme'], { timeout: 15_000 })
    .toBe('light');
  await comeBack(page);
  await expect(page.locator('html')).toHaveClass(/\blight\b/, { timeout: 15_000 });
  await expect(course(page)).toBeHidden();
  await second.context().close();
  await phone.context().close();
});
