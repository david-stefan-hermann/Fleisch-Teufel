import { expect, test, type Page } from '@playwright/test';
import { appDay } from './days';
import { deskAccount, navLink, openDeskPage, periodButton, spanText } from './deskAccount';

/** One period for all pages of the desktop variant: kept, part of the browser history, set in several ways. */

/** Enough days for a period of 30 days and the one before it. */
const DAYS = 70;
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const compare = (page: Page) => page.getByRole('button', { name: 'Mit vorherigem Zeitraum vergleichen' });
const dateName = async (page: Page, from: number, to: number) =>
  `Zeitraum: ${await spanText(page, from, to)}`;

async function open(page: Page) {
  await deskAccount(page, DAYS);
  await openDeskPage(page, '/overview');
  await expect(periodButton(page)).toHaveAccessibleName(await dateName(page, -6, 0));
}

test('a chosen period and the comparison hold on the other pages and after a reload', async ({ page }) => {
  await open(page);
  await radio(page, '30 T').click();
  const thirty = await dateName(page, -29, 0);
  await expect(periodButton(page)).toHaveAccessibleName(thirty);
  await compare(page).click();
  await expect(compare(page)).toHaveAttribute('aria-pressed', 'true');

  await navLink(page, 'Analyse').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Analyse' })).toBeVisible();
  await expect(periodButton(page)).toHaveAccessibleName(thirty);
  await expect(compare(page)).toHaveAttribute('aria-pressed', 'true');
  await navLink(page, 'Gewicht').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gewicht' })).toBeVisible();
  await expect(periodButton(page)).toHaveAccessibleName(thirty);
  await expect(radio(page, '30 T')).toBeChecked();

  await page.reload();
  await expect(periodButton(page)).toHaveAccessibleName(thirty, { timeout: 30_000 });
  await navLink(page, 'Übersicht').click();
  await expect(compare(page)).toHaveAttribute('aria-pressed', 'true');
});

test('back and forward restore the period, paging stays one entry', async ({ page }) => {
  await open(page);
  await radio(page, '30 T').click();
  await expect(radio(page, '30 T')).toBeChecked();
  await radio(page, '90 T').click();
  await expect(radio(page, '90 T')).toBeChecked();
  await page.goBack();
  await expect(radio(page, '30 T')).toBeChecked();
  await page.goBack();
  await expect(radio(page, '7 T')).toBeChecked();
  await page.goForward();
  await expect(radio(page, '30 T')).toBeChecked();

  await radio(page, '7 T').click();
  const back = page.getByRole('button', { name: 'Vorheriger Zeitraum' });
  await back.click();
  await expect(periodButton(page)).toHaveAccessibleName(await dateName(page, -13, -7));
  await back.click();
  await expect(periodButton(page)).toHaveAccessibleName(await dateName(page, -20, -14));
  // Both steps were one entry: one "back" lands where the paging began.
  await page.goBack();
  await expect(periodButton(page)).toHaveAccessibleName(await dateName(page, -6, 0));
  await page.goBack();
  await expect(radio(page, '30 T')).toBeChecked();
});

test('an own range holds on another page', async ({ page }) => {
  await open(page);
  await periodButton(page).click();
  const menu = page.getByRole('dialog', { name: 'Zeitraum wählen' });
  await menu.getByLabel('Von').fill(await appDay(page, -20));
  await menu.getByLabel('Bis').fill(await appDay(page, -10));
  await menu.getByRole('button', { name: 'Übernehmen' }).click();
  const own = await dateName(page, -20, -10);
  await expect(periodButton(page)).toHaveAccessibleName(own);
  await expect(page.getByRole('radio', { checked: true, name: / T$/ })).toHaveCount(0);
  await navLink(page, 'Gewicht').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gewicht' })).toBeVisible();
  await expect(periodButton(page)).toHaveAccessibleName(own);
  await page.reload();
  await expect(periodButton(page)).toHaveAccessibleName(own, { timeout: 30_000 });
});

test('a click on a day of the calendar sets it, the same click takes it back', async ({ page }) => {
  await open(page);
  await radio(page, '30 T').click();
  const thirty = await dateName(page, -29, 0);
  await expect(periodButton(page)).toHaveAccessibleName(thirty);
  const day = await appDay(page, -3);
  const cell = page.locator(`[data-day="${day}"]`);
  await cell.click();
  await expect(periodButton(page)).toHaveAccessibleName(
    new RegExp(`^Zeitraum: \\S+ ${day.slice(8)}\\.${day.slice(5, 7)}\\.${day.slice(0, 4)}$`),
  );
  await cell.click();
  await expect(periodButton(page)).toHaveAccessibleName(thirty);
});
