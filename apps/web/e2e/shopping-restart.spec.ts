import { expect, test } from '@playwright/test';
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
