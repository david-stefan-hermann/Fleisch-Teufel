import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { pageMenuItems } from './headMenu';
import { pageTitle, rename } from './rename';
import { swipe, toastsSoFar, type PathStep } from './swipe';

/**
 * Every list of the plan's table "Every list of the app" (`docs/plans/2026-12-anpinnen-wischen-suche.md`)
 * copies with a short swipe and pins with a rest and a pull, with real touch (CDP, `e2e/swipe.ts`): a list
 * that lost the gesture fails here. This file holds the food lists (block 3) and the training lists
 * (block 4); the diary (block 2) is in `diary-swipe.spec.ts`.
 */

const COPY: PathStep[] = [{ dx: 70, speed: 600 }];
const PIN: PathStep[] = [{ dx: 60 }, { rest: 260 }, { dx: 80 }];

async function register(page: Page) {
  await page.context().addInitScript(() => {
    localStorage.setItem('ft.installHintDismissed', '1');
    // Every toast as it appears (as `openSwipeGallery` does), so an outcome is counted without timing.
    const seen: string[] = [];
    (window as unknown as { __toasts: string[] }).__toasts = seen;
    new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes)
          if (n instanceof HTMLElement) {
            const toasts = n.matches('[data-sonner-toast]')
              ? [n]
              : [...n.querySelectorAll('[data-sonner-toast]')];
            for (const t of toasts)
              seen.push(t.querySelector('[data-title]')?.textContent ?? t.textContent ?? '');
          }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`lists-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

/** The toasts one swipe added. */
async function outcome(page: Page, cdp: CDPSession, row: Locator, path: PathStep[]) {
  const before = (await toastsSoFar(page)).length;
  await swipe(page, cdp, row, path);
  await page.waitForTimeout(150);
  return (await toastsSoFar(page)).slice(before);
}

/** The swiping part of a list row (or of an ingredient card's head) that shows `text`. */
const rowOf = (scope: Locator, text: string) =>
  scope.locator('[data-slot=swipe-row]').filter({ hasText: text }).first();

test.describe('food lists copy and pin by swiping', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Playwright sends touch moves to Chromium only');

  test('search, /custom-foods, /meals, the meal editor and "Meal eintragen"', async ({ page }) => {
    await register(page);
    const cdp = await page.context().newCDPSession(page);
    const main = page.locator('main');

    // Food search, typed result (a BLS food).
    await page.goto('/add?meal=0');
    await page.getByLabel('Lebensmittel suchen').fill('haferflocken');
    const hit = main.locator('li a [data-row-title] .marquee-track > span').first();
    await expect(hit).toBeVisible();
    const name = (await hit.textContent())!;
    expect(await outcome(page, cdp, rowOf(main, name), COPY)).toEqual([`„${name}“ kopiert`]);
    expect(await outcome(page, cdp, rowOf(main, name), PIN)).toEqual([`„${name}“ angepinnt`]);
    await expect(rowOf(main, name).locator('[data-pin-mark]')).toBeVisible();

    // "Häufig" shows the pinned food first, though it was never logged; it copies and unpins there too.
    await page.goto('/add?meal=0');
    await expect(main.locator('[data-slot=swipe-row]').first()).toContainText(name);
    expect(await outcome(page, cdp, rowOf(main, name), COPY)).toEqual([`„${name}“ kopiert`]);
    expect(await outcome(page, cdp, rowOf(main, name), PIN)).toEqual([`„${name}“ nicht mehr angepinnt`]);
    // The row stays while the list shows (D5); it is gone the next time.
    await expect(rowOf(main, name)).toBeVisible();
    await page.reload();
    await expect(page.getByText('Noch nichts mehrfach eingetragen')).toBeVisible();

    // An own food: /custom-foods.
    await page.goto('/custom-foods');
    await page.getByRole('link', { name: 'Neues Lebensmittel' }).click();
    await rename(page, 'Omas Apfelkuchen');
    await page.getByLabel('Kalorien', { exact: true }).fill('285');
    await page.getByRole('button', { name: /^Speichern/ }).click();
    await expect(page).not.toHaveURL(/\/custom-food\/new/);
    await page.goto('/custom-foods');
    const cake = rowOf(main, 'Omas Apfelkuchen');
    expect(await outcome(page, cdp, cake, COPY)).toEqual(['„Omas Apfelkuchen“ kopiert']);
    expect(await outcome(page, cdp, cake, PIN)).toEqual(['„Omas Apfelkuchen“ angepinnt']);
    await expect(cake.locator('[data-pin-mark]')).toBeVisible();

    // A saved meal with one ingredient: /meals, the editor's ingredient card, "Meal eintragen".
    await page.goto('/meals');
    await page.getByRole('button', { name: 'Neues Meal', exact: true }).click();
    await rename(page, 'Kuchenteller');
    await page.getByRole('button', { name: 'Zutat hinzufügen' }).click();
    await page.getByRole('tab', { name: 'Eigene' }).click();
    await page.getByRole('link', { name: /Omas Apfelkuchen/ }).click();
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(pageTitle(page, 'Kuchenteller')).toBeVisible();
    const card = rowOf(main, 'Omas Apfelkuchen');
    expect(await outcome(page, cdp, card, COPY)).toEqual(['„Omas Apfelkuchen“ kopiert']);
    expect(await outcome(page, cdp, card, PIN)).toEqual(['„Omas Apfelkuchen“ nicht mehr angepinnt']);
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page).toHaveURL(/\/meals$/);

    const plate = rowOf(main, 'Kuchenteller');
    expect(await outcome(page, cdp, plate, COPY)).toEqual(['„Kuchenteller“ kopiert']);
    expect(await outcome(page, cdp, plate, PIN)).toEqual(['„Kuchenteller“ angepinnt']);
    await expect(plate.locator('[data-pin-mark]')).toBeVisible();

    // "Meal eintragen": the head's ⋯ shows the meal pinned; an ingredient row copies and pins.
    await page.goto('/add?meal=0&tab=mine');
    await page.getByRole('link', { name: /Kuchenteller/ }).click();
    await expect.poll(() => pageMenuItems(page)).toEqual(['Bearbeiten', 'Lösen']);
    const ingredient = rowOf(page.locator('section').filter({ hasText: 'Zutaten' }), 'Omas Apfelkuchen');
    expect(await outcome(page, cdp, ingredient, COPY)).toEqual(['„Omas Apfelkuchen“ kopiert']);
    expect(await outcome(page, cdp, ingredient, PIN)).toEqual(['„Omas Apfelkuchen“ angepinnt']);
  });
});

test.describe('training lists copy and pin by swiping', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Playwright sends touch moves to Chromium only');

  test('search, /trainings, the training editor and "Training eintragen"', async ({ page }) => {
    await register(page);
    const cdp = await page.context().newCDPSession(page);
    const main = page.locator('main');

    // Training search, typed result (a sport).
    await page.goto('/exercise');
    await page.getByLabel('Sportart oder Training suchen').fill('yoga');
    await expect(rowOf(main, 'Yoga')).toBeVisible();
    expect(await outcome(page, cdp, rowOf(main, 'Yoga'), COPY)).toEqual(['„Yoga“ kopiert']);
    expect(await outcome(page, cdp, rowOf(main, 'Yoga'), PIN)).toEqual(['„Yoga“ angepinnt']);
    await expect(rowOf(main, 'Yoga').locator('[data-pin-mark]')).toBeVisible();

    // "Häufig" shows the pinned sport first, though it was never logged; it unpins there too.
    await page.goto('/exercise');
    await expect(main.locator('[data-slot=swipe-row]').first()).toContainText('Yoga');
    expect(await outcome(page, cdp, rowOf(main, 'Yoga'), PIN)).toEqual(['„Yoga“ nicht mehr angepinnt']);
    // The row stays while the list shows (D5).
    await expect(main.locator('[data-slot=swipe-row]').first()).toContainText('Yoga');

    // A saved training with one activity: the editor's activity row, /trainings, "Training eintragen".
    await page.goto('/trainings');
    await page.getByRole('button', { name: 'Neues Training', exact: true }).click();
    await rename(page, 'Abendruhe');
    await page.getByRole('button', { name: 'Aktivität hinzufügen' }).click();
    await page.getByLabel('Sportart suchen').fill('yoga');
    // The results first: a click on the "Yoga" row of the list before the query replaced it hit nothing.
    await expect(page.getByRole('button', { name: 'Eigene Sportart „yoga“ anlegen' })).toBeVisible();
    await page.getByRole('link', { name: /^Yoga/ }).click();
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(pageTitle(page, 'Abendruhe')).toBeVisible();
    const activity = rowOf(main, 'Yoga');
    expect(await outcome(page, cdp, activity, COPY)).toEqual(['„Yoga“ kopiert']);
    expect(await outcome(page, cdp, activity, PIN)).toEqual(['„Yoga“ angepinnt']);
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page).toHaveURL(/\/trainings$/);

    const saved = rowOf(main, 'Abendruhe');
    expect(await outcome(page, cdp, saved, COPY)).toEqual(['„Abendruhe“ kopiert']);
    expect(await outcome(page, cdp, saved, PIN)).toEqual(['„Abendruhe“ angepinnt']);
    await expect(saved.locator('[data-pin-mark]')).toBeVisible();

    // "Training eintragen": the head's ⋯ shows the training pinned; an activity row copies and unpins.
    await page.goto('/exercise?tab=mine');
    await page.getByRole('link', { name: /Abendruhe/ }).click();
    await expect.poll(() => pageMenuItems(page)).toEqual(['Bearbeiten', 'Lösen']);
    const part = rowOf(page.locator('section').filter({ hasText: 'Aktivitäten' }), 'Yoga');
    expect(await outcome(page, cdp, part, COPY)).toEqual(['„Yoga“ kopiert']);
    expect(await outcome(page, cdp, part, PIN)).toEqual(['„Yoga“ nicht mehr angepinnt']);
  });
});

test.describe('the left screen edge belongs to the system', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Playwright sends touch moves to Chromium only');

  test('a swipe from x = 10 copies nothing, from x = 40 it copies; tap and scroll stay', async ({ page }) => {
    await register(page);
    const cdp = await page.context().newCDPSession(page);
    await page.goto('/add?meal=0');
    await page.getByLabel('Lebensmittel suchen').fill('hafer');
    const main = page.locator('main');
    const hit = main.locator('li a [data-row-title] .marquee-track > span').first();
    await expect(hit).toBeVisible();
    const name = (await hit.textContent())!;
    const row = rowOf(main, name);
    await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await row.boundingBox())!;
    expect(box.x).toBeLessThanOrEqual(10);
    /** One swipe of 120 px from the screen position `x`. */
    const from = async (x: number) => {
      const before = (await toastsSoFar(page)).length;
      const { offset } = await swipe(page, cdp, row, [{ dx: 120 }], { startX: x - box.x });
      await page.waitForTimeout(150);
      return { offset, toasts: (await toastsSoFar(page)).slice(before) };
    };
    expect(await from(10)).toEqual({ offset: 0, toasts: [] });
    expect((await from(40)).toasts).toEqual([`„${name}“ kopiert`]);

    // Up and down from the edge the list scrolls.
    await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const { scrolled } = await swipe(page, cdp, row, [{ dx: 0, dy: -150 }], { startX: 10 - box.x });
    expect(scrolled).toBeGreaterThan(80);

    // A tap in the zone opens the row's page.
    await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const at = (await row.boundingBox())!;
    const url = page.url();
    await page.touchscreen.tap(10, at.y + at.height / 2);
    await expect(page).not.toHaveURL(url);
  });
});
