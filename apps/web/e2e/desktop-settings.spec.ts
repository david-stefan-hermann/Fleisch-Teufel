import { expect, test, type Page } from '@playwright/test';
import { deskAccount, navLink, toast } from './deskAccount';
import { seedProfile } from './goalsSeed';

/** "Einstellungen" on a computer: areas and their search, every settings address of the phone, nothing typed gets lost. */

const areas = (page: Page) => page.getByRole('navigation', { name: 'Bereiche der Einstellungen' });
const area = (page: Page, name: string) => areas(page).getByRole('button', { name, exact: true });
const card = (page: Page, key: string) => page.locator(`[data-column-card="${key}"]`);
const birth = (page: Page) => page.getByLabel('Geburtsdatum');
const dialog = (page: Page) => page.getByRole('dialog');

async function open(page: Page, path = '/more', days = 3) {
  await deskAccount(page, days);
  await seedProfile(page);
  await page.goto(path);
  await expect(areas(page)).toBeVisible({ timeout: 30_000 });
}

test('areas and the search lead to their cards, back leads back', async ({ page }) => {
  await open(page);
  await expect(area(page, 'Person')).toHaveAttribute('aria-current', 'true');
  await expect(card(page, 'names').getByText('Frühstück')).toBeVisible();
  // Only with the page "Blutzucker", which this account does not have.
  await expect(card(page, 'credit').getByText('Gewichtseingabe (Maßband)')).toBeVisible();
  await expect(page.getByText('Zielbereich Blutzucker')).toHaveCount(0);
  await area(page, 'Konto').click();
  await expect(page).toHaveURL(/\/more\?at=account$/);
  await expect(page.getByRole('heading', { name: 'Angemeldete Geräte' })).toBeVisible();
  await page.goBack();
  await expect(card(page, 'names')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 600 });
  const search = page.getByLabel('Einstellungen durchsuchen');
  await search.fill('uhr nacht');
  await area(page, 'Tagesbeginn').click();
  await expect(card(page, 'day')).toHaveAttribute('data-found', '');
  await expect(card(page, 'day')).toBeInViewport({ ratio: 1 });
  await expect(card(page, 'day')).not.toHaveAttribute('data-found', '', { timeout: 4000 });
  // Once more to the same place.
  await page.mouse.move(900, 300);
  await page.mouse.wheel(0, -3000);
  await expect(card(page, 'day')).not.toBeInViewport({ ratio: 1 });
  await area(page, 'Tagesbeginn').click();
  await expect(card(page, 'day')).toBeInViewport({ ratio: 1 });
  await search.fill('gibt es nicht');
  await expect(areas(page).getByText('Keine Treffer')).toBeVisible();
});

test('every settings address of the phone leads to its card, a narrow window to its page', async ({
  page,
}) => {
  test.slow();
  await open(page);
  const places: [string, string, string | null][] = [
    ['/settings/profile', 'Person', 'profile'],
    ['/settings/meals', 'Person', 'names'],
    ['/settings/poses', 'Person', 'poses'],
    ['/settings/day-start', 'Person', 'day'],
    ['/settings/creatine', 'Person', 'creatine'],
    ['/settings/steps', 'Verbindungen', 'steps'],
    // Cards this account does not have: the area.
    ['/settings/glucose', 'Verbindungen', null],
    ['/settings/assistant', 'Verbindungen', null],
    ['/settings/reminder', 'Verbindungen', 'reminder'],
    ['/shopping/access', 'Verbindungen', 'access'],
    ['/settings/appearance', 'Aussehen am Desktop', null],
    ['/settings/data', 'Daten & Synchronisation', null],
    ['/settings/trash', 'Papierkorb', null],
    ['/settings/account', 'Konto', null],
    ['/about', 'Über Fleisch-Teufel', null],
  ];
  for (const [path, name, key] of places) {
    await page.goto(path);
    await expect(area(page, name), path).toHaveAttribute('aria-current', 'true');
    if (key) await expect(card(page, key), path).toBeInViewport();
    await expect(page, path).toHaveURL(/\/more\?at=/);
  }
  await page.goto('/settings/poses');
  await expect(card(page, 'poses')).toBeVisible();
  await page.setViewportSize({ width: 700, height: 900 });
  await expect(page).toHaveURL(/\/settings\/poses$/);
  await expect(page.getByRole('button', { name: 'Pose hinzufügen' })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page).toHaveURL(/\/more\?at=poses$/);
});

test('a typed date stays in another width and is saved by leaving, beside what came in meanwhile', async ({
  page,
}) => {
  await open(page);
  await expect(birth(page)).not.toHaveValue('');
  await birth(page).fill('1988-03-04');
  // Three columns, one column, narrower than the desktop variant: the last one waits for the field.
  await page.setViewportSize({ width: 1920, height: 900 });
  await expect(birth(page)).toHaveValue('1988-03-04');
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(birth(page)).toHaveValue('1988-03-04');
  await expect(birth(page)).toBeFocused();
  await page.setViewportSize({ width: 700, height: 900 });
  await page.waitForTimeout(400);
  await expect(birth(page)).toHaveValue('1988-03-04');
  await page.setViewportSize({ width: 1440, height: 900 });

  const tab = await page.context().newPage();
  await tab.goto('/more');
  await tab.getByRole('switch', { name: 'Training aufs Ziel anrechnen' }).click();
  await tab.getByRole('radio', { name: 'Weiblich' }).click();
  await expect(page.getByRole('radio', { name: 'Weiblich' })).toBeChecked();
  await expect(birth(page)).toHaveValue('1988-03-04');
  await area(page, 'Konto').click();
  await area(page, 'Person').click();
  await expect(birth(page)).toHaveValue('1988-03-04');
  await expect(birth(tab)).toHaveValue('1988-03-04');
  await expect(page.getByRole('radio', { name: 'Weiblich' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Training aufs Ziel anrechnen' })).not.toBeChecked();
});

test('a date typed by half is not saved, Esc takes it back', async ({ page }) => {
  await open(page);
  await expect(birth(page)).not.toHaveValue('');
  const before = await birth(page).inputValue();
  await birth(page).focus();
  await page.keyboard.press('Delete');
  await page.getByRole('heading', { name: 'Anrechnung' }).click();
  await expect(page.getByText('Bitte das ganze Datum eingeben')).toBeVisible();
  await page.reload();
  await expect(birth(page)).toHaveValue(before);
  await birth(page).fill('1970-01-01');
  await page.keyboard.press('Escape');
  await expect(birth(page)).toHaveValue(before);
});

test('an open dialog of a card keeps its text in another width and saves there', async ({ page }) => {
  await open(page);
  await card(page, 'poses').getByRole('button', { name: 'Pose hinzufügen' }).click();
  await dialog(page).getByLabel('Name').fill('Rücken breit');
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.setViewportSize({ width: 700, height: 900 });
  await page.waitForTimeout(400);
  await expect(dialog(page).getByLabel('Name')).toHaveValue('Rücken breit');
  await page.setViewportSize({ width: 1440, height: 900 });
  await dialog(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(card(page, 'poses').getByText('Rücken breit')).toBeVisible();
});

test('what cannot be undone asks first, a new token shows once', async ({ page }) => {
  await open(page, '/more?at=account');
  const no = async () => {
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
  };
  for (const name of [
    'Abmelden und Daten von diesem Gerät löschen',
    'Konto und alle Daten endgültig löschen',
  ]) {
    await page.getByRole('button', { name }).click();
    await no();
  }
  await page.goto('/more?at=access');
  const shop = card(page, 'access');
  await shop.getByRole('button', { name: 'Neuer Zugang' }).click();
  await page.keyboard.type('Home Assistant');
  await page.keyboard.press('Enter');
  await expect(shop.getByText('Nur jetzt sichtbar')).toBeVisible();
  await area(page, 'Person').click();
  await area(page, 'Verbindungen').click();
  await expect(shop.getByText('noch nie')).toBeVisible();
  await expect(shop.getByText('Nur jetzt sichtbar')).toHaveCount(0);
  await shop.getByRole('button', { name: 'Zugang ersetzen' }).click();
  await no();
  await shop.getByRole('button', { name: 'Zugang ersetzen' }).click();
  await dialog(page).getByRole('button', { name: 'Ersetzen' }).click();
  await expect(shop.getByText('Nur jetzt sichtbar')).toBeVisible();
  await expect(shop.getByRole('heading', { name: 'Home Assistant' })).toHaveCount(1);
  await page.reload();
  await shop.getByRole('button', { name: 'Zugang löschen' }).click();
  await dialog(page).getByRole('button', { name: 'Löschen' }).click();
  await expect(toast(page, 'Zugang gelöscht')).toBeVisible();
  await expect(shop.getByText('nicht eingerichtet')).toBeVisible();
});

test('a new token stays on the screen in a narrow window, until its area is left', async ({ page }) => {
  await open(page, '/more?at=access');
  const narrow = async (key: string) => {
    await expect(card(page, key).getByText('Nur jetzt sichtbar')).toBeVisible();
    await page.setViewportSize({ width: 700, height: 900 });
    await page.waitForTimeout(600);
    await expect(card(page, key).getByText('Nur jetzt sichtbar')).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  await card(page, 'access').getByRole('button', { name: 'Neuer Zugang' }).click();
  await page.keyboard.type('Home Assistant');
  await page.keyboard.press('Enter');
  await narrow('access');
  await page.goto('/more?at=steps');
  await card(page, 'steps').getByRole('button', { name: 'Zugang erstellen' }).click();
  await narrow('steps');
  // Another area ends it, and then the narrow window gets the phone's page.
  await area(page, 'Person').click();
  await page.setViewportSize({ width: 700, height: 900 });
  await expect(areas(page)).toHaveCount(0);
});

test('a whole date typed is saved by a reload while its field has the focus', async ({ page }) => {
  await open(page);
  await expect(birth(page)).not.toHaveValue('');
  await birth(page).fill('1987-06-05');
  await expect(birth(page)).toBeFocused();
  await page.reload();
  await expect(birth(page)).toHaveValue('1987-06-05');
});

test('signing out from its card leads to the login page', async ({ page }) => {
  await open(page, '/more?at=account');
  await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Abmelden' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel('Passwort')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test('the look for the phone opens as its page in a window', async ({ page }) => {
  await open(page, '/more?at=look');
  await page.getByRole('radio', { name: 'Feld', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Feld', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Aussehen am Handy' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'App-Icon' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});

test('text can be marked, double clicks and dragging in tables and charts mark nothing', async ({ page }) => {
  await open(page, '/more?at=about', 30);
  const marked = () => page.evaluate(() => getSelection()?.toString().trim() ?? '');
  await page.getByText('Max Rubner-Institut').dblclick({ position: { x: 40, y: 10 } });
  expect(await marked()).not.toBe('');
  await navLink(page, 'Gewicht').click();
  const rows = page.locator('table tr[data-row]');
  await expect(rows.nth(3)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => getSelection()?.removeAllRanges());
  await rows.nth(1).dblclick();
  expect(await marked()).toBe('');
  await page.keyboard.press('Escape');
  const chart = (await page.locator('main svg.recharts-surface, main svg[role]').first().boundingBox())!;
  await page.mouse.move(chart.x + 40, chart.y + chart.height / 2);
  await page.mouse.down();
  await page.mouse.move(chart.x + chart.width - 40, chart.y + chart.height + 60, { steps: 8 });
  await page.mouse.up();
  expect(await marked()).toBe('');
});
