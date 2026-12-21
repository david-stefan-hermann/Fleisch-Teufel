import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './routeRun';
import { smallTargets } from './tapTargets';

/**
 * Rows that mean the same are the same box (bugs of 2026-12-20), with the seeded account in both engines:
 *
 * - The lists of own things under "Mehr": a row of `/meals` and `/trainings` (a 48 px `SavedPicture` in
 *   front) is as high as a row of `/custom-foods` (text only), and its text sits at the same place.
 * - The parts toggle of a diary group row ("N Zutaten ⌄" of a meal group, "N Aktivitäten ⌄" of a
 *   package): 21 px around the middle of its words hit it, closed and open, and a tap there opens and
 *   closes it; the tap target check runs in the open state too.
 */

/** Height of the first row of a list page and where its text block sits in it. */
async function firstRow(page: Page, url: string) {
  await page.goto(url);
  const row = page.locator('main ul[role=list] > li').first();
  await expect(row).toBeVisible();
  return row.evaluate((li) => {
    const r = li.getBoundingClientRect();
    const title = li.querySelector('[data-row-title]')!.getBoundingClientRect();
    return { height: Math.round(r.height), titleTop: Math.round(title.top - r.top) };
  });
}

test('rows of own foods, meals and trainings are one box', async ({ account }) => {
  const { page } = account;
  const foods = await firstRow(page, '/custom-foods');
  const meals = await firstRow(page, '/meals');
  const trainings = await firstRow(page, '/trainings');
  expect(foods.height).toBe(56);
  expect(meals).toEqual(foods);
  expect(trainings).toEqual(foods);
});

/** Whether the toggle takes a finger at its words' middle and 21 px above, below, left and right of it. */
async function takesAround(toggle: Locator) {
  return toggle.evaluate((el) => {
    // In the middle of the screen, away from the sticky header with the week strip.
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const [cx, cy] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    const points: [number, number][] = [
      [cx, cy],
      [cx, cy - 21],
      [cx, cy + 21],
      [Math.max(r.left + 1, cx - 21), cy],
      [cx + 21, cy],
    ];
    return points
      .filter(([x, y]) => !el.contains(document.elementFromPoint(x, y)))
      .map(([x, y]) => `${x},${y}`);
  });
}

for (const [what, name] of [
  ['meal group', /^\d+ Zutaten von Quark-Bowl/],
  ['training package', /^\d+ Aktivitäten .* von Oberkörper/],
] as const) {
  test(`the parts toggle of a ${what}: 21 px around its words, open and closed, by touch`, async ({
    account,
  }) => {
    const { page } = account;
    await page.goto('/');
    const toggle = page.getByRole('button', { name });
    await toggle.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    for (const expanded of ['true', 'false']) {
      expect(await takesAround(toggle)).toEqual([]);
      // A finger a little above the words (where a fingertip on the iPhone lands) toggles it.
      await toggle.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const box = (await toggle.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 - 12);
      await expect(toggle).toHaveAttribute('aria-expanded', expanded);
      await expect(page).toHaveURL(/\/(\?.*)?$/);
      if (expanded === 'true') {
        expect(await takesAround(toggle)).toEqual([]);
        expect(await smallTargets(page, 'main')).toEqual([]);
      }
    }
  });
}
