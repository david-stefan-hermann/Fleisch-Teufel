import { expect, test, type Locator, type Page } from '@playwright/test';
import { drag, lift, middle } from './finger';
import { expectAtEdges, fakeKeyboard, play, slide, touch } from './keyboard';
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
    await field(page).press('Enter');
    await expect(entry(page, text)).toBeVisible();
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue('');
  }
  // The arrow: the focus stays in the field as well.
  await field(page).pressSequentially('Eier');
  await page.getByRole('button', { name: 'Eintrag anlegen' }).tap();
  await expect(field(page)).toBeFocused();
  await field(page).fill(
    'Quark\n\nHähnchenbrust, die große Packung, wenn sie im Angebot ist, sonst zwei kleine\nReis',
  );
  await shot(page, 'field-lines');
  await field(page).press('Enter');
  await expect(toast(page, '3 Einträge hinzugefügt')).toBeVisible();
  const chicken = 'Hähnchenbrust, die große Packung, wenn sie im Angebot ist, sonst zwei kleine';
  await expectOrder(page, ['Brot', 'Milch 3,5 %', 'Eier', 'Quark', chicken, 'Reis']);

  await page.getByRole('button', { name: 'Neue Liste, Name ändern' }).tap();
  await page.getByRole('dialog').getByRole('textbox').fill('Wocheneinkauf');
  await page.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).tap();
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

  // Changing: one field, the draft waits, a tap on another one saves.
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
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, 'group-dialog');
  await page.getByRole('dialog').getByRole('button', { name: 'Neue Gruppe' }).tap();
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
    await page.getByRole('button', { name: 'Neue Liste, Name ändern' }).tap();
    await page.getByRole('dialog').getByRole('textbox').fill(name);
    await page.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).tap();
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }
  await page.goto('/shopping');
  const names = async () => (await orderOf(page)).map((n) => n.replace(/\d.*$/, ''));
  await expect.poll(names).toEqual(['Neue Liste', 'Baumarkt', 'Drogerie']);
  await shot(page, 'overview');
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

test('the keyboard: head and field stand, the entry in work stays in sight', async ({ page }) => {
  await fakeKeyboard(page);
  await register(page);
  const texts = Array.from({ length: 20 }, (_, i) => `Eintrag ${i + 1}`);
  await newList(page, texts);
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
  const focusInTap = () => page.evaluate(() => (window as unknown as { __focusInTap: string }).__focusInTap);
  const closed = { covered: 0, offsetTop: 0 };
  const open = { covered: 335.67, offsetTop: 120 };

  await touch(page, field(page));
  expectAtEdges(await play(page, slide(closed, open)), 'opening');
  for (let i = 21; i <= 24; i++) {
    await field(page).pressSequentially(`Eintrag ${i}`);
    await field(page).press('Enter');
    await inSight(row(page, `Eintrag ${i}`));
    await expect(field(page)).toBeFocused();
  }
  expectAtEdges(await play(page, [open]), 'typing');
  await field(page).evaluate((el) => (el as HTMLElement).blur());
  expectAtEdges(await play(page, slide(open, closed)), 'closing');

  // A tap on an entry focuses inside the touch, or iOS leaves the keyboard closed.
  await touch(page, entry(page, 'Eintrag 23'));
  expect(await focusInTap()).toBe('TEXTAREA');
  expectAtEdges(await play(page, slide(closed, open)), 'opening for an entry');
  await inSight(row(page, 'Eintrag 23'));
  // The toast about the entry before never lies on the one in the field.
  await field(page).fill('Eintrag 23, geändert');
  await touch(page, entry(page, 'Eintrag 22'));
  expect(await focusInTap()).toBe('TEXTAREA');
  await expect(field(page)).toHaveValue('Eintrag 22');
  await expect(toast(page, 'Eintrag geändert')).toBeVisible();
  await animationsDone(page);
  await expect
    .poll(async () => {
      const front = await toasts(page).and(page.locator('[data-front="true"]')).boundingBox();
      return front!.y - (await middle(row(page, 'Eintrag 22'))).bottom;
    })
    .toBeGreaterThan(0);
  await shot(page, 'keyboard');
  await touch(page, page.getByRole('button', { name: 'Bearbeiten abbrechen' }));
  await expect(field(page)).toBeFocused();
  await field(page).evaluate((el) => (el as HTMLElement).blur());
  await play(page, slide(open, closed));

  // The name of a new group: the field appears and has the focus in the same tap.
  await choose(page, 'Aktionen für die Liste', 'Auswählen');
  // In the middle of the screen: toasts lie on the last rows.
  await row(page, 'Eintrag 12').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await touch(page, page.getByRole('checkbox', { name: '„Eintrag 12“ auswählen' }));
  await choose(page, 'Aktionen für die Auswahl', 'Gruppieren');
  await animationsDone(page);
  await touch(page, page.getByRole('dialog').getByRole('button', { name: 'Neue Gruppe' }));
  expect(await focusInTap()).toBe('TEXTAREA');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(field(page)).toBeFocused();
  await field(page).pressSequentially('Obst');
  await touch(page, page.getByRole('button', { name: 'Speichern' }));
  await expect(entry(page, 'Obst')).toBeVisible();
  await expect(field(page)).toBeFocused();
  await inSight(row(page, 'Obst'));
});

test('the assistant never lies on a circle', async ({ page }) => {
  // The figure is off without a server that has it: only the marks it keeps free are checked.
  await register(page);
  await newList(page, ['Brot', 'Milch']);
  await expect(page.locator('main [role="checkbox"][data-ai-avoid]')).toHaveCount(2);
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
  await field(page).press('Enter');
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
  await field(page).press('Enter');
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

test('the head of a group: "Alle" has room for a finger, an open menu covers the name', async ({ page }) => {
  await register(page);
  await newList(page, ['Brot', 'Milch']);
  await group(page, 'Kühlregal', ['Milch']);
  const name = await middle(entry(page, 'Kühlregal'));
  await page.getByRole('button', { name: 'Aktionen für die Liste' }).tap();
  await expect(page.getByRole('menu')).toBeVisible();
  // A mouse: the click after a finger is swallowed anyway.
  await page.mouse.click(name.x, name.y);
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
