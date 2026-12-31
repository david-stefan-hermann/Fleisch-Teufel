import { expect, type Page } from '@playwright/test';
import { createAccount } from './account';
import { appDay } from './days';
import { seedHistory } from './historySeed';

/**
 * A new account on a computer with `days` days of history before today (`seedHistory`: a weigh-in and two quick
 * entries a day, a kcal goal), today included. The app loads it by the sync on the next page load.
 */
export async function deskAccount(page: Page, days: number | null = 0): Promise<string> {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  const email = await createAccount(page, 'desk');
  if (days !== null) await seedHistory(page, { days, photos: [], images: [] });
  return email;
}

export const sideNav = (page: Page) =>
  page.getByRole('navigation', { name: 'Hauptnavigation' }).filter({
    has: page.getByRole('link', { name: 'Fleisch-Teufel, zur Übersicht' }),
  });
export const navLink = (page: Page, name: string) => sideNav(page).getByRole('link', { name, exact: true });
export const periodButton = (page: Page) => page.getByRole('button', { name: /^Zeitraum: / });
export const toast = (page: Page, text: string | RegExp) =>
  page.locator('[data-sonner-toast]').filter({ hasText: text });

/** "18.09. bis 17.12.2026" as the head writes a period; `offset`s are days from today. */
export async function spanText(page: Page, from: number, to: number): Promise<string> {
  const [a, b] = [await appDay(page, from), await appDay(page, to)];
  const dot = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.`;
  return a.slice(0, 4) === b.slice(0, 4)
    ? `${dot(a)} bis ${dot(b)}${b.slice(0, 4)}`
    : `${dot(a)}${a.slice(0, 4)} bis ${dot(b)}${b.slice(0, 4)}`;
}

/** A tile each desktop page has once it shows an account with data. */
const TILE = { '/overview': 'Wie läuft es?', '/weight': 'Messungen' };

/** Opens a desktop page and waits until the seeded history is in its tiles. */
export async function openDeskPage(page: Page, path: keyof typeof TILE) {
  await page.goto(path);
  await expect(page.getByRole('heading', { name: TILE[path] })).toBeVisible({ timeout: 30_000 });
}
