/** The week plan on a computer: `features/desktop/plan`, docs/features/desktop.md "The week plan". */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { appDay } from './days';
import { deskAccount, seedPlan, toast } from './deskAccount';

const LUNCH = 1;
const EVENING = 2;

const cell = (page: Page, date: string, slot: number, name = '') =>
  page.locator(`[data-cell="${date}:${slot}:${name}"]`);
const card = (place: Locator, name: string) => place.locator('[data-pick]').filter({ hasText: name });
const undo = (page: Page) => page.keyboard.press('Control+z');

/** An account with `seedPlan`; the page shows next week, whose seven days are all to come. */
async function nextWeek(page: Page) {
  await deskAccount(page, 3);
  const days = await seedPlan(page);
  const week = days.slice(-7);
  await page.goto(`/plan?week=${week[0]!}`);
  await expect(card(cell(page, week[6]!, EVENING), 'Lachs mit Reis')).toBeVisible({ timeout: 30_000 });
  return { days, week: week as [string, string, string, string, string, string, string] };
}

async function lift(page: Page, what: Locator) {
  const box = (await what.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 32, box.y + box.height / 2 + 6, { steps: 3 });
}
/** Lets it go at the lower end of a cell. */
async function drag(page: Page, what: Locator, to: Locator) {
  await to.scrollIntoViewIfNeeded();
  await lift(page, what);
  const box = (await to.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 8, { steps: 8 });
  await expect(to).toHaveAttribute('data-drop', '');
  await page.mouse.up();
}

test('a dish of the search is dragged into the week, with the sum it leads to, and taken back', async ({
  page,
}) => {
  const { week } = await nextWeek(page);
  const target = cell(page, week[2], 3);
  await page.getByPlaceholder(/^Lebensmittel suchen/).fill('Haferbrei');
  const row = page.locator('li[data-dish="meal:e2e-meal-0"]');
  await expect(row).toContainText('7× geplant');
  const foot = page.locator(`[data-foot="${week[2]}"]`);
  await expect(foot).toContainText('1.651');
  await lift(page, row);
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 40, { steps: 6 });
  await expect(foot).toContainText('2.047');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(foot).toContainText('1.651');
  await expect(card(target, 'Haferbrei')).toHaveCount(0);

  await drag(page, row, target);
  await expect(card(target, 'Haferbrei')).toBeVisible();
  await expect(toast(page, '„Haferbrei“ geplant: Snacks, Mittwoch')).toBeVisible();
  await expect(row).toContainText('8× geplant');
  await undo(page);
  await expect(card(target, 'Haferbrei')).toHaveCount(0);
});

test('a card moves to another day and meal, with Alt it is copied', async ({ page }) => {
  const { week } = await nextWeek(page);
  const [from, to] = [cell(page, week[0], LUNCH), cell(page, week[3], EVENING)];
  await drag(page, card(from, 'Chili con Carne'), to);
  await expect(card(from, 'Chili con Carne')).toHaveCount(0);
  await expect(to.locator('[data-plan]')).toHaveText([/Lachs mit Reis/, /Chili con Carne/]);
  await undo(page);
  await expect(card(from, 'Chili con Carne')).toBeVisible();

  await page.waitForTimeout(300);
  await lift(page, card(from, 'Chili con Carne'));
  const box = (await to.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 8, { steps: 8 });
  await page.keyboard.down('Alt');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(card(from, 'Chili con Carne')).toBeVisible();
  // Dropped above the card that stood there.
  await expect(to.locator('[data-plan]')).toHaveText([/Chili con Carne/, /Lachs mit Reis/]);
  await expect(card(to, 'Chili con Carne')).toContainText('2 Portionen');
});

test('several marked ones move together and come back with one undo', async ({ page }) => {
  const { week } = await nextWeek(page);
  const cards = [week[0], week[1]].map((d) => card(cell(page, d, LUNCH), 'Chili con Carne'));
  await cards[0]!.click({ modifiers: ['Control'] });
  await cards[1]!.click({ modifiers: ['Control'] });
  await expect(page.getByText('2 ausgewählt')).toBeVisible();
  await drag(page, cards[0]!, cell(page, week[2], 3));
  for (const d of [week[2], week[3]]) await expect(card(cell(page, d, 3), 'Chili con Carne')).toBeVisible();
  for (const c of cards) await expect(c).toHaveCount(0);
  await expect(page.getByText('2 ausgewählt')).toHaveCount(0);
  await undo(page);
  for (const c of cards) await expect(c).toBeVisible();
  await expect(card(cell(page, week[2], 3), 'Chili con Carne')).toHaveCount(0);
});

test('everything works with the keyboard, and a held key does it once', async ({ page }) => {
  const { week } = await nextWeek(page);
  const at = (n: number, slot: number) => card(cell(page, week[n]!, slot), 'Haferbrei');
  await at(0, 0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(at(1, 0)).toBeFocused();
  // To the next day; held down it goes one day.
  await page.keyboard.down('Alt');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('Alt');
  await expect(at(1, 0)).toHaveCount(0);
  await expect(at(2, 0)).toHaveCount(2);
  await expect(at(3, 0)).toHaveCount(1);
  await expect(at(2, 0).last()).toBeFocused();
  // Down into the next meal, portions, copy and paste, delete.
  await page.keyboard.press('Alt+ArrowDown');
  await expect(at(2, 1)).toBeFocused();
  await page.keyboard.press('+');
  await expect(at(2, 1)).toContainText('1,5 Portionen');
  await page.keyboard.press('-');
  await expect(at(2, 1)).not.toContainText('Portionen');
  await page.keyboard.press('Control+c');
  await expect(toast(page, '„Haferbrei“ kopiert')).toBeVisible();
  await page.keyboard.down('Control');
  await page.keyboard.down('v');
  await page.keyboard.down('v');
  await page.keyboard.up('v');
  await page.keyboard.up('Control');
  await expect(at(2, 1)).toHaveCount(2);
  await at(2, 1).first().focus();
  await page.keyboard.down('Delete');
  await page.keyboard.down('Delete');
  await page.keyboard.up('Delete');
  await expect(at(2, 1)).toHaveCount(1);
  await expect(card(cell(page, week[2], LUNCH), 'Chili con Carne')).toBeVisible();
  await expect(cell(page, week[2], LUNCH).locator(':focus')).toHaveCount(1);
  // The menu of a card has it all, too.
  await at(2, 1).press('Enter');
  await page.getByRole('menuitem', { name: 'Auch am nächsten Tag' }).click();
  await expect(at(3, 1)).toBeVisible();
});

test('the search plans with the keyboard: a chosen row goes into the cells, "Planen" fills one', async ({
  page,
}) => {
  const { week } = await nextWeek(page);
  const field = page.getByPlaceholder(/^Lebensmittel suchen/);
  await field.fill('Lachs mit Reis');
  await field.press('Enter');
  await expect(cell(page, week[0], 0).getByRole('button', { name: /^Hier planen/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card(cell(page, week[0], 0), 'Lachs mit Reis')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Hier planen/ })).toHaveCount(0);

  const snacks = cell(page, week[4], 3);
  await snacks.getByRole('button', { name: /^Meal planen/ }).click();
  const dialog = page.getByRole('dialog', { name: /^Snacks, Freitag/ });
  const search = dialog.getByRole('searchbox', { name: 'Lebensmittel suchen' });
  await expect(search).toBeFocused();
  await search.fill('Haferbrei');
  await search.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(card(snacks, 'Haferbrei')).toHaveCount(1);
  // The note is the first row, with what was typed.
  await snacks.hover();
  await snacks.getByRole('button', { name: /^Meal planen/ }).click();
  await search.fill('Kino');
  await dialog.getByRole('button', { name: 'Notiz: „Kino“' }).click();
  await expect(card(snacks, 'Kino')).toBeVisible();
  // Its text and an amount are changed in place.
  await card(snacks, 'Kino').click();
  await page.getByRole('menuitem', { name: 'Notiz ändern' }).click();
  await page.keyboard.type(' mit Anna');
  await page.keyboard.press('Enter');
  await expect(card(snacks, 'Kino mit Anna')).toBeFocused();
});

test('days and weeks are copied and emptied, an own meal is added', async ({ page }) => {
  const { week } = await nextWeek(page);
  const menu = (d: string) => page.locator(`[data-day="${d}"]`).getByRole('button');
  await menu(week[0]).click();
  await page.getByRole('menuitem', { name: 'Tag leeren' }).click();
  await expect(cell(page, week[0], LUNCH).locator('[data-plan]')).toHaveCount(0);
  await menu(week[1]).click();
  await page.getByRole('menuitem', { name: 'Tag kopieren' }).click();
  await menu(week[0]).click();
  await page.getByRole('menuitem', { name: /einfügen$/ }).click();
  for (const [slot, name] of [
    [0, 'Haferbrei'],
    [LUNCH, 'Chili con Carne'],
    [EVENING, 'Lachs mit Reis'],
  ] as const)
    await expect(card(cell(page, week[0], slot), name)).toHaveCount(1);

  await page.getByRole('button', { name: 'Eigene Mahlzeit' }).click();
  await page.getByRole('textbox', { name: 'Name der Mahlzeit' }).fill('Nach dem Sport');
  await page.keyboard.press('Enter');
  await expect(cell(page, week[0], 3, 'Nach dem Sport')).toBeVisible();

  await page.getByRole('button', { name: 'Aktionen für die Woche' }).click();
  await page.getByRole('menuitem', { name: 'In die nächste Woche kopieren' }).click();
  await expect(page).not.toHaveURL(new RegExp(week[0]));
  await expect(page.locator('[data-plan]')).toHaveCount(21);
  await undo(page);
  await expect(page.locator('[data-plan]')).toHaveCount(0);
  await page.goBack();
  await expect(cell(page, week[6], EVENING)).toBeVisible();
});

test('today is taken over into the diary once, and back', async ({ page }) => {
  await deskAccount(page, 3);
  const [today] = await seedPlan(page);
  await page.goto('/plan');
  const evening = cell(page, today!, EVENING);
  await expect(card(evening, 'Lachs mit Reis')).toHaveAttribute('data-plan', /./, { timeout: 30_000 });
  await page.locator(`[data-day="${today}"]`).getByRole('button').click();
  await page.getByRole('menuitem', { name: 'Geplantes eintragen' }).click();
  await expect(card(evening, 'Lachs mit Reis')).toHaveAttribute('aria-label', /gegessen/);
  await expect(evening.locator('[data-plan]')).toHaveCount(0);
  await expect(toast(page, '„Lachs mit Reis“ in Abendessen eingetragen')).toBeVisible();
  await undo(page);
  await expect(evening.locator('[data-plan]')).toHaveCount(1);
  await expect(card(evening, 'Lachs mit Reis')).toHaveCount(1);
  // One card alone, and it is in the diary.
  await card(evening, 'Lachs mit Reis').click();
  await page.getByRole('menuitem', { name: 'Eintragen' }).click();
  await expect(card(evening, 'Lachs mit Reis')).toHaveAttribute('aria-label', /gegessen/);
  await page.locator(`[data-day="${today}"]`).getByRole('button').click();
  await page.getByRole('menuitem', { name: 'Im Tagebuch öffnen' }).click();
  await expect(page.getByRole('table', { name: 'Einträge des Tages' })).toContainText('Lachs mit Reis');
});

test('a past day is only looked at and copied', async ({ page }) => {
  await deskAccount(page, 20);
  const past = await appDay(page, -7);
  await page.goto(`/plan?week=${past}`);
  const eaten = cell(page, past, 0).locator('[data-pick]');
  await expect(eaten).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^Meal planen/ })).toHaveCount(0);
  await eaten.click();
  await expect(page.getByRole('menuitem')).toHaveText([/Kopieren/, /Im Tagebuch öffnen/]);
  await page.keyboard.press('Escape');
  await eaten.focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+c');
  await expect(toast(page, /kopiert$/)).toBeVisible();
  await expect(eaten).toBeVisible();
  // Pasting here says so, next week it goes into its meal.
  await page.keyboard.press('Control+v');
  await expect(toast(page, 'Vergangene Tage lassen sich nicht planen')).toBeVisible();
  const coming = await appDay(page, 7);
  await page.goto(`/plan?week=${coming}`);
  await page.locator(`[data-day="${coming}"]`).hover();
  await page.keyboard.press('Control+v');
  await expect(cell(page, coming, 0).locator('[data-plan]')).toHaveCount(1);
});

test('weeks are paged with the keys as one step of the history', async ({ page }) => {
  await deskAccount(page, 3);
  await page.goto('/overview');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('g');
  await page.keyboard.press('w');
  await expect(page.getByRole('grid', { name: 'Wochenplan' })).toBeVisible();
  const start = page.url();
  for (let i = 0; i < 3; i++) {
    const was = page.url();
    await page.keyboard.press('.');
    await expect(page).not.toHaveURL(was);
  }
  await page.goBack();
  await expect(page).toHaveURL(start);
});

test('Enter held down opens a menu and fills a cell once', async ({ page }) => {
  const { week } = await nextWeek(page);
  const porridge = card(cell(page, week[1], 0), 'Haferbrei');
  const hold = async () => {
    await page.keyboard.down('Enter');
    for (let n = 0; n < 6; n++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
  };
  await porridge.focus();
  await hold();
  await expect(page.getByRole('menuitem', { name: 'Auch am nächsten Tag' })).toBeVisible();
  await expect(porridge).not.toContainText('Portionen');
  await page.keyboard.press('Escape');
  await porridge.focus();
  await page.keyboard.press('Control+c');
  await expect(toast(page, '„Haferbrei“ kopiert')).toBeVisible();
  const free = cell(page, week[1], 3);
  const before = await free.locator('[data-pick]').count();
  await free.getByRole('button', { name: /^Einfügen:/ }).focus();
  await hold();
  await expect(free.locator('[data-pick]')).toHaveCount(before + 1);
});

test('a paste right after the copy takes what was just copied', async ({ page }) => {
  const { week } = await nextWeek(page);
  await card(cell(page, week[1], 0), 'Haferbrei').focus();
  await page.keyboard.press('Control+c');
  await expect(toast(page, '„Haferbrei“ kopiert')).toBeVisible();
  const chili = card(cell(page, week[1], LUNCH), 'Chili con Carne');
  await chili.focus();
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(chili).toHaveCount(2);
  await expect(card(cell(page, week[1], LUNCH), 'Haferbrei')).toHaveCount(0);
});
