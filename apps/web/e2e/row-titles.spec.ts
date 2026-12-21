import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './routeRun';
import { rowOffset, swipe, type PathStep } from './swipe';

/**
 * Running names in rows (`RowTitle`, plan `2026-12-zwischenablage-pins-zielmahlzeit.md`, C) with real
 * touch (CDP, `e2e/swipe.ts`) on the seeded account, whose saved meal, training and own food have names
 * too long for a phone row: the name runs without moving the row, the swipe (copy, pin) and the tap work
 * on a running row, text and role lookups find the name once, the pin mark stands before the name, and
 * reduced motion keeps every name still. Chromium only (Playwright sends no touch moves to WebKit).
 */

const MEAL = 'Quark-Bowl mit Beeren, Honig und gerösteten Mandeln';
const TRAINING = 'Oberkörper und Lauf im Park mit Intervallen';
const FOOD = 'Magerquark Hausmarke cremig gerührt mit Vanille';
const COPY: PathStep[] = [{ dx: 70, speed: 600 }];
const PIN: PathStep[] = [{ dx: 60 }, { rest: 260 }, { dx: 80 }];

test.skip(({ browserName }) => browserName !== 'chromium', 'touch moves need CDP');

const rowOf = (page: Page, name: string) =>
  page.locator('main li').filter({ has: page.getByText(name, { exact: true }) });

/** The row's height, the name box and the track's moved distance now. */
const geometry = (row: Locator) =>
  row.evaluate((li) => {
    const box = li.querySelector('.marquee')!.getBoundingClientRect();
    const track = li.querySelector('.marquee-track')!;
    return {
      height: li.getBoundingClientRect().height,
      box: [box.x, box.y, box.width, box.height].map(Math.round),
      moved: new DOMMatrixReadOnly(getComputedStyle(track).transform).m41,
      running: li.querySelector('.marquee')!.hasAttribute('data-running'),
    };
  });

for (const [path, name] of [
  ['/meals', MEAL],
  ['/trainings', TRAINING],
  ['/custom-foods', FOOD],
] as const) {
  test(`${path}: the long name runs, the row keeps its place, the name is found once`, async ({
    account,
  }) => {
    const { page } = account;
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(path);
    const row = rowOf(page, name);
    await expect(row).toHaveCount(1);
    await expect.poll(async () => (await geometry(row)).running).toBe(true);
    // Text and role lookups while it runs: the copy is CSS text, the link holds the name once.
    await expect(page.getByText(name, { exact: true })).toHaveCount(1);
    const link = row.getByRole('link').first();
    const label = (await link.evaluate((a) => a.textContent ?? '')).trim();
    expect(label.startsWith(name)).toBe(true);
    expect(label.split(name)).toHaveLength(2);
    // The accessible name (picture's name first where there is one) holds the name once, though it runs.
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await expect(link).toHaveAccessibleName(new RegExp(`^(Meal |Training )?${esc}(?!.*${esc})`));

    // It waits about a second on the screen, then moves; the row and the name box stay where they are.
    const start = await geometry(row);
    await expect.poll(async () => (await geometry(row)).moved, { timeout: 4_000 }).toBeLessThan(-5);
    const moving = await geometry(row);
    expect(moving.height).toBe(start.height);
    expect(moving.box).toEqual(start.box);

    // Reduced motion stops it at once: cut off, the same height and box.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(async () => (await geometry(row)).running).toBe(false);
    const still = await geometry(row);
    expect(still.moved).toBe(0);
    expect(still.height).toBe(start.height);
    expect(still.box).toEqual(start.box);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });
}

test('a running row copies and pins by the swipe, the pin mark stands before the name, a tap opens it', async ({
  account,
}) => {
  const { page } = account;
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/meals');
  const row = rowOf(page, MEAL);
  await expect.poll(async () => (await geometry(row)).moved, { timeout: 4_000 }).toBeLessThan(-5);
  const cdp = await page.context().newCDPSession(page);

  // Copy while the name runs: the toast, the row springs back.
  await swipe(page, cdp, row, COPY);
  await expect(page.getByText(`„${MEAL}“ kopiert`)).toBeVisible();
  await expect.poll(() => rowOffset(row)).toBe(0);

  // Pin (or unpin) through the pin stage while it runs; the mark follows, before the name.
  const wasPinned = (await row.locator('[data-pin-mark]').count()) > 0;
  await swipe(page, cdp, row, PIN);
  await expect(page.getByText(`„${MEAL}“ ${wasPinned ? 'nicht mehr angepinnt' : 'angepinnt'}`)).toBeVisible();
  await expect(row.locator('[data-pin-mark]')).toHaveCount(wasPinned ? 0 : 1);
  if (!wasPinned)
    expect(
      await row.evaluate((li) => {
        const mark = li.querySelector('[data-pin-mark]')!;
        const name = li.querySelector('.marquee')!;
        return !!(mark.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING);
      }),
    ).toBe(true);
  await expect.poll(() => rowOffset(row)).toBe(0);

  // A tap on the running name opens the row.
  await page.getByText(MEAL, { exact: true }).tap();
  await expect(page).toHaveURL(/\/meals\/[^/?]+$/);
  await cdp.detach();
});

test('with reduced motion no name runs anywhere', async ({ account }) => {
  const { page } = account;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of ['/meals', '/trainings', '/custom-foods', '/']) {
    await page.goto(path);
    await page.waitForTimeout(1_500);
    expect(await page.locator('.marquee[data-running]').count(), path).toBe(0);
    expect(
      await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest?.('.marquee')).length,
      ),
      path,
    ).toBe(0);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});
