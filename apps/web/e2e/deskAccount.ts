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

/** The saved meals of `seedPlan`. */
export const PLAN_MEALS = ['Haferbrei', 'Chili con Carne', 'Lachs mit Reis'] as const;

/**
 * A week plan on the server for the account of `deskAccount`, for this and the next week from today on: every day
 * "Haferbrei" for breakfast, "Chili con Carne" (2 portions) for lunch and "Lachs mit Reis" for dinner, today only the
 * dinner; tomorrow also an own meal "Pre-Workout" with one food and the note "Essen bei Freunden" in the evening. The
 * app loads it by the sync on the next page load. Returns the planned days, today first.
 */
export async function seedPlan(page: Page): Promise<string[]> {
  const today = await appDay(page, 0);
  // Days to the Sunday of the next week.
  const left = 13 - ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7);
  const days = await Promise.all(Array.from({ length: left + 1 }, (_, n) => appDay(page, n)));
  const food = (code: string, name: string, grams: number, kcal100: number) => ({
    ...{ foodId: `bls:${code}`, source: 'bls', name, brand: null, grams, quantity: grams },
    ...{ portionLabel: null, portionGrams: null, per100: { ENERCC: kcal100 } },
    nutrients: { ENERCC: (kcal100 * grams) / 100 },
  });
  const banana = food('F503100', 'Banane roh', 120, 90);
  const items = [
    [food('C133000', 'Hafer Flocken', 80, 360), banana],
    [food('U010100', 'Rind Hackfleisch, roh', 150, 210), food('G561100', 'Tomate roh', 200, 20)],
    [food('T410100', 'Lachs roh', 150, 200), food('C352000', 'Reis poliert, roh', 70, 350)],
  ];
  const base = (id: string) => ({ id, updatedAt: Date.now(), deleted: false });
  const planned = (id: string, date: string, slot: number, over: object) => ({
    table: 'planEntries',
    data: {
      ...{ ...base(`e2e-plan-${date}-${id}`), date, slot, mealName: null, mealId: null, items: null },
      ...{ portions: 1, position: 1024, loggedAt: null, ...over },
    },
  });
  const records = [
    ...PLAN_MEALS.map((name, i) => ({
      table: 'meals',
      data: { ...base(`e2e-meal-${i}`), name, items: items[i], photoId: null },
    })),
    ...days.flatMap((date, n) =>
      PLAN_MEALS.map((name, i) =>
        planned(String(i), date, i, { mealId: `e2e-meal-${i}`, name, portions: i === 1 ? 2 : 1 }),
      ).slice(n === 0 ? 2 : 0),
    ),
    planned('own', days[1]!, 3, { mealName: 'Pre-Workout', name: 'Banane roh', items: [banana] }),
    planned('note', days[1]!, 2, { name: 'Essen bei Freunden', position: 2048 }),
  ];
  const res = await page.request.post('/api/sync/push', { data: { records } });
  expect(res.ok()).toBe(true);
  expect(((await res.json()) as { rejected: unknown[] }).rejected).toEqual([]);
  return days;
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
