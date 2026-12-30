import { expect, test, type Locator, type Page } from '@playwright/test';
import { drag, glide, lift, middle, preview } from './finger';
import {
  expectHeadStill,
  expectNoKeyboard,
  expectOnKeyboard,
  fakeKeyboard,
  focusInTap,
  touch,
  watchFrames,
} from './keyboard';
import {
  checked,
  choose,
  circle,
  doubleLines,
  entry,
  doAgain,
  expectDone,
  expectOrder,
  expectSteps,
  field,
  group,
  listName,
  newList,
  orderOf,
  register,
  pageMenu,
  problem,
  row,
  secondDevice,
  send,
  shot,
  takeBack,
  toast,
  toasts,
} from './shoppingPage';
import { smallTargets } from './tapTargets';

/**
 * Shopping lists (`/shopping`, `/shopping/$listId`) with a finger, in both engines: the way through a purchase, the one
 * field under the iOS keyboard, the same gestures on lists and entries, without a network, and on two devices.
 */

test.describe.configure({ mode: 'parallel', timeout: 120_000 });

test('a purchase from the row under "Mehr" to the trash', async ({ page }) => {
  await register(page);
  await page.goto('/more');
  await page.getByRole('link', { name: 'Einkaufslisten' }).tap();
  await expect(page.getByText('Noch keine Einkaufslisten')).toBeVisible();
  await shot(page, 'overview-empty');
  // Left without anything, a new list leaves nothing.
  await page.getByRole('button', { name: 'Neue Liste' }).tap();
  await expect(page.getByText('Noch keine Einträge')).toBeVisible();
  await shot(page, 'list-new');
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(page.getByText('Noch keine Einkaufslisten')).toBeVisible();

  await page.getByRole('button', { name: 'Neue Liste' }).tap();
  await field(page).tap();
  for (const text of ['Brot', 'Milch 3,5 %']) {
    await field(page).pressSequentially(text);
    await send(page);
    await expect(entry(page, text)).toBeVisible();
    // Sending closes the keyboard.
    await expect(field(page)).not.toBeFocused();
    await expect(field(page)).toHaveValue('');
  }
  await field(page).pressSequentially('Eier');
  await page.getByRole('button', { name: 'Eintrag anlegen' }).tap();
  await expect(field(page)).not.toBeFocused();
  await field(page).fill(
    'Quark\n\nHähnchenbrust, die große Packung, wenn sie im Angebot ist, sonst zwei kleine\nReis',
  );
  await shot(page, 'field-lines');
  await send(page);
  const chicken = 'Hähnchenbrust, die große Packung, wenn sie im Angebot ist, sonst zwei kleine';
  await expectOrder(page, ['Brot', 'Milch 3,5 %', 'Eier', 'Quark', chicken, 'Reis']);

  await listName(page, 'Neue Liste').tap();
  await expect(field(page)).toHaveValue('');
  await field(page).fill('Wocheneinkauf');
  await shot(page, 'list-renamed');
  await send(page);
  await expect(listName(page, 'Wocheneinkauf')).toBeVisible();

  await group(page, 'Kühlregal', ['Milch 3,5 %', 'Quark', chicken]);
  await expectOrder(page, ['Brot', 'Eier', 'Reis', '[Kühlregal]', 'Milch 3,5 %', 'Quark', chicken]);
  await shot(page, 'list');
  expect(await doubleLines(page)).toEqual([]);
  expect(await smallTargets(page)).toEqual([]);

  // Ticked: it only turns grey. The menu puts it into "Erledigt"; one ticked later stays, taken back it returns.
  await circle(page, 'Quark').tap();
  await expect(circle(page, 'Quark')).toBeChecked();
  await circle(page, 'Brot').tap();
  await expect(circle(page, 'Brot')).toBeChecked();
  await page.waitForTimeout(1000);
  const all = ['Brot', 'Eier', 'Reis', '[Kühlregal]', 'Milch 3,5 %', 'Quark', chicken];
  expect(await orderOf(page)).toEqual(all);
  await shot(page, 'ticked-in-place');
  await choose(page, 'Aktionen für die Liste', 'Abgehakte ausblenden');
  await expectOrder(page, ['Eier', 'Reis', '[Kühlregal]', 'Milch 3,5 %', chicken, 'Brot', 'Quark']);
  await takeBack(page, '2 Einträge zu Erledigt verschoben');
  await expectOrder(page, all);
  await choose(page, 'Aktionen für die Liste', 'Abgehakte ausblenden');
  await expectOrder(page, ['Eier', 'Reis', '[Kühlregal]', 'Milch 3,5 %', chicken, 'Brot', 'Quark']);
  await shot(page, 'ticked');
  await circle(page, 'Quark').tap();
  await expectOrder(page, ['Eier', 'Reis', '[Kühlregal]', 'Milch 3,5 %', 'Quark', chicken, 'Brot']);

  // Changing: one field, the draft waits, the pencil of another one saves.
  await field(page).fill('Kaff');
  await entry(page, 'Reis').tap();
  await expect(field(page)).toHaveValue('Reis');
  await expect(field(page)).toHaveCount(1);
  await shot(page, 'entry-changed');
  await field(page).fill('Basmatireis');
  await choose(page, 'Aktionen für Kühlregal', 'Umbenennen');
  await expect(field(page)).toHaveValue('Kühlregal');
  await expect(field(page)).toBeFocused();
  await expect(entry(page, 'Basmatireis')).toBeVisible();
  await shot(page, 'group-changed');
  await page.getByRole('button', { name: 'Bearbeiten abbrechen' }).tap();
  await expect(field(page)).toHaveValue('Kaff');
  await field(page).fill('');

  // Folded, also after a reload.
  await page.getByRole('button', { name: 'Kühlregal', exact: true }).tap({ position: { x: 240, y: 26 } });
  await expect(row(page, 'Quark')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Kühlregal, 3' })).toBeAttached();
  await shot(page, 'folded');
  expect(await doubleLines(page)).toEqual([]);

  await choose(page, 'Aktionen für die Liste', 'Alle abgehakten Einträge löschen');
  await takeBack(page, '„Brot“ gelöscht');
  await expect(circle(page, 'Brot')).toBeVisible();

  await page.getByRole('button', { name: 'Aktionen für die Liste' }).tap();
  await shot(page, 'menu');
  await page.getByRole('menuitem', { name: 'Liste löschen' }).tap();
  await expect(page).toHaveURL(/\/shopping$/);
  await expect(page.getByText('Noch keine Einkaufslisten')).toBeVisible();
  await expectDone(page, '„Wocheneinkauf“ gelöscht');
  await page.goto('/settings/trash');
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Wocheneinkauf' })
    .getByRole('button', { name: /Wiederherstellen|wiederherstellen/ })
    .tap();
  // Written on the device before the page is loaded anew.
  await expect(toast(page, '„Wocheneinkauf“ wiederhergestellt')).toBeVisible();
  await page.goto('/shopping');
  await expect(page.getByRole('link', { name: /Wocheneinkauf.*5.offen · 1.erledigt/ })).toBeVisible();
  await page.goto('/shopping/gibt-es-nicht');
  await expect(page.getByText('Einkaufsliste nicht gefunden')).toBeVisible();
});

test('entries and lists are chosen, dragged and swiped alike', async ({ page }) => {
  await register(page);
  const texts = ['Brot', 'Milch', 'Eier', 'Quark', 'Reis'];
  await newList(page, texts);
  await group(page, 'Kühlregal', ['Milch', 'Eier']);
  await expectOrder(page, ['Brot', 'Quark', 'Reis', '[Kühlregal]', 'Milch', 'Eier']);

  await drag(page, row(page, 'Quark'), async () => ({ x: 100, y: (await middle(row(page, 'Milch'))).y }));
  await expect.poll(async () => (await orderOf(page)).indexOf('Quark')).toBeGreaterThan(2);
  await takeBack(page, '„Quark“ zu Kühlregal verschoben');
  await expectOrder(page, ['Brot', 'Quark', 'Reis', '[Kühlregal]', 'Milch', 'Eier']);
  await drag(page, row(page, 'Brot'), async () => ({ x: 100, y: (await middle(row(page, 'Reis'))).y }));
  await expectOrder(page, ['Quark', 'Reis', 'Brot', '[Kühlregal]', 'Milch', 'Eier']);
  await expectDone(page, 'Reihenfolge geändert');

  // A resting finger chooses, before it lets go; two buttons take the place of the field, and no row moves.
  const held = async (target: Locator) => {
    const before = await target.boundingBox();
    const { f, x, y } = await lift(page, target, false);
    await expect(target.getByRole('checkbox', { checked: true })).toBeVisible();
    expect(await target.boundingBox()).toEqual(before);
    await expect(preview(page)).toHaveCount(0);
    await shot(page, 'held');
    await f.up(x, y);
  };
  await held(row(page, 'Reis'));
  await expect(checked(page)).toHaveCount(1);
  await expect(field(page)).toHaveCount(0);
  await expect(page.locator('[data-page-footer]').getByRole('button')).toHaveText(['Löschen', 'Abhaken']);
  await page.waitForTimeout(400);
  // Dragged without a pause for a choice, a row leaves nothing chosen: see the drags above.
  await row(page, 'Eier').tap();
  await expect(checked(page)).toHaveCount(2);
  await shot(page, 'selection');
  await page.getByRole('button', { name: 'Aktionen für die Auswahl' }).tap();
  await shot(page, 'selection-menu');
  await page.getByRole('menuitem', { name: 'Gruppieren' }).tap();
  await expect(field(page)).toBeFocused();
  await expect(checked(page)).toHaveCount(2);
  await shot(page, 'new-group');
  await page.getByRole('button', { name: 'Bearbeiten abbrechen' }).tap();
  await expect(checked(page)).toHaveCount(2);
  // Both go along.
  await drag(page, row(page, 'Reis'), async () => ({ x: 100, y: (await middle(row(page, 'Milch'))).y }));
  await expect(checked(page)).toHaveCount(0);
  await expectDone(page, '2 Einträge zu Kühlregal verschoben');
  await expect(field(page)).toHaveCount(1);

  // The same with lists.
  for (const name of ['Baumarkt', 'Drogerie']) {
    await newList(page, ['Nägel']);
    await listName(page, 'Neue Liste').tap();
    await field(page).fill(name);
    await send(page);
    await expect(listName(page, name)).toBeVisible();
  }
  await page.goto('/shopping');
  const names = async () => (await orderOf(page)).map((n) => n.replace(/\d.*$/, ''));
  await expect.poll(names).toEqual(['Neue Liste', 'Baumarkt', 'Drogerie']);
  await shot(page, 'overview');
  // Named in the field at the foot, which stands there only meanwhile.
  await entry(page, 'Baumarkt').tap();
  await expect(field(page)).toBeFocused();
  await field(page).fill('Baumarkt Süd');
  await shot(page, 'overview-renaming');
  await send(page);
  await expect(field(page)).toHaveCount(0);
  await expect.poll(names).toEqual(['Neue Liste', 'Baumarkt Süd', 'Drogerie']);
  await takeBack(page, 'Liste umbenannt');
  await expect.poll(names).toEqual(['Neue Liste', 'Baumarkt', 'Drogerie']);
  expect(await doubleLines(page)).toEqual([]);
  await drag(page, row(page, 'Neue Liste'), async () => ({
    x: 100,
    y: (await middle(row(page, 'Drogerie'))).y,
  }));
  await expect.poll(names).toEqual(['Baumarkt', 'Drogerie', 'Neue Liste']);
  await held(row(page, 'Drogerie'));
  await expect(page.locator('[data-page-footer]').getByRole('button')).toHaveText(['Löschen']);
  await expect(checked(page)).toHaveCount(1);
  await page.waitForTimeout(400);
  await row(page, 'Baumarkt').tap();
  await shot(page, 'overview-selection');
  await page.getByRole('button', { name: 'Löschen', exact: true }).tap();
  await expect.poll(names).toEqual(['Neue Liste']);
  await takeBack(page, '2 Listen gelöscht');
  await expect.poll(names).toEqual(['Baumarkt', 'Drogerie', 'Neue Liste']);
});

test('the keyboard: head and field stand, an entry is changed where it is', async ({ page }) => {
  const covered = 335.67;
  await fakeKeyboard(page, covered);
  await register(page);
  await newList(
    page,
    Array.from({ length: 20 }, (_, i) => `Eintrag ${i + 1}`),
  );
  await field(page).evaluate((el) => (el as HTMLElement).blur());
  const inSight = (target: Locator) =>
    expect
      .poll(() =>
        target.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const head = document.querySelector('[data-page-head]')!.getBoundingClientRect();
          const foot = document.querySelector('[data-page-footer]')!.getBoundingClientRect();
          return r.top >= head.bottom - 1 && r.bottom <= foot.top + 1.5;
        }),
      )
      .toBe(true);
  const scrollTop = () => page.evaluate(() => document.querySelector('[data-page-shell]')!.scrollTop);

  await watchFrames(page);
  await touch(page, field(page));
  await expectOnKeyboard(page, covered);
  for (let i = 21; i <= 24; i++) {
    await field(page).pressSequentially(`Eintrag ${i}`);
    await send(page);
    await inSight(row(page, `Eintrag ${i}`));
    // Sending closes the keyboard, the newest entry stays in sight.
    await expect(field(page)).not.toBeFocused();
    await expectNoKeyboard(page);
    await touch(page, field(page));
    await expectOnKeyboard(page, covered);
  }
  await field(page).evaluate((el) => (el as HTMLElement).blur());
  await expectNoKeyboard(page);

  const top = await scrollTop();
  await touch(page, entry(page, 'Eintrag 23'));
  expect(await focusInTap(page)).toBe('TEXTAREA');
  await expectOnKeyboard(page, covered);
  await inSight(row(page, 'Eintrag 23'));
  await field(page).fill('Eintrag 23, geändert\nund einer dahinter');
  await shot(page, 'keyboard');
  await send(page);
  await expectNoKeyboard(page);
  expect(await scrollTop()).toBeCloseTo(top, 0);
  const order = await orderOf(page);
  expect(order.indexOf('und einer dahinter')).toBe(order.indexOf('Eintrag 23, geändert') + 1);
  await takeBack(page, 'Eintrag geändert, 1 hinzugefügt');
  await expect(entry(page, 'Eintrag 23')).toBeVisible();
  await expect(entry(page, 'und einer dahinter')).toHaveCount(0);
  await expectHeadStill(page);
});

test('sending closes the keyboard, a second tap on the arrow does nothing; the return key saves a name', async ({
  page,
}) => {
  await fakeKeyboard(page);
  await register(page);
  await newList(page, []);
  await touch(page, field(page));
  await field(page).fill('Brot\nMilch');
  await expectOnKeyboard(page, 335.67);
  const arrow = page.getByRole('button', { name: 'Eintrag anlegen' });
  const { x, y } = await middle(arrow);
  await touch(page, arrow);
  await expect(entry(page, 'Milch')).toBeVisible();
  await expect(arrow).toBeDisabled();
  await expect(field(page)).not.toBeFocused();
  await expectNoKeyboard(page);
  // The second tap lands where the arrow was: it sends nothing twice and hits nothing that moved into its place.
  await page.touchscreen.tap(x, y);
  await expect(toasts(page)).toHaveCount(0);
  await expect(field(page)).not.toBeFocused();
  await expect(entry(page, 'Milch')).toHaveCount(1);
  await expect(entry(page, 'Brot')).toHaveCount(1);
  // An entry gets another line, a name is done.
  await touch(page, listName(page, 'Neue Liste'));
  await field(page).fill('Samstag');
  await field(page).press('Enter');
  await expect(listName(page, 'Samstag')).toBeVisible();
  await expectNoKeyboard(page);
  await group(page, 'Obst', ['Milch']);
  await choose(page, 'Aktionen für Obst', 'Umbenennen');
  await field(page).fill('Kühlregal');
  await field(page).press('Enter');
  await expect(page.getByRole('heading', { name: 'Kühlregal', exact: true })).toBeVisible();
  await touch(page, field(page));
  await field(page).pressSequentially('Eier');
  await field(page).press('Enter');
  await expect(field(page)).toHaveValue('Eier\n');
});

test('the ⋯ takes back one step after the other and does each once more, until something new is done', async ({
  page,
}) => {
  await register(page);
  await newList(page, []);
  await expectSteps(page, null, null);
  await expect(page.locator('[data-page-head] [data-head-cluster] > button')).toHaveCount(1);
  await field(page).fill('Brot\nMilch\nEier');
  await send(page);
  await circle(page, 'Brot').tap();
  await expectSteps(page, '„Brot“ abgehakt', null);
  for (const text of ['Milch', 'Eier']) {
    await choose(page, 'Aktionen für die Liste', 'Auswählen');
    await row(page, text).tap();
    await page.getByRole('button', { name: 'Löschen', exact: true }).tap();
    await expect(row(page, text)).toHaveCount(0);
  }
  await takeBack(page, '„Eier“ gelöscht');
  await expectOrder(page, ['Brot', 'Eier']);
  await takeBack(page, '„Milch“ gelöscht');
  await expectOrder(page, ['Brot', 'Milch', 'Eier']);
  await takeBack(page, '„Brot“ abgehakt');
  await expect(circle(page, 'Brot')).not.toBeChecked();
  await takeBack(page, '3 Einträge hinzugefügt');
  await expect(page.getByText('Noch keine Einträge')).toBeVisible();
  await expectSteps(page, null, '3 Einträge hinzugefügt');

  await doAgain(page, '3 Einträge hinzugefügt');
  await expectOrder(page, ['Brot', 'Milch', 'Eier']);
  await doAgain(page, '„Brot“ abgehakt');
  await expect(circle(page, 'Brot')).toBeChecked();
  await doAgain(page, '„Milch“ gelöscht');
  await expectOrder(page, ['Brot', 'Eier']);
  await expectSteps(page, '„Milch“ gelöscht', '„Eier“ gelöscht');
  await circle(page, 'Eier').tap();
  await expectSteps(page, '„Eier“ abgehakt', null);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // A deleted list belongs to the ⋯ of the overview.
  await choose(page, 'Aktionen für die Liste', 'Liste löschen');
  await expect(page.getByText('Noch keine Einkaufslisten')).toBeVisible();
  await takeBack(page, '„Neue Liste“ gelöscht');
  await expect(row(page, 'Neue Liste')).toBeVisible();
  await doAgain(page, '„Neue Liste“ gelöscht');
  await expect(page.getByText('Noch keine Einkaufslisten')).toBeVisible();
  await expectSteps(page, '„Neue Liste“ gelöscht', null);
});

test('doing a deletion once more leaves an entry another device changed meanwhile', async ({
  page,
  browser,
}) => {
  const email = await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier']);
  await choose(page, 'Aktionen für die Liste', 'Auswählen');
  for (const text of ['Brot', 'Milch']) await row(page, text).tap();
  await page.getByRole('button', { name: 'Löschen', exact: true }).tap();
  await takeBack(page, '2 Einträge gelöscht');
  await expectOrder(page, ['Brot', 'Milch', 'Eier']);

  const second = await secondDevice(browser, email);
  // The deletion can reach the server before what was taken back: the second device opens the list until it has both.
  await expect(async () => {
    await second.goto(new URL(page.url()).pathname);
    await expectOrder(second, ['Brot', 'Milch', 'Eier']);
  }).toPass({ timeout: 90_000 });
  await entry(second, 'Milch').tap();
  await field(second).fill('Hafermilch');
  await send(second);
  await expect(entry(second, 'Hafermilch')).toBeVisible();
  // The first device hears of it when it opens the list again; within the app its steps are still there.
  await expect(async () => {
    await page.getByRole('button', { name: 'Zurück' }).tap();
    await row(page, 'Neue Liste').getByRole('link').tap();
    await expect(entry(page, 'Hafermilch')).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 90_000 });

  await doAgain(page, '2 Einträge gelöscht');
  await expectOrder(page, ['Hafermilch', 'Eier']);
  await expect(problem(page)).toHaveText('Eintrag inzwischen neu geändert');
  await takeBack(page, '2 Einträge gelöscht');
  await expectOrder(page, ['Brot', 'Hafermilch', 'Eier']);
  await second.context().close();
});

test('taking back and doing once more leave the typed text alone', async ({ page }) => {
  await fakeKeyboard(page);
  await register(page);
  await newList(page, ['Brot']);
  await touch(page, field(page));
  await field(page).fill('Salz');
  await takeBack(page, '„Brot“ hinzugefügt');
  await expect(row(page, 'Brot')).toHaveCount(0);
  await expect(field(page)).toHaveValue('Salz');
  await doAgain(page, '„Brot“ hinzugefügt');
  await expect(row(page, 'Brot')).toBeVisible();
  await expect(field(page)).toHaveValue('Salz');
  await expectHeadStill(page);
});

test('what comes back or changes comes into sight, every time', async ({ page }) => {
  await register(page);
  await newList(
    page,
    Array.from({ length: 40 }, (_, i) => `Eintrag ${i + 1}`),
  );
  const scrollTo = (y: number) =>
    page.evaluate((top) => (document.querySelector('[data-page-shell]')!.scrollTop = top), y);
  const second = circle(page, 'Eintrag 2');
  await second.tap();
  for (let i = 0; i < 2; i++) {
    await scrollTo(1e6);
    await expect(second).not.toBeInViewport();
    await takeBack(page, '„Eintrag 2“ abgehakt');
    await expect(second).toBeInViewport({ ratio: 1 });
    await expect(second).not.toBeChecked();
    await scrollTo(1e6);
    await expect(second).not.toBeInViewport();
    await doAgain(page, '„Eintrag 2“ abgehakt');
    await expect(second).toBeInViewport({ ratio: 1 });
    await expect(second).toBeChecked();
  }
});

for (const theme of ['light', 'dark'])
  for (const width of [320, 390])
    test(`the ⋯ with both steps, to be done and not (${width} px, ${theme})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 760 });
      await page.context().addInitScript((t) => localStorage.setItem('ft.theme', t), theme);
      await register(page);
      const check = async (name: string) => {
        await pageMenu(page).tap();
        const menu = page.getByRole('menu');
        await expect(menu).toBeVisible();
        await expect(menu.getByRole('menuitem').nth(0)).toContainText('Rückgängig');
        await expect(menu.getByRole('menuitem').nth(1)).toContainText('Wiederholen');
        // Waits for the menu to have opened, too: it grows as it does.
        await shot(page, `${name}-${width}-${theme}`);
        const box = (await menu.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        for (const item of await menu.getByRole('menuitem').all())
          expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
      };
      await newList(page, []);
      await check('list-off');
      await field(page).fill('Brot\nMilch');
      await send(page);
      await circle(page, 'Brot').tap();
      await takeBack(page, '„Brot“ abgehakt');
      await check('list-on');
      await page.goto('/shopping');
      await check('overview-off');
      for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: 'Neue Liste', exact: true }).tap();
        await field(page).fill('Salz');
        await send(page);
        await choose(page, 'Aktionen für die Liste', 'Liste löschen');
        await expectDone(page, '„Neue Liste“ gelöscht');
      }
      await takeBack(page, '„Neue Liste“ gelöscht');
      await check('overview-on');
    });

test('a tap on a control of the list while typing acts, and nothing moves', async ({ page }) => {
  await fakeKeyboard(page);
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier', 'Reis', 'Mehl']);
  await group(page, 'Obst', ['Reis', 'Mehl']);
  await touch(page, field(page));
  await field(page).fill('Salz');
  await expectOnKeyboard(page, 335.67);
  // At its end the list would slip down if the keyboard closed under the finger.
  const scrollTop = () => page.evaluate(() => document.querySelector('[data-page-shell]')!.scrollTop);
  await page.evaluate(() => (document.querySelector('[data-page-shell]')!.scrollTop = 1e6));
  const before = await scrollTop();
  expect(before).toBeGreaterThan(0);
  await touch(page, circle(page, 'Reis'));
  await expect(circle(page, 'Reis')).toBeChecked();
  await expect(field(page)).toBeFocused();
  expect(await scrollTop()).toBeCloseTo(before, 0);
  await expectOnKeyboard(page, 335.67);
  // Beside every control it ends typing.
  await touch(page, page.locator('[data-page-head]'));
  await expectNoKeyboard(page);
  await expect(field(page)).toHaveValue('Salz');
});

/** Everything written here is on the server. */
async function pushed(page: Page, texts: string[]) {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const { changes } = (await (await fetch('/api/sync/pull?since=0')).json()) as {
            changes: { table: string; data: { text?: string; deleted?: boolean } }[];
          };
          return changes
            .filter((c) => c.table === 'shoppingItems' && !c.data.deleted)
            .map((c) => c.data.text)
            .sort();
        }),
      { timeout: 30_000 },
    )
    .toEqual([...texts].sort());
}

test('shopping without a network, then a second device', async ({ page, context, browser }) => {
  const email = await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier']);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await pushed(page, ['Brot', 'Milch', 'Eier']);

  /** Playwright's WebKit gets nothing from the service worker offline: there it stays in the running app. */
  const again = async () => {
    if (test.info().project.name.startsWith('chromium')) return void (await page.reload());
    await page.getByRole('button', { name: 'Zurück' }).tap();
    await page.getByRole('link', { name: /offen/ }).tap();
  };
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await page.getByRole('link', { name: /offen/ }).tap();
  await expect(entry(page, 'Milch')).toBeVisible();
  await context.setOffline(true);
  await again();
  await expect(entry(page, 'Milch')).toBeVisible();
  await circle(page, 'Milch').tap();
  await field(page).fill('Kaffee');
  await send(page);
  await group(page, 'Frühstück', ['Kaffee', 'Eier']);
  await field(page).fill('noch nicht gesen');
  await page.waitForTimeout(300);
  await again();
  await expectOrder(page, ['Brot', 'Milch', '[Frühstück]', 'Eier', 'Kaffee']);
  await expect(field(page)).toHaveValue('noch nicht gesen');
  await field(page).fill('');
  // The overview is there as well.
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(page.getByRole('link', { name: /3.offen · 1.erledigt/ })).toBeVisible();

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await pushed(page, ['Brot', 'Milch', 'Eier', 'Kaffee']);
  await page.getByRole('link', { name: /3.offen/ }).tap();

  const second = await secondDevice(browser, email);
  await second.goto('/shopping');
  await second.getByRole('link', { name: /3.offen · 1.erledigt/ }).tap();
  await expectOrder(second, ['Brot', 'Milch', '[Frühstück]', 'Eier', 'Kaffee']);

  // One ticks, the other changes the text of the same entry: both stay.
  await circle(second, 'Eier').tap();
  await entry(page, 'Eier').tap();
  await field(page).fill('Eier (10)');
  await send(page);
  await pushed(page, ['Brot', 'Milch', 'Eier (10)', 'Kaffee']);
  const focus = (p: Page) =>
    p.evaluate(() => {
      window.dispatchEvent(new Event('online'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
  await expect(async () => {
    await focus(page);
    await focus(second);
    for (const p of [page, second]) await expect(circle(p, 'Eier (10)')).toBeChecked({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await second.context().close();
});

test('the head of a group: "Alle" has room for a finger, an open menu covers it', async ({ page }) => {
  await register(page);
  await newList(page, ['Brot', 'Milch']);
  await group(page, 'Kühlregal', ['Milch']);
  const name = await middle(page.getByRole('heading', { name: 'Kühlregal' }));
  await page.getByRole('button', { name: 'Aktionen für die Liste' }).tap();
  await expect(page.getByRole('menu')).toBeVisible();
  // A mouse: the click after a finger is swallowed anyway.
  await page.mouse.click(60, name.y);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Kühlregal' })).toBeVisible();

  await choose(page, 'Aktionen für die Liste', 'Auswählen');
  const all = page.getByRole('button', { name: 'Kühlregal auswählen' });
  const box = (await all.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  await page.touchscreen.tap(box.x + 2, box.y - 8);
  await expect(page.getByRole('button', { name: 'Kühlregal abwählen' })).toHaveText('Keine');
  await expect(checked(page)).toHaveCount(1);
});

test('back ends a selection first, whichever way it goes; without a choice it leaves at once', async ({
  page,
}) => {
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier']);
  // From page to page inside the app: back of a page loaded anew leaves the document, nothing can stop that.
  await page.goto('/more');
  await page.getByRole('link', { name: 'Einkaufslisten' }).tap();
  await page.getByRole('link', { name: /offen/ }).tap();
  const start = async (...texts: string[]) => {
    await choose(page, 'Aktionen für die Liste', 'Auswählen');
    for (const t of texts) await page.getByRole('checkbox', { name: `„${t}“ auswählen` }).tap();
  };
  const arrow = page.getByRole('button', { name: 'Zurück' });
  for (const back of [() => arrow.tap(), () => page.evaluate(() => history.back())]) {
    await start('Brot', 'Eier');
    await expect(checked(page)).toHaveCount(2);
    await back();
    await expect(field(page)).toHaveCount(1);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/shopping\/.+/);
    await back();
    await expect(page).toHaveURL(/\/shopping$/);
    await page.getByRole('link', { name: /offen/ }).tap();
    // Nothing chosen: at once.
    await start();
    await back();
    await expect(page).toHaveURL(/\/shopping$/);
    // The overview behaves alike.
    await choose(page, 'Aktionen für Einkaufslisten', 'Auswählen');
    await page.getByRole('listitem').first().tap();
    await expect(checked(page)).toHaveCount(1);
    await back();
    await expect(checked(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/shopping$/);
    await page.getByRole('link', { name: /offen/ }).tap();
  }
});

test('the two buttons: tick, take the ticks back, delete; the keyboard goes with the field', async ({
  page,
}) => {
  await fakeKeyboard(page);
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier', 'Hähnchenbrust, die große Packung, wenn sie im Angebot ist']);
  await touch(page, field(page));
  await field(page).fill('noch offen');
  await expectOnKeyboard(page, 335.67);
  await watchFrames(page);
  const { f, x, y } = await lift(page, row(page, 'Milch'), false);
  await expect(checked(page)).toHaveCount(1);
  await f.up(x, y);
  await expectNoKeyboard(page);
  await expectHeadStill(page);
  // The list has more room now and may have come down under the finger: the row it held is the chosen one.
  await expect(row(page, 'Milch').getByRole('checkbox')).toBeChecked();
  await page.waitForTimeout(400);
  // Anywhere on the row.
  const long = (await row(page, 'Hähnchenbrust').boundingBox())!;
  await page.touchscreen.tap(long.x + long.width - 20, long.y + long.height / 2);
  await expect(checked(page)).toHaveCount(2);
  expect(await smallTargets(page, '[data-page-footer]')).toEqual([]);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Abhaken').tap();
  await expect(circle(page, 'Milch')).toBeChecked();
  // The draft is back, the keyboard is not.
  await expect(field(page)).toHaveValue('noch offen');
  await expectNoKeyboard(page);

  // The name in the head brings the keyboard, the X takes it away, the draft waits meanwhile.
  await watchFrames(page);
  await touch(page, listName(page, 'Neue Liste'));
  expect(await focusInTap(page)).toBe('TEXTAREA');
  await expectOnKeyboard(page, 335.67);
  await shot(page, 'renaming');
  await field(page).fill('Samstag');
  await touch(page, page.getByRole('button', { name: 'Speichern' }));
  await expectNoKeyboard(page);
  await expectHeadStill(page);
  await expect(listName(page, 'Samstag')).toBeVisible();
  await expect(field(page)).toHaveValue('noch offen');

  await choose(page, 'Aktionen für die Liste', 'Auswählen');
  await row(page, 'Milch').tap();
  await button('Haken entfernen').tap();
  await expect(circle(page, 'Milch')).not.toBeChecked();
  await choose(page, 'Aktionen für die Liste', 'Auswählen');
  await row(page, 'Brot').tap();
  await row(page, 'Eier').tap();
  await button('Löschen').tap();
  await expect(circle(page, 'Brot')).toHaveCount(0);
  await expectDone(page, '2 Einträge gelöscht');
});

test('holding chooses and moving on drags: the choice this press began is gone, one from before goes along', async ({
  page,
}) => {
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier', 'Reis']);
  const { f, x, y } = await lift(page, row(page, 'Brot'), false);
  await expect(checked(page)).toHaveCount(1);
  const to = { x, y: (await middle(row(page, 'Eier'))).y };
  await glide(page, f, { x, y }, to);
  await expect(preview(page)).toBeVisible();
  await expect(checked(page)).toHaveCount(0);
  await expect(field(page)).toHaveCount(1);
  await f.up(to.x, to.y);
  await expectOrder(page, ['Milch', 'Eier', 'Brot', 'Reis']);
  await expect(checked(page)).toHaveCount(0);
  // Pressed while another one is chosen it joins and both go.
  await choose(page, 'Aktionen für die Liste', 'Auswählen');
  await row(page, 'Milch').tap();
  await drag(page, row(page, 'Brot'), async () => ({ x, y: (await middle(row(page, 'Reis'))).y + 8 }));
  await expectOrder(page, ['Eier', 'Reis', 'Milch', 'Brot']);
});

for (const theme of ['light', 'dark'])
  test(`${theme}: whatever stands first starts right under the head: rows, a group, a closed one, "Erledigt"`, async ({
    page,
  }) => {
    await page.context().addInitScript((theme) => localStorage.setItem('ft.theme', theme), theme);
    await register(page);
    await newList(page, ['Brot', 'Milch']);
    const under = () =>
      page.evaluate(() => {
        const first = document.querySelector('main [data-list-head], main [data-flush-list]')!;
        const head = document.querySelector('[data-page-head]')!;
        return first.getBoundingClientRect().top - head.getBoundingClientRect().bottom;
      });
    expect(await under()).toBeCloseTo(0, 0);
    await group(page, 'Sonstiges', ['Brot', 'Milch']);
    expect(await under()).toBeCloseTo(0, 0);
    await circle(page, 'Brot').tap();
    await expect(circle(page, 'Brot')).toBeChecked();
    await shot(page, `group-first-${theme}`);
    expect(await doubleLines(page)).toEqual([]);
    await page.getByRole('button', { name: 'Aktionen für die Liste' }).tap();
    await expect(page.getByRole('menuitem', { name: 'Auswählen', exact: true })).toBeVisible();
    await shot(page, `list-menu-${theme}`);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Sonstiges', exact: true }).tap({ position: { x: 240, y: 26 } });
    await expect(row(page, 'Milch')).toHaveCount(0);
    expect(await under()).toBeCloseTo(0, 0);
    await page
      .getByRole('button', { name: 'Sonstiges, 1', exact: true })
      .tap({ position: { x: 240, y: 26 } });
    await circle(page, 'Milch').tap();
    await expect(circle(page, 'Milch')).toBeChecked();
    await choose(page, 'Aktionen für die Liste', 'Abgehakte ausblenden');
    await expect(page.getByRole('heading', { name: 'Erledigt' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sonstiges' })).toHaveCount(0);
    expect(await under()).toBeCloseTo(0, 0);
    await shot(page, `done-first-${theme}`);
  });
