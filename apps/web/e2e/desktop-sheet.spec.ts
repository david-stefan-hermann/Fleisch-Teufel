import { expect, test, type Locator, type Page } from '@playwright/test';
import { deskAccount } from './deskAccount';

/** The building blocks of the training plan in the gallery: frame, widths, spaces, dates and the centred window. */

const sheet = (page: Page) => page.locator('[data-sheet]');
const box = async (l: Locator) => (await l.boundingBox())!;

async function open(page: Page) {
  await deskAccount(page, null);
  await page.goto('/design');
  await sheet(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.evaluate(() => document.fonts.ready);
}

test('today and its red frame stay while the earlier days roll', async ({ page }) => {
  await open(page);
  const frame = page.locator('[data-today-frame]');
  const head = sheet(page).locator('th[data-today-head]');
  const day = sheet(page).locator('th[data-day]').first();
  const before = [await box(frame), await box(head), await box(day)];
  expect(before[0]!.x).toBeCloseTo(before[1]!.x, 0);
  expect(before[0]!.width).toBeCloseTo(before[1]!.width, 0);
  await sheet(page).evaluate((el) => (el.scrollLeft = 300));
  expect((await box(frame)).x).toBe(before[0]!.x);
  expect((await box(head)).x).toBe(before[1]!.x);
  expect((await box(day)).x).toBe(before[2]!.x - 300);
});

test('a column is as wide as its longest content, also while typing, and back', async ({ page }) => {
  await open(page);
  const field = page.getByLabel('Kniebeugen, Satz 1, Last', { exact: true });
  const cell = sheet(page).locator('td[data-today]').first();
  const fits = () =>
    sheet(page)
      .locator('input[data-w]')
      .evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth).length);
  expect(await fits()).toBe(0);
  const narrow = (await box(cell)).width;
  expect(narrow).toBeGreaterThanOrEqual(112);
  await field.click();
  await field.pressSequentially('102,5+Curlstange und Band');
  await expect.poll(async () => (await box(cell)).width).toBeGreaterThan(narrow + 40);
  expect(await fits()).toBe(0);
  expect((await box(page.locator('[data-today-frame]'))).width).toBeCloseTo(
    (await box(sheet(page).locator('th[data-today-head]'))).width,
    0,
  );
  await field.press('Escape');
  await expect.poll(async () => (await box(cell)).width).toBeCloseTo(narrow, 0);
});

test('numbers and captions have one space to the right edge, today and earlier', async ({ page }) => {
  await open(page);
  const gaps = await sheet(page).evaluate((el) => {
    const space = (node: Element, cell: Element) =>
      Math.round(
        cell.getBoundingClientRect().right -
          node.getBoundingClientRect().right +
          parseFloat(getComputedStyle(node.querySelector('input') ?? node).paddingRight),
      );
    const fields = [...el.querySelectorAll('tbody input')].map((i) =>
      space(i.parentElement!, i.closest('td')!),
    );
    const captions = [...el.querySelectorAll('thead th span[aria-hidden] > span')]
      .filter((s) => s.textContent)
      .map((s) => parseFloat(getComputedStyle(s).paddingRight));
    return [...new Set([...fields, ...captions])];
  });
  expect(gaps).toHaveLength(1);
});

test('the date of a day stands in the middle of its column, its menu beside it', async ({ page }) => {
  await open(page);
  const head = sheet(page).locator('th[data-day]').first();
  const date = await box(head.getByRole('button').first());
  const column = await box(head);
  expect(Math.abs(date.x + date.width / 2 - (column.x + column.width / 2))).toBeLessThanOrEqual(1);
  const menu = head.locator('[data-day-menu]');
  await expect(menu).toHaveCSS('opacity', '0');
  await head.hover();
  await expect(menu).toHaveCSS('opacity', '1');
  const hit = await box(menu.getByRole('button'));
  expect(hit.height).toBeGreaterThanOrEqual(28);
  expect(Math.abs(hit.y + hit.height / 2 - (date.y + date.height / 2))).toBeLessThanOrEqual(1);
});

test('the window that says so opens in the middle, not at the click', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Fenster in der Mitte' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-near', 'open');
  const at = await box(dialog);
  const view = page.viewportSize()!;
  expect(Math.abs(at.x + at.width / 2 - view.width / 2)).toBeLessThanOrEqual(2);
  expect(Math.abs(at.y + at.height / 2 - view.height / 2)).toBeLessThanOrEqual(2);
});
