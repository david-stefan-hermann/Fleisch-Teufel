import { expect, test } from '@playwright/test';
import { deskAccount, navLink, sideNav } from './deskAccount';

/** The frame of the desktop variant: start page, navigation, narrow window, folding, keys. */

const PAGES = [
  ['Übersicht', '/overview', 'Übersicht'],
  ['Tagebuch', '/', 'Tagebuch'],
  ['Trainingsplan', '/training-plan', 'Trainingsplan'],
  ['Wochenplan', '/plan', 'Wochenplan'],
  ['Analyse', '/analysis', 'Analyse'],
  ['Nährstoffe', '/nutrients', 'Nährstoffe'],
  ['Gewicht', '/weight', 'Gewicht'],
  ['Training', '/trainings', 'Training'],
  ['Fotos', '/photos', 'Fotos'],
  ['Bedarf und Ziele', '/goals', 'Bedarf und Ziele'],
  ['Meals', '/meals', 'Meals'],
  ['Lebensmittel', '/custom-foods', 'Lebensmittel'],
  ['Einkaufslisten', '/shopping', 'Einkaufslisten'],
  ['Einstellungen', '/more', 'Einstellungen'],
] as const;

const at = (path: string) => (url: URL) => url.pathname === path;

test('the first load starts on the overview, a reload of the diary stays', async ({ page }) => {
  await deskAccount(page, null);
  await page.goto('/');
  await expect(page).toHaveURL(at('/overview'));
  await navLink(page, 'Tagebuch').click();
  await expect(page).toHaveURL(at('/'));
  await page.reload();
  await expect(navLink(page, 'Tagebuch')).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(at('/'));
});

test('every entry of the navigation opens its page beside the navigation', async ({ page }) => {
  await deskAccount(page);
  await page.goto('/overview');
  for (const [name, path, title] of PAGES) {
    await navLink(page, name).click();
    await expect(page, name).toHaveURL(at(path));
    await expect(navLink(page, name)).toHaveAttribute('aria-current', 'page');
    if (title) await expect(page.getByRole('heading', { level: 1, name: title }).first()).toBeVisible();
    const head = page.getByRole('heading', { level: 1 }).or(page.locator('[data-slot=week-strip]')).first();
    await expect(page.locator('[data-frame]'), name).toHaveAttribute('data-frame', title ? 'desk' : 'phone');
    const nav = (await sideNav(page).boundingBox())!;
    if (title) expect((await head.boundingBox())!.x).toBeGreaterThanOrEqual(nav.x + nav.width);
    await expect(page.getByRole('button', { name: 'Suchen oder springen' }), name).toBeVisible();
  }
});

test('an account without the glucose feature has no entry for it, and its address says so', async ({
  page,
}) => {
  await deskAccount(page);
  await page.goto('/glucose');
  await expect(page.getByText('Für dieses Konto nicht verfügbar')).toBeVisible();
  await expect(navLink(page, 'Training')).toBeVisible();
  await expect(navLink(page, 'Blutzucker')).toHaveCount(0);
});

test('a narrow window shows the phone page, a wide one leads back', async ({ page }) => {
  await deskAccount(page);
  await page.goto('/weight');
  await expect(page.getByRole('heading', { level: 1, name: 'Gewicht' })).toBeVisible();
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page).toHaveURL(at('/progress'));
  await expect(sideNav(page)).toBeHidden();
  await expect(page.locator('[data-frame]')).toHaveAttribute('data-frame', 'narrow');
  await expect(
    page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Eintragen' }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page).toHaveURL(at('/weight'));
  await expect(sideNav(page)).toBeVisible();
});

test('an open weight dialog keeps its value in a narrow window, the redirect follows', async ({ page }) => {
  await deskAccount(page);
  await page.goto('/weight');
  await page.locator('[data-topbar]').getByRole('button', { name: 'Eintragen' }).click();
  await page
    .getByRole('dialog', { name: 'Eintragen' })
    .getByRole('button', { name: 'Gewicht eintragen' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Gewicht eintragen' });
  await dialog.getByLabel('Genauer Wert').fill('81,5');
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.locator('[data-frame]')).toHaveAttribute('data-frame', 'narrow');
  await expect(dialog.getByLabel('Genauer Wert')).toHaveValue('81,5');
  await expect(page).toHaveURL(at('/weight'));
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page).toHaveURL(at('/progress'));
});

test('the folded navigation is remembered', async ({ page }) => {
  await deskAccount(page, null);
  await page.goto('/overview');
  const width = async () => (await sideNav(page).boundingBox())!.width;
  await expect(sideNav(page)).toBeVisible();
  const wide = await width();
  await page.getByRole('button', { name: 'Navigation einklappen' }).click();
  await expect.poll(width).toBeLessThan(wide / 2);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Navigation ausklappen' })).toBeVisible();
  expect(await width()).toBeLessThan(wide / 2);
  await page.getByRole('button', { name: 'Navigation ausklappen' }).click();
  await expect.poll(width).toBe(wide);
});

test('keys: G and a letter, ? and Ctrl K', async ({ page }) => {
  await deskAccount(page);
  await page.goto('/overview');
  // The keys are listened to once the frame stands.
  await expect(sideNav(page)).toBeVisible();
  for (const [key, path, name] of [
    ['a', '/analysis', 'Analyse'],
    ['g', '/weight', 'Gewicht'],
    ['p', '/training-plan', 'Trainingsplan'],
    ['w', '/plan', 'Wochenplan'],
    ['t', '/', 'Tagebuch'],
    ['u', '/overview', 'Übersicht'],
  ] as const) {
    await page.keyboard.press('g');
    await page.keyboard.press(key);
    await expect(page, `G ${key}`).toHaveURL(at(path));
    await expect(navLink(page, name)).toHaveAttribute('aria-current', 'page');
  }
  await page.keyboard.press('?');
  const keys = page.getByRole('dialog', { name: 'Tasten' });
  await expect(keys).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(keys).toHaveCount(0);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Suchen oder springen' });
  await expect(palette).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette).toHaveCount(0);
});
