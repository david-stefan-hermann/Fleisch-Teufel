import { expect, test, type Locator, type Page } from '@playwright/test';
import { seedRoutes } from './routeSeed';
import { mealHeadLink, openMealNameMenu } from './mealName';
import { headOverlapViolations } from './tapTargets';
import { expectQuickEntrySaved } from './quickEntry';

/**
 * Runs in the WebKit/iPhone project: date inputs (birth date in the onboarding) must not overflow
 * the screen. WebKit on Linux is not iOS Safari, but it shares the date-input box model that caused
 * the overflow; the final check is still on a real iPhone.
 */
test('onboarding date input fits the iPhone screen', async ({ page }, info) => {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(`ios-${Date.now()}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);

  const birth = page.getByLabel('Geburtsdatum');
  await birth.fill('1990-05-17');
  const viewport = page.viewportSize()!;
  const box = (await birth.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 8);
  expect(box.height).toBeLessThanOrEqual(48);
  const height = (await page.getByLabel('Größe').boundingBox())!.height;
  expect(Math.abs(box.height - height)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('onboarding-iphone.png') });

  // Profile: date field next to a number field: both inputs start at the same height and the date
  // value is vertically centred like the number.
  await page.goto('/settings/profile');
  const pBirth = page.getByLabel('Geburtsdatum');
  await pBirth.fill('2001-04-29');
  const date = (await pBirth.boundingBox())!;
  const size = (await page.getByLabel('Größe').boundingBox())!;
  expect(Math.abs(date.y - size.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(date.height - size.height)).toBeLessThanOrEqual(2);
  await page.screenshot({ path: info.outputPath('profile-iphone.png') });

  // Account: nothing sticks out of its card.
  await page.goto('/settings/account');
  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll('main section')].some((s) => {
      const r = s.getBoundingClientRect();
      return [...s.querySelectorAll('button')].some((b) => b.getBoundingClientRect().right > r.right + 0.5);
    }),
  );
  expect(overflow).toBe(false);
});

test('no zoom: viewport forbids scaling, html blocks pinch, inputs are at least 16px', async ({ page }) => {
  await page.goto('/login');
  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(viewport).toContain('maximum-scale=1');
  expect(viewport).toContain('user-scalable=no');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction)).toBe(
    'pan-x pan-y',
  );
  // Gesture events (iOS pinch) are cancelled.
  const prevented = await page.evaluate(() => {
    const e = new Event('gesturestart', { cancelable: true });
    document.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(prevented).toBe(true);
  const sizes = await page.evaluate(() =>
    [...document.querySelectorAll('input')].map((i) => parseFloat(getComputedStyle(i).fontSize)),
  );
  expect(sizes.length).toBeGreaterThan(0);
  for (const s of sizes) expect(s).toBeGreaterThanOrEqual(16);
});

test.describe('375 px (iPhone mini and SE)', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('a long meal name runs inside its header, with reduced motion it stands still', async ({ page }) => {
    await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
    await page.goto('/login');
    await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
    await page.getByLabel('E-Mail').fill(`marquee-${Date.now()}@example.com`);
    await page.getByLabel('Passwort').fill('e2e-password-123');
    await page.getByRole('button', { name: 'Konto erstellen' }).click();
    await expect(page).toHaveURL(/\/onboarding$/);

    // The app may still be settling on the onboarding page and interrupt this navigation.
    await expect(async () => {
      await page.goto('/photo?form=1&meal=1');
      await expect(page.getByLabel('Was hast du gegessen?')).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await page.getByLabel('Was hast du gegessen?').fill('Suppe');
    await page.getByLabel('Kalorien').fill('1385');
    await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
    await expectQuickEntrySaved(page);
    await expect(page.getByText('Suppe', { exact: true })).toBeVisible();
    await page.goto('/');

    const long = 'Kuchen bei Oma nach dem langen Spazierga'; // 40 characters
    await openMealNameMenu(page, 'Mittagessen');
    await page.getByRole('menuitem', { name: 'Eigener Name' }).click();
    await page.getByLabel('Name', { exact: true }).fill(long);
    await page.getByRole('button', { name: 'Speichern' }).click();

    const slot = page.locator('[data-meal]').first();
    // The head's name, the target of the name menu (the rows below have their own `RowTitle` marquees).
    const marquee = slot.getByRole('button', { name: `${long}, Name ändern` }).locator('.marquee');
    await expect(marquee).toHaveAttribute('data-running', '');
    // The copy that follows is CSS text: the name is in the DOM once.
    await expect(marquee.locator('.marquee-track')).toHaveAttribute('data-text', long);
    await expect(marquee.locator('.marquee-track')).toHaveText(long);
    const animations = () =>
      marquee.locator('.marquee-track').evaluate((el) => el.getAnimations().map((a) => a.playState));
    // Two rounds, each its own animation after a pause of 1 s.
    expect(await animations()).toEqual(['running', 'running']);

    // The page does not scroll sideways, the buttons stay in the card.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const card = (await slot.locator('section').boundingBox())!;
    const header = [
      slot.getByRole('button', { name: `${long}, Name ändern` }),
      slot.getByRole('link', { name: /, [\d.]+ kcal$/ }),
      slot.getByRole('button', { name: /^Aktionen für / }),
    ];
    for (const control of header) {
      const box = (await control.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(card.x);
      expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
    }

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(marquee).not.toHaveAttribute('data-running', '');
    await expect(marquee.locator('.marquee-track')).not.toHaveAttribute('data-text', long);
    expect(await animations()).toEqual([]);
  });

  test('the night question of a meal fits the screen with both choices and its button', async ({ page }) => {
    await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
    await page.goto('/login');
    await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
    await page.getByLabel('E-Mail').fill(`time-${Date.now()}@example.com`);
    await page.getByLabel('Passwort').fill('e2e-password-123');
    await page.getByRole('button', { name: 'Konto erstellen' }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(async () => {
      await page.goto('/photo?form=1&meal=1');
      await expect(page.getByLabel('Was hast du gegessen?')).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await page.getByLabel('Was hast du gegessen?').fill('Suppe');
    await page.getByLabel('Kalorien').fill('400');
    await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
    await expectQuickEntrySaved(page);
    await expect(page.getByText('Suppe', { exact: true })).toBeVisible();
    await page.goto('/');

    // The time field lies over the time above the card; its blur is the picker closing. Only a time that
    // moves into the night from a day time asks; a meal logged after midnight (the run's clock) already lies
    // in the night range and keeps its side, so the meal first gets a day time.
    const time = page.getByLabel(/^Mittagessen um .*, Uhrzeit ändern$/);
    await time.fill('12:00');
    await time.blur();
    await expect(page.getByLabel('Mittagessen um 12:00, Uhrzeit ändern')).toBeVisible();
    await time.fill('00:30');
    await time.blur();
    const dialog = page.getByRole('dialog', { name: 'Mittagessen um 00:30' });
    await expect(dialog.getByRole('radio', { name: /^Nacht auf / })).toBeVisible();

    const viewport = page.viewportSize()!;
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    for (const control of [
      dialog.getByRole('radio', { name: /^Nacht auf / }),
      dialog.getByRole('radio', { name: /^\D+\., \d/ }),
      dialog.getByRole('button', { name: 'Abbrechen' }),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    // Nothing in the dialog scrolls: everything is on the screen at once.
    expect(
      await dialog
        .locator('[data-slot="dialog-body"]')
        .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
    ).toBe(true);
  });

  test('reports, goals, progress and the diary header fit without cutting numbers', async ({
    page,
  }, info) => {
    await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
    await page.goto('/login');
    await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
    await page.getByLabel('E-Mail').fill(`mini-${Date.now()}@example.com`);
    await page.getByLabel('Passwort').fill('e2e-password-123');
    await page.getByRole('button', { name: 'Konto erstellen' }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
    const fitsScreen = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

    // A day with large macros (long numbers in the report rows) and a weight for the chart. The app may
    // still be settling on the onboarding page and interrupt this navigation.
    await expect(async () => {
      await page.goto('/photo?form=1&meal=0');
      await expect(page.getByLabel('Was hast du gegessen?')).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await page.getByLabel('Was hast du gegessen?').fill('Großes Frühstück');
    await page.getByLabel('Kalorien').fill('1385');
    await page.getByLabel('Protein').fill('104');
    await page.getByLabel('Kohlenh.').fill('138');
    await page.getByLabel('Fett').fill('47');
    await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
    await expectQuickEntrySaved(page);
    await expect(page.getByText('Großes Frühstück', { exact: true })).toBeVisible();

    // A meal: the time stands above the card, header and all its buttons stay inside the card.
    const slot = page.locator('[data-meal]').first();
    const card = (await slot.locator('section').boundingBox())!;
    const time = (await slot.getByText(/^\d\d:\d\d$/).boundingBox())!;
    expect(time.y + time.height).toBeLessThanOrEqual(card.y + 6);
    expect(time.x).toBeGreaterThanOrEqual(card.x);
    for (const control of [
      slot.getByRole('link', { name: /^Frühstück, / }),
      slot.getByRole('button', { name: 'Aktionen für Frühstück' }),
    ]) {
      const b = (await control.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(card.x);
      expect(b.x + b.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
    }
    expect(await fitsScreen()).toBe(true);
    await page.evaluate(async () => {
      const d = new Date();
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const r = await fetch('/api/sync/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          records: [
            {
              table: 'weightEntries',
              data: { id: `w:${date}`, updatedAt: Date.now() - 1_000, deleted: false, date, kg: 82.4 },
            },
          ],
        }),
      });
      if (!r.ok) throw new Error(`push ${r.status}`);
    });

    // Reports: every macro row keeps its numbers inside the card (they may wrap).
    await page.goto('/reports');
    const rows = page.locator('li[data-macro]');
    await expect(rows.first()).toBeVisible();
    const cut = await rows.evaluateAll((lis) =>
      lis.some((li) => {
        const box = li.getBoundingClientRect();
        return [...li.querySelectorAll('span')].some(
          (s) => s.getBoundingClientRect().right > box.right + 0.5,
        );
      }),
    );
    expect(cut).toBe(false);
    expect(await fitsScreen()).toBe(true);
    await page.screenshot({ path: info.outputPath('reports-375.png'), fullPage: true });

    // Goals: the macro fields show their whole number, the unit sits inside them.
    await page.goto('/goals');
    for (const label of ['Protein', 'Kohlenh.', 'Fett']) {
      const field = page.getByLabel(label, { exact: true });
      await field.fill('1500');
      expect(await field.evaluate((i: HTMLInputElement) => i.scrollWidth <= i.clientWidth)).toBe(true);
    }
    expect(await fitsScreen()).toBe(true);
    await page.screenshot({ path: info.outputPath('goals-375.png'), fullPage: true });

    // Progress: the chart's table for screen readers does not widen the page.
    await page.goto('/progress');
    await expect(page.getByRole('img', { name: /^Gewicht/ })).toBeVisible();
    expect(await fitsScreen()).toBe(true);
    await page.getByRole('button', { name: 'Prognose', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Prognose', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(await fitsScreen()).toBe(true);

    // Diary: without day arrows the long date fits; it is never cut off.
    await page.goto('/?date=2026-09-30');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Mittwoch, 30. September');
    const date = page.getByRole('heading', { level: 1 }).locator('label > span').first();
    expect(await date.evaluate((s) => s.scrollWidth <= s.clientWidth)).toBe(true);
  });
});

test('date and time fields keep their box', async ({ page }) => {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(`ios-fields-${Date.now()}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  // The app may still be settling on the onboarding page and interrupt this navigation.
  await expect(async () => {
    await page.goto('/design');
    await expect(page.getByRole('heading', { name: 'Designsystem' })).toBeVisible({ timeout: 2_000 });
  }).toPass();

  // iOS gives date and time inputs their own width, height and a centred value: both are reset to a
  // plain box (index.css); WebKit on Linux lacks the intrinsic width, so the computed style is the proof.
  const boxes = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLInputElement>('main input[type=date], main input[type=time]')].map(
      (el) => {
        const r = el.getBoundingClientRect();
        const p = el.parentElement!.getBoundingClientRect();
        return {
          label: el.labels?.[0]?.textContent ?? el.type,
          appearance: getComputedStyle(el).webkitAppearance,
          height: r.height,
          inside: r.left >= p.left - 0.5 && r.right <= p.right + 0.5,
        };
      },
    ),
  );
  expect(boxes.length).toBeGreaterThanOrEqual(5);
  for (const b of boxes) {
    expect(b.appearance, b.label).toBe('none');
    expect(b.inside, b.label).toBe(true);
    expect(Math.abs(b.height - (b.label === 'Uhrzeit der Mahlzeit' ? 48 : 44)), b.label).toBeLessThanOrEqual(
      1,
    );
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // The photo time dialog: date and time side by side, the time stays inside its column.
  const pair = page.getByTestId('date-time-pair');
  const column = await pair.evaluate((el) => {
    const time = el.querySelector('input[type=time]')!;
    const cell = time.closest('.grid')!.getBoundingClientRect();
    const r = time.getBoundingClientRect();
    return { right: r.right, cell: cell.right, pair: el.getBoundingClientRect().right };
  });
  expect(column.right).toBeLessThanOrEqual(column.cell + 0.5);
  expect(column.right).toBeLessThanOrEqual(column.pair + 0.5);
});

/**
 * The card heads of the diary at 390 px (plan 2026-12-tagebuch-koepfe, point 1; 2026-12-koepfe-ein-menue,
 * H1): the training card with every control (footprints of an iPhone with the steps access, the one ⋯) and
 * the day's kcal, and a meal card with a long name, the kcal link, syringe and ⋯. Title, meta and icons
 * never lie on each other and stay in the card (`headOverlapViolations`); each ⋯ opens by touch with its
 * add item first and its paste item while something fits, inside the screen. The steps access and the bolus account are
 * answered by the test (the layout is the point, not the server's settings).
 */
test.describe('390 px (iPhone 12 to 16)', () => {
  // The answers of the test reach the page only without the service worker in between (WebKit).
  test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

  /** A menu stays inside the 390 px screen. */
  async function expectInScreen(page: Page, menu: Locator) {
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }

  async function everyHeadIcon(page: Page) {
    await page.route('**/api/auth/me', async (route) => {
      const res = await route.fetch();
      const body = (await res.json()) as { features?: object };
      await route.fulfill({ response: res, json: { ...body, features: { ...body.features, bolus: true } } });
    });
    await page.route('**/api/steps/status', (route) =>
      route.fulfill({ json: { configured: true, createdAt: 1, lastUsedAt: 1, log: [] } }),
    );
  }

  test('the training and the meal card head: nothing overlaps with every icon shown', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await everyHeadIcon(page);
    await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
    await page.goto('/login');
    await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
    await page
      .getByLabel('E-Mail')
      .fill(`heads-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
    await page.getByLabel('Passwort').fill('e2e-password-123');
    await page.getByRole('button', { name: 'Konto erstellen' }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await seedRoutes(page);
    await expect(async () => {
      await page.goto('/');
      await expect(page.getByText('Quark-Bowl').first()).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 30_000 });

    const long = 'Kuchen bei Oma nach dem langen Spazierga'; // 40 characters
    await openMealNameMenu(page, 'Frühstück');
    await page.getByRole('menuitem', { name: 'Eigener Name' }).click();
    await page.getByLabel('Name', { exact: true }).fill(long);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(mealHeadLink(page, long)).toBeVisible();

    // The training card with its clipboard: footprints and the one ⋯, its paste item after add.
    await page.getByRole('button', { name: 'Aktionen für Training' }).tap();
    await page.getByRole('menuitem', { name: 'Kopieren' }).tap();
    const training = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { level: 2, name: 'Training' }) });
    await expect(training.getByRole('button', { name: 'Schritte abrufen' })).toBeVisible();
    await expect(training.locator('[data-section-action] > *')).toHaveCount(2);
    await training.getByRole('button', { name: 'Aktionen für Training' }).tap();
    const items = page.getByRole('menu').getByRole('menuitem');
    await expect(items.first()).toHaveText('Training eintragen');
    // Paste right after add (no trainings yesterday, so no "Wie gestern eintragen" between them).
    await expect(items.nth(1)).toHaveText(/^\s*„.*“ einfügen$/);
    await expectInScreen(page, page.getByRole('menu'));
    await page.keyboard.press('Escape');
    await training.scrollIntoViewIfNeeded();
    expect(await headOverlapViolations(page)).toEqual([]);
    await training.screenshot({ path: info.outputPath('training-head-390.png') });

    // The meal with the long name and food in the clipboard: syringe and the one ⋯ with the paste item.
    await page.getByRole('button', { name: `Aktionen für ${long}` }).tap();
    await page.getByRole('menuitem', { name: 'Kopieren' }).tap();
    const meal = page.locator('[data-meal]').filter({ has: mealHeadLink(page, long) });
    await expect(meal.getByRole('button', { name: `Bolus-Empfehlung für ${long}` })).toBeVisible();
    await expect(meal.locator('[data-section-action] > *')).toHaveCount(2);
    await meal.getByRole('button', { name: `Aktionen für ${long}` }).tap();
    await expect(items.first()).toHaveText('Essen eintragen');
    await expect(page.getByRole('menuitem', { name: `„${long}“ einfügen` })).toBeVisible();
    await expectInScreen(page, page.getByRole('menu'));
    await page.keyboard.press('Escape');
    await meal.scrollIntoViewIfNeeded();
    expect(await headOverlapViolations(page)).toEqual([]);
    await meal
      .locator('section')
      .first()
      .screenshot({ path: info.outputPath('meal-head-390.png') });
  });
});
