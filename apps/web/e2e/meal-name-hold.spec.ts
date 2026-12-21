import { expect, test, type Page } from '@playwright/test';
import { mealHeadLink } from './mealName';

/**
 * The meal card's head (plan 2026-12-tagebuch-koepfe, point 5): name, kcal and chevron are one link to
 * the meal's page; a press and hold on it opens the name picker. With real touch (Chromium, CDP): a tap
 * opens the page, a hold opens the picker and its release opens nothing behind it, a finger that scrolls
 * from the name opens nothing; the hold selects no text and shows no callout. In WebKit (the iPhone's
 * engine, where Playwright sends no touch moves) the same press runs on pointer events. On the meal's
 * page a plain tap on the name opens the picker.
 */

async function registerWithMeals(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`hold-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  // Three meals, so the diary is longer than the screen.
  for (const [meal, name] of [
    [0, 'Haferbrei'],
    [1, 'Suppe'],
    [2, 'Brot'],
  ] as const) {
    await expect(async () => {
      await page.goto(`/photo?form=1&meal=${meal}`);
      await expect(page.getByLabel('Was hast du gegessen?')).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await page.getByLabel('Was hast du gegessen?').fill(name);
    await page.getByLabel('Kalorien').fill('300');
    await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }
  await page.goto('/');
  await expect(mealHeadLink(page, 'Mittagessen')).toBeVisible();
}

/** The centre of the head link of a meal, scrolled to the middle of the screen. */
async function centreOf(page: Page, meal: string) {
  const link = mealHeadLink(page, meal);
  await link.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await link.boundingBox())!;
  return { x: box.x + Math.min(40, box.width / 2), y: box.y + box.height / 2 };
}

const selection = (page: Page) => page.evaluate(() => window.getSelection()?.toString() ?? '');

test.describe('real touch (Chromium)', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'CDP touch events');

  test('tap opens the page, a hold opens the picker and nothing behind it, a scroll opens nothing', async ({
    page,
  }) => {
    await registerWithMeals(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });

    // A finger that scrolls from the name: no picker, no page, the diary moved.
    let p = await centreOf(page, 'Mittagessen');
    const scrolledBefore = await page.evaluate(() => window.scrollY);
    await touch('touchStart', p.x, p.y);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', p.x, p.y - i * 15);
      await page.waitForTimeout(16);
    }
    // The finger rests past the hold time after the scroll began.
    await page.waitForTimeout(600);
    await touch('touchEnd');
    await page.waitForTimeout(300);
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe('/');
    expect(await page.evaluate(() => window.scrollY)).not.toBe(scrolledBefore);

    // A hold: the picker opens while the finger rests, its release opens no page and selects no text.
    p = await centreOf(page, 'Mittagessen');
    await touch('touchStart', p.x, p.y);
    await page.waitForTimeout(600);
    await expect(page.getByRole('menu')).toBeVisible();
    await touch('touchEnd');
    await page.waitForTimeout(400);
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(page.getByRole('menuitemcheckbox', { name: 'Mittagessen' })).toBeChecked();
    expect(new URL(page.url()).pathname).toBe('/');
    expect(await selection(page)).toBe('');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    // A tap opens the meal's page.
    p = await centreOf(page, 'Mittagessen');
    await touch('touchStart', p.x, p.y);
    await page.waitForTimeout(60);
    await touch('touchEnd');
    await expect(page).toHaveURL(/\/diary-meal\?/);
    await expect(page.getByRole('menu')).toHaveCount(0);
  });

  test('a hold picks another name for the meal', async ({ page }) => {
    await registerWithMeals(page);
    const cdp = await page.context().newCDPSession(page);
    const p = await centreOf(page, 'Abendessen');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await page.waitForTimeout(600);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.getByRole('menuitemcheckbox', { name: 'Snacks' }).click();
    await expect(mealHeadLink(page, 'Snacks')).toBeVisible();
    await expect(mealHeadLink(page, 'Abendessen')).toHaveCount(0);
  });
});

test('the head link selects no text and shows no callout; a press and hold opens the picker, a click the page', async ({
  page,
}) => {
  await registerWithMeals(page);
  const link = mealHeadLink(page, 'Mittagessen');
  const style = await link.evaluate((el) => {
    const s = getComputedStyle(el) as CSSStyleDeclaration & { webkitTouchCallout?: string };
    return {
      select: s.userSelect || s.webkitUserSelect,
      callout: CSS.supports('-webkit-touch-callout', 'none') ? s.webkitTouchCallout : 'none',
    };
  });
  expect(style).toEqual({ select: 'none', callout: 'none' });

  // A touch press on pointer events (WebKit gets no touch moves from Playwright): rest, release, click.
  const p = await centreOf(page, 'Mittagessen');
  const init = { pointerId: 7, isPrimary: true, button: 0, pointerType: 'touch', clientX: p.x, clientY: p.y };
  // A handle: once the picker is open, the page under it is hidden from the role queries.
  const el = (await link.elementHandle())!;
  await el.dispatchEvent('pointerdown', init);
  await page.waitForTimeout(600);
  await expect(page.getByRole('menu')).toBeVisible();
  await el.dispatchEvent('pointerup', init);
  await el.dispatchEvent('click', { button: 0, clientX: p.x, clientY: p.y });
  await page.waitForTimeout(300);
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  // A short press is a plain link.
  await link.tap();
  await expect(page).toHaveURL(/\/diary-meal\?/);

  // On the meal's page a plain tap on the name opens the same picker.
  await page.getByRole('button', { name: 'Mittagessen, Name ändern' }).tap();
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Mittagessen' })).toBeChecked();
  await page.getByRole('menuitemcheckbox', { name: 'Abendessen' }).click();
  await expect(page.getByRole('button', { name: 'Abendessen, Name ändern' })).toBeVisible();
});
