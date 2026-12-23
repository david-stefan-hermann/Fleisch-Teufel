import { expect, test, type Locator, type Page } from '@playwright/test';
import { drag, lift, middle } from './finger';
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
  expectOrder,
  field,
  group,
  newList,
  orderOf,
  register,
  row,
  secondDevice,
  send,
  shot,
  toast,
  toasts,
} from './shoppingPage';
import { animationsDone, smallTargets } from './tapTargets';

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
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue('');
  }
  await field(page).pressSequentially('Eier');
  await page.getByRole('button', { name: 'Eintrag anlegen' }).tap();
  await expect(field(page)).toBeFocused();
  await field(page).fill(
    'Quark\n\nHähnchenbrust, die große Packung, wenn sie im Angebot ist, sonst zwei kleine\nReis',
  );
  await shot(page, 'field-lines');
  await send(page);
  await expect(toast(page, '3 Einträge hinzugefügt')).toBeVisible();
  const chicken = 'Hähnchenbrust, die große Packung, wenn sie im Angebot ist, sonst zwei kleine';
  await expectOrder(page, ['Brot', 'Milch 3,5 %', 'Eier', 'Quark', chicken, 'Reis']);

  await entry(page, 'Neue Liste').tap();
  await expect(field(page)).toHaveValue('');
  await field(page).fill('Wocheneinkauf');
  await shot(page, 'list-renamed');
  await send(page);
  await expect(page.getByRole('heading', { name: 'Wocheneinkauf' })).toBeVisible();

  await group(page, 'Kühlregal', ['Milch 3,5 %', 'Quark', chicken]);
  await expectOrder(page, ['Brot', 'Eier', 'Reis', '[Kühlregal]', 'Milch 3,5 %', 'Quark', chicken]);
  await expect(toasts(page)).toHaveCount(0, { timeout: 20_000 });
  await shot(page, 'list');
  expect(await doubleLines(page)).toEqual([]);
  expect(await smallTargets(page)).toEqual([]);

  // Ticked: it stands still, then goes to "Erledigt"; taken back it stands where it was.
  await circle(page, 'Quark').tap();
  await expect(circle(page, 'Quark')).toBeChecked();
  expect(await orderOf(page)).toEqual([
    'Brot',
    'Eier',
    'Reis',
    '[Kühlregal]',
    'Milch 3,5 %',
    'Quark',
    chicken,
  ]);
  await circle(page, 'Brot').tap();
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
  await entry(page, 'Kühlregal').tap();
  await expect(field(page)).toHaveValue('Kühlregal');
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

  await choose(page, 'Aktionen für die Liste', 'Erledigte löschen');
  await expect(toast(page, '„Brot“ gelöscht')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(circle(page, 'Brot')).toBeVisible();

  await page.getByRole('button', { name: 'Aktionen für die Liste' }).tap();
  await shot(page, 'menu');
  await page.getByRole('menuitem', { name: 'Liste löschen' }).tap();
  await expect(page).toHaveURL(/\/shopping$/);
  await expect(toast(page, '„Wocheneinkauf“ gelöscht')).toBeVisible();
  await expect(page.getByText('Noch keine Einkaufslisten')).toBeVisible();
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
  await expect(toast(page, '„Quark“ zu Kühlregal verschoben')).toBeVisible();
  await expect.poll(async () => (await orderOf(page)).indexOf('Quark')).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'Rückgängig' }).first().tap();
  await expectOrder(page, ['Brot', 'Quark', 'Reis', '[Kühlregal]', 'Milch', 'Eier']);
  await drag(page, row(page, 'Brot'), async () => ({ x: 100, y: (await middle(row(page, 'Reis'))).y }));
  await expect(toast(page, 'Reihenfolge geändert')).toBeVisible();
  await expectOrder(page, ['Quark', 'Reis', 'Brot', '[Kühlregal]', 'Milch', 'Eier']);

  // A press that lets go chooses; the field and the footer are gone.
  const held = async (target: Locator) => {
    const { f, x, y } = await lift(page, target);
    await f.up(x, y);
  };
  await held(row(page, 'Reis'));
  await expect(checked(page)).toHaveCount(1);
  await expect(field(page)).toHaveCount(0);
  await expect(page.locator('[data-page-footer]')).toHaveCount(0);
  await page.waitForTimeout(400);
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
  await expect(toast(page, '2 Einträge zu Kühlregal verschoben')).toBeVisible();
  await expect(checked(page)).toHaveCount(0);
  await expect(field(page)).toHaveCount(1);

  // The same with lists.
  for (const name of ['Baumarkt', 'Drogerie']) {
    await newList(page, ['Nägel']);
    await entry(page, 'Neue Liste').tap();
    await field(page).fill(name);
    await send(page);
    await expect(page.getByRole('heading', { name })).toBeVisible();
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
  await expect(toast(page, 'Umbenannt')).toBeVisible();
  await expect.poll(names).toEqual(['Neue Liste', 'Baumarkt Süd', 'Drogerie']);
  await page.getByRole('button', { name: 'Rückgängig' }).first().tap();
  await expect.poll(names).toEqual(['Neue Liste', 'Baumarkt', 'Drogerie']);
  expect(await doubleLines(page)).toEqual([]);
  await drag(page, row(page, 'Neue Liste'), async () => ({
    x: 100,
    y: (await middle(row(page, 'Drogerie'))).y,
  }));
  await expect(toast(page, 'Reihenfolge geändert')).toBeVisible();
  await expect.poll(names).toEqual(['Baumarkt', 'Drogerie', 'Neue Liste']);
  await held(row(page, 'Drogerie'));
  await expect(page.locator('[data-page-footer]')).toHaveCount(0);
  await expect(checked(page)).toHaveCount(1);
  await page.waitForTimeout(400);
  await row(page, 'Baumarkt').tap();
  await shot(page, 'overview-selection');
  await choose(page, 'Aktionen für die Auswahl', '2 Listen löschen');
  await expect(toast(page, '2 Listen gelöscht')).toBeVisible();
  await expect.poll(names).toEqual(['Neue Liste']);
  await page.getByRole('button', { name: 'Rückgängig' }).first().tap();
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
    await expect(field(page)).toBeFocused();
  }
  await expectOnKeyboard(page, covered);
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
  await expect(toast(page, 'Eintrag geändert, 1 hinzugefügt')).toBeVisible();
  const order = await orderOf(page);
  expect(order.indexOf('und einer dahinter')).toBe(order.indexOf('Eintrag 23, geändert') + 1);
  await page.getByRole('button', { name: 'Rückgängig' }).first().tap();
  await expect(entry(page, 'Eintrag 23')).toBeVisible();
  await expect(entry(page, 'und einer dahinter')).toHaveCount(0);
  await expectHeadStill(page);
});

test('a second tap on the arrow and a tap on the toast leave the keyboard open', async ({ page }) => {
  await fakeKeyboard(page);
  await register(page);
  await newList(page, []);
  await touch(page, field(page));
  await field(page).fill('Brot\nMilch');
  await expectOnKeyboard(page, 335.67);
  const arrow = page.getByRole('button', { name: 'Eintrag anlegen' });
  await touch(page, arrow);
  await expect(toast(page, '2 Einträge hinzugefügt')).toBeVisible();
  await expect(arrow).toBeDisabled();
  const { x, y } = await middle(arrow);
  await page.touchscreen.tap(x, y);
  await expect(field(page)).toBeFocused();
  await animationsDone(page, '[data-sonner-toaster]');
  await touch(page, page.locator('[data-sonner-toast][data-front="true"]'));
  await expect(field(page)).toBeFocused();
  await touch(page, page.getByRole('button', { name: 'Rückgängig' }));
  await expect(entry(page, 'Brot')).toHaveCount(0);
  await expect(field(page)).toBeFocused();
  await expectOnKeyboard(page, 335.67);
});

test('a tap on a control of the list while typing acts, and nothing moves', async ({ page }) => {
  await fakeKeyboard(page);
  await register(page);
  await newList(page, ['Brot', 'Milch', 'Eier', 'Reis', 'Mehl']);
  await group(page, 'Obst', ['Reis', 'Mehl']);
  await expect(toasts(page)).toHaveCount(0, { timeout: 20_000 });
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
  await touch(page, page.locator('[data-page-head] h1'));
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
  await expectOrder(page, ['Brot', '[Frühstück]', 'Eier', 'Kaffee', 'Milch']);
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
  await expectOrder(second, ['Brot', '[Frühstück]', 'Eier', 'Kaffee', 'Milch']);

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
  const name = await middle(entry(page, 'Kühlregal'));
  await page.getByRole('button', { name: 'Aktionen für die Liste' }).tap();
  await expect(page.getByRole('menu')).toBeVisible();
  // A mouse: the click after a finger is swallowed anyway.
  await page.mouse.click(60, name.y);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Bearbeiten abbrechen' })).toHaveCount(0);
  await entry(page, 'Kühlregal').tap();
  await expect(field(page)).toHaveValue('Kühlregal');
  await page.getByRole('button', { name: 'Bearbeiten abbrechen' }).tap();

  await choose(page, 'Aktionen für die Liste', 'Auswählen');
  const all = page.getByRole('button', { name: 'Kühlregal auswählen' });
  const box = (await all.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  await page.touchscreen.tap(box.x + 2, box.y - 8);
  await expect(page.getByRole('button', { name: 'Kühlregal abwählen' })).toHaveText('Keine');
  await expect(checked(page)).toHaveCount(1);
});
