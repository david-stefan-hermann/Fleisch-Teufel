import { expect, test, type Page } from '@playwright/test';
import {
  choose,
  circle,
  entry,
  expectOrder,
  field,
  newList,
  register,
  row,
  send,
  takeBack,
} from './shoppingPage';

/** Shopping lists when iOS ends the app in the background: a reload, which no page hears of either. */

test.describe.configure({ mode: 'parallel', timeout: 120_000 });

test('ended while an entry is being changed: the text stands in the field, no line comes twice', async ({
  page,
}) => {
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier']);
  await entry(page, 'Milch').tap();
  await field(page).fill('Milch 3,5 %\nSahne');
  // To the background and back, more than once: nothing is written meanwhile.
  for (let i = 0; i < 2; i++)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  await expectOrder(page, ['Brot', 'Milch', 'Eier']);
  await page.reload();
  await expect(field(page)).toHaveValue('Milch 3,5 %\nSahne');
  await expect(page.getByRole('button', { name: 'Bearbeiten abbrechen' })).toBeVisible();
  await expectOrder(page, ['Brot', 'Milch', 'Eier']);
  await send(page);
  await expectOrder(page, ['Brot', 'Milch 3,5 %', 'Sahne', 'Eier']);
  await page.reload();
  await expectOrder(page, ['Brot', 'Milch 3,5 %', 'Sahne', 'Eier']);
  await expect(field(page)).toHaveValue('');
});

test('ended after a deletion: it can still be taken back, a tick cannot', async ({ page }) => {
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier']);
  for (const text of ['Brot', 'Milch']) await circle(page, text).tap();
  await expect(circle(page, 'Milch')).toBeChecked();
  await choose(page, 'Aktionen für die Liste', 'Alle abgehakten Einträge löschen');
  await expect(row(page, 'Milch')).toHaveCount(0);
  await circle(page, 'Eier').tap();
  await expect(circle(page, 'Eier')).toBeChecked();
  await page.waitForTimeout(300);
  await page.reload();
  await takeBack(page, '2 Einträge gelöscht');
  await expectOrder(page, ['Brot', 'Milch', 'Eier']);
  await expect(circle(page, 'Eier')).toBeChecked();
});

test.describe('the installed app', () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { get: () => true });
      const asked = ((window as unknown as { __locks: string[] }).__locks = [] as string[]);
      const request = (type: string) => {
        asked.push(type);
        return Promise.resolve(Object.assign(new EventTarget(), { release: () => Promise.resolve() }));
      };
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    });
  });
  const diary = (page: Page) => page.getByRole('link', { name: 'Tagebuch' });
  /** Leaves the app as if it was ended, and lets this time pass. */
  const endFor = async (page: Page, minutes: number) => {
    await page.goto('/health');
    await page.evaluate((by) => {
      const mark = JSON.parse(localStorage.getItem('ft.shopping.open')!) as { listId: string; at: number };
      localStorage.setItem('ft.shopping.open', JSON.stringify({ ...mark, at: mark.at - by * 60_000 }));
    }, minutes);
  };

  test('ended in a list: the next start leads back into it, with what was typed; back shows the overview', async ({
    page,
  }) => {
    await register(page);
    await newList(page, ['Brot', 'Milch']);
    expect(await page.evaluate(() => (window as unknown as { __locks: string[] }).__locks)).toEqual([
      'screen',
    ]);
    await entry(page, 'Milch').tap();
    await field(page).fill('Hafermilch');
    await page.waitForTimeout(300);
    // The home screen starts the app at its own address, never where it was.
    await page.goto('/');
    await expect(page).toHaveURL(/\/shopping\/[0-9a-f-]+$/);
    await expect(field(page)).toHaveValue('Hafermilch');
    await expect(field(page)).not.toBeFocused();
    await send(page);
    await expectOrder(page, ['Brot', 'Hafermilch']);
    await page.getByRole('button', { name: 'Zurück' }).tap();
    await expect(page).toHaveURL(/\/shopping$/);
    // Left by the person: over.
    await page.goto('/');
    await expect(diary(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('not after an hour, not through the reminder, not when all is ticked', async ({ page }) => {
    await register(page);
    await newList(page, ['Brot']);
    const list = page.url();
    await page.waitForTimeout(300);
    await endFor(page, 61);
    await page.goto('/');
    await expect(diary(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await page.goto(list);
    await expect(entry(page, 'Brot')).toBeVisible();
    await page.goto('/?reminder=1');
    await expect(diary(page)).toBeVisible();
    await page.goto('/');
    await expect(diary(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await page.goto(list);
    await circle(page, 'Brot').tap();
    await expect(circle(page, 'Brot')).toBeChecked();
    await page.waitForTimeout(300);
    await page.goto('/');
    await expect(diary(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('to the diary by hand from a list that was opened by the start', async ({ page }) => {
    await register(page);
    await newList(page, ['Brot']);
    await endFor(page, 59);
    await page.goto('/');
    await expect(entry(page, 'Brot')).toBeVisible();
    await page.getByRole('button', { name: 'Zurück' }).tap();
    await page.getByRole('button', { name: 'Zurück' }).tap();
    await diary(page).tap();
    await expect(page).toHaveURL(/\/$/);
  });
});
