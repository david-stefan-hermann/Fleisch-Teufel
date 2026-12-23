import { expect, test, type Locator, type Page } from '@playwright/test';
import { drag, lift, middle } from './finger';
import { expectAtEdges, fakeKeyboard, play, slide, touch } from './keyboard';
import { animationsDone, smallTargets } from './tapTargets';

/**
 * Shopping lists (`/shopping`, `/shopping/$listId`) with a finger, in both engines: the way through a purchase, the one
 * field under the iOS keyboard, the same gestures on lists and entries, without a network, and on two devices.
 */

test.describe.configure({ mode: 'parallel', timeout: 120_000 });

const PASSWORD = 'e2e-password-123';

async function register(page: Page): Promise<string> {
  const email = `shopping-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
  return email;
}

const field = (page: Page) => page.getByRole('textbox');
const entry = (page: Page, text: string) =>
  page.getByRole('button', { name: `„${text}“ ändern`, exact: true });
const row = (page: Page, text: string) => page.locator('[data-entry]').filter({ hasText: text });
const circle = (page: Page, text: string) => page.getByRole('checkbox', { name: `„${text}“ erledigt` });
const checked = (page: Page) => page.getByRole('checkbox', { checked: true, name: /auswählen$/ });
const toast = (page: Page, text: string) => page.getByText(text, { exact: true });
const toasts = (page: Page) => page.locator('[data-sonner-toast]');

/** Entries and group heads (as `[Name]`) from top to bottom. */
const orderOf = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-entry]')]
      .map((el) => {
        const name = (el.querySelector('h2, a, button[aria-label$="ändern"]') ?? el).textContent.trim();
        return { name: el.querySelector('h2') ? `[${name}]` : name, top: el.getBoundingClientRect().top };
      })
      .sort((a, b) => a.top - b.top)
      .map((r) => r.name),
  );
const expectOrder = (page: Page, order: string[]) => expect.poll(() => orderOf(page)).toEqual(order);

async function newList(page: Page, texts: string[]) {
  await page.goto('/shopping');
  await page.getByRole('button', { name: 'Neue Liste' }).tap();
  await expect(page.getByText('Noch keine Einträge')).toBeVisible();
  if (texts.length === 0) return;
  await field(page).fill(texts.join('\n'));
  await field(page).press('Enter');
  await expect(entry(page, texts.at(-1)!)).toBeVisible();
}

async function choose(page: Page, menu: string, item: string) {
  await page.getByRole('button', { name: menu, exact: true }).tap();
  await page.getByRole('menuitem', { name: item, exact: true }).tap();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

async function group(page: Page, name: string, texts: string[]) {
  await choose(page, 'Aktionen für die Liste', 'Auswählen');
  for (const t of texts) await page.getByRole('checkbox', { name: `„${t}“ auswählen` }).tap();
  await choose(page, 'Aktionen für die Auswahl', 'Gruppieren');
  await page.getByRole('dialog').getByRole('button', { name: 'Neue Gruppe' }).tap();
  await expect(field(page)).toBeFocused();
  await field(page).fill(name);
  await field(page).press('Enter');
  await expect(entry(page, name)).toBeVisible();
}

/** Drawn lines of the page less than 12 px apart, with their distance (the two of a box around a control do not count). */
const doubleLines = (page: Page) =>
  page.evaluate(() => {
    const lines: number[] = [];
    const seen = (y: number) => y >= 0 && y <= innerHeight;
    for (const el of document.querySelectorAll<HTMLElement>(
      '[data-page-head], [data-page-footer], main *:not(button, button *)',
    )) {
      const r = el.getBoundingClientRect();
      if (r.width < innerWidth * 0.9 || r.height === 0) continue;
      const s = getComputedStyle(el);
      if (parseFloat(s.borderTopWidth) > 0 && seen(r.top)) lines.push(r.top);
      if (parseFloat(s.borderBottomWidth) > 0 && seen(r.bottom)) lines.push(r.bottom - 1);
    }
    lines.sort((a, b) => a - b);
    const [head, foot] = ['[data-page-head]', '[data-page-footer]'].map((q) =>
      document.querySelector(q)?.getBoundingClientRect(),
    );
    // What scrolled under the head or the footer is behind them.
    const visible = lines.filter((y) => y >= (head?.bottom ?? 0) - 1.5 && y <= (foot?.top ?? 1e6) + 1.5);
    return visible.flatMap((y, i) => {
      const gap = i ? y - visible[i - 1]! : 0;
      return gap > 1.5 && gap < 12 ? [`${gap.toFixed(1)} px at ${y.toFixed(1)}`] : [];
    });
  });

async function shot(page: Page, name: string) {
  await animationsDone(page);
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
}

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

  const use = test.info().project.use;
  const other = await browser.newContext({
    baseURL: use.baseURL,
    viewport: use.viewport,
    userAgent: use.userAgent,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
    locale: use.locale,
  });
  await other.addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  const second = await other.newPage();
  await second.goto('/login');
  await second.getByLabel('E-Mail').fill(email);
  await second.getByLabel('Passwort').fill(PASSWORD);
  await second.getByRole('button', { name: 'Anmelden' }).click();
  await expect(second).not.toHaveURL(/login/);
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
  await other.close();
});
