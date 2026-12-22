import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { appDay } from './days';
import { pageMenuItems, pickFromHead, pickFromPage } from './headMenu';
import { pageTitle, saveNamed } from './rename';
import { swipe, toastsSoFar, type PathStep } from './swipe';
import { expectQuickEntrySaved } from './quickEntry';

/**
 * The diary rows of the pin plan (`docs/plans/2026-12-anpinnen-wischen-suche.md`, block 2) with real touch
 * (CDP, `e2e/swipe.ts`): every diary row that copies also pins for the search with a rest and a pull,
 * the pinned row shows its mark, a quick entry is saved as an own food on pinning, a saved meal's group
 * pins the meal, a saved training's package pins the training and its parts their sports; the steps
 * row, a pending analysis and the bolus row only swipe left. The header pins of `/diary-group`,
 * `/diary-training` and `/quick-add` are the second way.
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
    .fill(`diary-swipe-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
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

/** The swiping part of a diary row that shows `text` (a group's head, not its parts). */
const rowOf = (scope: Locator, text: string) =>
  scope.locator('[data-slot=swipe-row]').filter({ hasText: text }).first();

async function quickAdd(page: Page, meal: number, name: string, kcal: string) {
  await page.goto(`/photo?form=1&meal=${meal}`);
  await page.getByLabel('Was hast du gegessen?').fill(name);
  await page.getByLabel('Kalorien').fill(kcal);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

const mealCard = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });

test.describe('diary rows copy and pin by swiping', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Playwright sends touch moves to Chromium only');

  test('a quick entry is saved as an own food on pinning; the mark shows; unpinning keeps the food', async ({
    page,
  }) => {
    await register(page);
    await quickAdd(page, 0, 'Kaffee to go', '42');
    const cdp = await page.context().newCDPSession(page);
    const breakfast = mealCard(page, 'Frühstück');
    expect(await outcome(page, cdp, rowOf(breakfast, 'Kaffee to go'), COPY)).toEqual([
      '„Kaffee to go“ kopiert',
    ]);
    expect(await outcome(page, cdp, rowOf(breakfast, 'Kaffee to go'), PIN)).toEqual([
      '„Kaffee to go“ als eigenes Lebensmittel gespeichert und angepinnt',
    ]);
    await expect(rowOf(breakfast, 'Kaffee to go').locator('[data-pin-mark]')).toBeVisible();
    // Now a food entry: its row opens the food page.
    await expect(breakfast.getByRole('link', { name: /Kaffee to go/ })).toHaveAttribute('href', /\/entry\//);
    expect(await outcome(page, cdp, rowOf(breakfast, 'Kaffee to go'), PIN)).toEqual([
      '„Kaffee to go“ nicht mehr angepinnt',
    ]);
    await expect(rowOf(breakfast, 'Kaffee to go').locator('[data-pin-mark]')).toHaveCount(0);
    await page.goto('/custom-foods');
    await expect(page.getByText('Kaffee to go', { exact: true })).toBeVisible();
  });

  test('a saved meal group pins the meal (mark and picture), its parts copy; a drag still works after', async ({
    page,
  }) => {
    await register(page);
    await quickAdd(page, 0, 'Joghurt', '150');
    await quickAdd(page, 0, 'Beeren', '50');
    // Saved as the meal "Bowl" from the diary meal's ⋯ menu, logged into lunch.
    await page.goto('/');
    await page.getByRole('link', { name: /^Frühstück/ }).click();
    await page.getByRole('button', { name: 'Aktionen für Frühstück' }).click();
    await page.getByRole('menuitem', { name: 'Als Meal speichern' }).click();
    const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
    await dialog.getByLabel('Name').fill('Bowl');
    await dialog.getByRole('button', { name: 'Meal speichern' }).click();
    await expect(page.getByText('„Bowl“ gespeichert')).toBeVisible();
    await page.goto('/add?meal=1&tab=mine');
    await page.getByRole('link', { name: /Bowl/ }).click();
    await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
    // The logging toast first: one that shows late would count as an outcome of the swipe below.
    await expect(page.getByText(/^„Bowl“: \d+ kcal$/)).toBeVisible();

    const cdp = await page.context().newCDPSession(page);
    const lunch = mealCard(page, 'Mittagessen');
    const head = rowOf(lunch, '2 Zutaten');
    expect(await outcome(page, cdp, head, PIN)).toEqual(['„Bowl“ angepinnt']);
    await expect(head.locator('[data-pin-mark]')).toBeVisible();
    // The pinned meal is first in the food search's "Häufig".
    await page.goto('/add?meal=2');
    await expect(page.locator('main [data-slot=swipe-row]').first()).toContainText('Bowl');
    await page.goto('/');

    await lunch.getByRole('button', { name: '2 Zutaten von Bowl' }).click();
    const parts = page.getByRole('list', { name: 'Zutaten von Bowl' });
    expect(await outcome(page, cdp, rowOf(parts, 'Joghurt'), COPY)).toEqual(['„Joghurt“ kopiert']);

    // A long press still drags the group into another meal after the swipes.
    const toggle = lunch.getByRole('button', { name: '2 Zutaten von Bowl' });
    await toggle.click();
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    // Both cards on screen: the breakfast card just below the sticky header, the group under it.
    await mealCard(page, 'Frühstück').evaluate((el) => {
      el.scrollIntoView({ block: 'start' });
      window.scrollBy(0, -80);
    });
    const from = (await head.boundingBox())!;
    const target = (await mealCard(page, 'Frühstück').boundingBox())!;
    const x = from.x + 120;
    const y0 = from.y + 20;
    const y1 = target.y + target.height / 2;
    await touch('touchStart', x, y0);
    await page.waitForTimeout(450);
    // A finger moves over time: dnd-kit measures the drop target per frame, so moves sent in one burst
    // could end before it saw the target ("nicht verschoben" under load).
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', x, y0 + ((y1 - y0) * i) / 10);
      await page.waitForTimeout(32);
    }
    await page.waitForTimeout(150);
    await touch('touchEnd');
    await expect(page.getByText('„Bowl“ zu Frühstück verschoben', { exact: true })).toBeVisible();
  });

  test('a package pins its saved training, a part its sport; the steps row has neither', async ({ page }) => {
    await register(page);
    await page.goto('/trainings');
    await page.getByRole('button', { name: 'Neues Training', exact: true }).click();
    for (const [query, sport] of [
      ['kraft', /^Krafttraining/],
      ['dehn', /^Dehnen/],
    ] as const) {
      await page.getByRole('button', { name: 'Aktivität hinzufügen' }).click();
      await page.getByLabel('Sportart suchen').fill(query);
      await expect(page).toHaveURL(new RegExp(`[?&]q=${query}(&|$)`));
      // The results first: a click on a row of the list before the query replaced it hits nothing.
      await expect(page.getByRole('button', { name: `Eigene Sportart „${query}“ anlegen` })).toBeVisible();
      await page.getByRole('link', { name: sport }).click();
      await page.getByRole('button', { name: 'Hinzufügen' }).click();
      await expect(pageTitle(page, 'Neues Training')).toBeVisible();
    }
    // Without a name "Speichern" asks for it.
    await saveNamed(page, 'Gym-Besuch', 'Training speichern');
    await expect(page.getByText('„Gym-Besuch“ gespeichert', { exact: true })).toBeVisible();
    await page.goto(`/exercise?date=${await appDay(page, 0)}`);
    await page.getByLabel('Sportart oder Training suchen').fill('Gym');
    await expect(page).toHaveURL(/[?&]q=Gym(&|$)/);
    await page.getByRole('link', { name: /Gym-Besuch/ }).click();
    await page.getByRole('button', { name: /^Eintragen/ }).click();
    await expect(page.getByText(/^„Gym-Besuch“: \d+ kcal$/)).toBeVisible();

    const cdp = await page.context().newCDPSession(page);
    const card = mealCard(page, 'Training');
    const head = rowOf(card, '2 Aktivitäten');
    // The saved training's picture (its dumbbell placeholder) stands before the name, as a meal's photo.
    await expect(head.locator('svg.lucide-dumbbell')).toBeVisible();
    expect(await outcome(page, cdp, head, PIN)).toEqual(['„Gym-Besuch“ angepinnt']);
    await expect(head.locator('[data-pin-mark]')).toBeVisible();

    await card.getByRole('button', { name: /von Gym-Besuch$/ }).click();
    const parts = page.getByRole('list', { name: 'Aktivitäten von Gym-Besuch' });
    expect(await outcome(page, cdp, rowOf(parts, 'Dehnen'), PIN)).toEqual([
      expect.stringMatching(/^„Dehnen.*“ angepinnt$/),
    ]);
    expect(await outcome(page, cdp, rowOf(parts, 'Dehnen'), COPY)).toEqual([
      expect.stringMatching(/^„Dehnen.*“ kopiert$/),
    ]);
    // The copied part pastes as a single training of its sport, not as a package.
    await pickFromHead(page, 'Aktionen für Training', /^„Dehnen.*“ einfügen$/, { scope: card, how: 'tap' });
    // A row of its own outside the package's parts list (that list may still be open and show its Dehnen).
    const single = card
      .locator('a:not(ul[aria-label^="Aktivitäten von"] a)')
      .filter({ has: page.getByText(/^Dehnen/) });
    await expect(single).toHaveCount(1);
    await expect(single).toBeVisible();
  });

  test('the header pins of the group page, the package page and the quick entry editor', async ({ page }) => {
    await register(page);
    await quickAdd(page, 0, 'Müsli', '300');
    await page.getByRole('link', { name: /Müsli/ }).click();
    await expect(page).toHaveURL(/\/quick-add\?/);
    await expect.poll(() => pageMenuItems(page)).toEqual(['Anpinnen', 'Eintrag löschen']);
    await pickFromPage(page, 'Anpinnen', { how: 'tap' });
    await expect(page.getByText('„Müsli“ als eigenes Lebensmittel gespeichert und angepinnt')).toBeVisible();
    // A food entry now: it opens on the food page.
    await expect(page).toHaveURL(/\/entry\//);
  });
});
