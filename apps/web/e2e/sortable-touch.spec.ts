import { expect, test, type Locator, type Page } from '@playwright/test';
import { finger, type Finger } from './finger';
import { animationsDone, smallTargets } from './tapTargets';

/**
 * Dragging in a list with groups and its photos with a finger (`SortableList`, `PhotoThumbs`, `PhotoViewerOverlay`; page
 * `/design/composer`), in both engines: dragging, holding, swiping and scrolling do not get in each other's way.
 */

test.describe.configure({ mode: 'parallel', timeout: 90_000 });

async function openPage(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`sortable-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
  await page.goto('/design/composer');
  await expect(page.getByRole('heading', { name: 'Beispielliste' })).toBeVisible();
  // The pictures are drawn.
  await expect(row(page, 'e4').locator('img')).toHaveCount(1);
}

const row = (page: Page, id: string) => page.locator(`[data-entry="${id}"]`);
const preview = (page: Page) => page.locator('[data-drag-preview]');
const photo = (page: Page, key: string) => page.locator(`[data-photo="${key}"]`);
const checked = (page: Page) => page.getByRole('checkbox', { checked: true, name: /auswählen$/ });
const toast = (page: Page, text: string) => page.getByText(text, { exact: true });

/** The ids of entries and heads from top to bottom, as they stand on the screen. */
const orderOf = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-entry]')]
      .map((el) => ({ id: el.dataset.entry!, top: el.getBoundingClientRect().top }))
      .sort((a, b) => a.top - b.top)
      .map((r) => r.id),
  );

async function middle(target: Locator) {
  const b = (await target.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, top: b.y, bottom: b.y + b.height };
}

/** The row in the middle of the screen, then a finger on it (left, on the text) that rests until it lifts. */
async function lift(
  page: Page,
  target: Locator,
  scroll = true,
): Promise<{ f: Finger; x: number; y: number }> {
  if (scroll) await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(100);
  const box = (await target.boundingBox())!;
  const at = { x: box.x + Math.min(100, box.width / 2), y: box.y + Math.min(28, box.height / 2) };
  const f = await finger(page);
  await f.down(at.x, at.y);
  // A resting finger still trembles.
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(50);
    await f.move(at.x + (i % 2), at.y + (i % 3) * 0.6);
  }
  await expect(preview(page)).toBeVisible();
  return { f, ...at };
}

async function glide(page: Page, f: Finger, from: { x: number; y: number }, to: { x: number; y: number }) {
  for (let i = 1; i <= 10; i++) {
    await f.move(from.x + ((to.x - from.x) * i) / 10, from.y + ((to.y - from.y) * i) / 10);
    await page.waitForTimeout(16);
  }
  // The rows have made room.
  await page.waitForTimeout(250);
}

/** Lifts `target`, drags it to where `to` says and lets go. */
async function drag(
  page: Page,
  target: Locator,
  to: () => Promise<{ x: number; y: number }>,
  during?: () => Promise<void>,
) {
  const { f, x, y } = await lift(page, target);
  const end = await to();
  await glide(page, f, { x, y }, end);
  await during?.();
  await f.up(end.x, end.y);
  await expect(preview(page)).toHaveCount(0);
}

/** No trace of a drag: nothing lifted, pale, framed, shifted or chosen. */
async function expectNothingLeft(page: Page) {
  await expect(preview(page)).toHaveCount(0);
  await expect(page.locator('[data-dragging], [data-drag-place], [data-photo-lifted]')).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          [...document.querySelectorAll<HTMLElement>('[data-entry]')].filter((el) => el.style.transform)
            .length,
      ),
    )
    .toBe(0);
}

test('scrolling and swiping never lift a row, a tap still opens it', async ({ page }) => {
  await openPage(page);
  const target = row(page, 'e8');
  await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const at = await middle(target);
  const before = await orderOf(page);
  const f = await finger(page);
  await f.down(100, at.y);
  for (let i = 1; i <= 20; i++) {
    await f.move(100, at.y - i * 12);
    // Longer than the long press in all: the finger was on its way before.
    await page.waitForTimeout(25);
    if (i % 5 === 0) await expect(preview(page)).toHaveCount(0);
  }
  await f.up(100, at.y - 240);
  if (test.info().project.name.startsWith('chromium'))
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(150);
  await expectNothingLeft(page);
  expect(await orderOf(page)).toEqual(before);

  await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  const again = await middle(target);
  await f.down(300, again.y);
  for (let dx = 8; dx <= 160; dx += 8) {
    await f.move(300 - dx, again.y);
    await page.waitForTimeout(25);
  }
  await f.up(140, again.y);
  await expect(page.getByRole('button', { name: '„Eintrag 8“ löschen' })).toHaveAttribute('tabindex', '0');
  await expectNothingLeft(page);
  await page.getByRole('heading', { name: 'Eingabefeld' }).tap();

  await page.getByRole('button', { name: '„Eintrag 9“ ändern' }).tap();
  await expect(page.getByRole('textbox')).toHaveValue('Eintrag 9');
  await expect(checked(page)).toHaveCount(0);
});

test('a press that rests and lets go selects, the next one adds', async ({ page }) => {
  await openPage(page);
  for (const [id, count] of [
    ['e2', 1],
    ['e5', 2],
    ['e2', 1],
  ] as const) {
    const { f, x, y } = await lift(page, row(page, id));
    await f.up(x, y);
    await expectNothingLeft(page);
    await expect(checked(page)).toHaveCount(count);
    // No late click of the release undoes it.
    await page.waitForTimeout(400);
    await expect(checked(page)).toHaveCount(count);
  }
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('a row goes between rows, into and out of groups, open and closed', async ({ page }) => {
  await openPage(page);
  const onto = (id: string) => async () => ({ ...(await middle(row(page, id))), x: 100 });
  await drag(page, row(page, 'e10'), onto('e12'), async () => {
    await expect(row(page, 'e10')).toHaveAttribute('data-drag-place', 'true');
    // The other rows have made room already.
    expect((await orderOf(page)).slice(9, 13)).toEqual(['e11', 'e12', 'e10', 'g1']);
    await page.screenshot({ path: test.info().outputPath('row.png') });
  });
  await expect(toast(page, 'Reihenfolge geändert')).toBeVisible();
  expect((await orderOf(page)).slice(9, 13)).toEqual(['e11', 'e12', 'e10', 'g1']);
  await page.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect.poll(async () => (await orderOf(page)).slice(9, 13)).toEqual(['e10', 'e11', 'e12', 'g1']);

  // Onto the open head from above: first in the group. From below: out of it again.
  await drag(page, row(page, 'e12'), onto('g1'));
  await expect(toast(page, 'Zu Kühlregal verschoben')).toBeVisible();
  expect((await orderOf(page)).slice(10, 14)).toEqual(['e11', 'g1', 'e12', 'e13']);
  await drag(page, row(page, 'e12'), onto('g1'));
  await expect(toast(page, 'Aus der Gruppe genommen')).toBeVisible();
  expect((await orderOf(page)).slice(10, 14)).toEqual(['e11', 'e12', 'g1', 'e13']);

  // Closed: the head gets the frame, nothing makes room, the row vanishes into the group.
  await row(page, 'g1')
    .getByRole('button', { name: 'Kühlregal', exact: true })
    .tap({ position: { x: 250, y: 25 } });
  await expect(row(page, 'e13')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Kühlregal, 14' })).toBeAttached();
  await drag(page, row(page, 'e11'), onto('g1'), async () => {
    await page.screenshot({ path: test.info().outputPath('into.png') });
    const frame = await row(page, 'g1').evaluate(
      (el) => getComputedStyle(el.closest('.border-b')!.parentElement!.parentElement!, '::after').boxShadow,
    );
    expect(frame).toContain('inset');
  });
  await expect(page.getByRole('button', { name: 'Kühlregal, 15' })).toBeAttached();
  await expect(row(page, 'e11')).toHaveCount(0);
  await page.getByRole('button', { name: 'Kühlregal, 15' }).tap({ position: { x: 250, y: 25 } });
  await expect(row(page, 'e11')).toHaveCount(1);
  const order = await orderOf(page);
  expect(order.indexOf('e11')).toBe(order.indexOf('g2') - 1);
  await expectNothingLeft(page);
});

test('a group takes its rows along, several chosen rows go together', async ({ page }) => {
  await openPage(page);
  // A screen that shows a whole group.
  await page.setViewportSize({ width: 390, height: 1500 });
  await page.getByRole('button', { name: 'Aktionen für Kühlregal' }).evaluate((el) => el.scrollIntoView());
  const start = await orderOf(page);
  const g1 = start.slice(start.indexOf('g1'), start.indexOf('g2'));
  const g2 = start.slice(start.indexOf('g2'), start.indexOf('g2') + 12);
  await drag(
    page,
    row(page, 'g2'),
    async () => {
      const [a, b] = [await middle(row(page, 'g1')), await middle(row(page, 'e26'))];
      return { x: 100, y: Math.max((a.top + b.bottom) / 2 - 40, 80) };
    },
    async () => {
      await page.screenshot({ path: test.info().outputPath('group.png') });
    },
  );
  await expect(toast(page, 'Reihenfolge geändert')).toBeVisible();
  const after = await orderOf(page);
  expect(after.slice(12, 12 + g2.length)).toEqual(g2);
  expect(after.slice(12 + g2.length, 12 + g2.length + g1.length)).toEqual(g1);

  for (const id of ['e1', 'e3', 'e6']) {
    const { f, x, y } = await lift(page, row(page, id));
    await f.up(x, y);
  }
  await expect(checked(page)).toHaveCount(3);
  await drag(
    page,
    row(page, 'e3'),
    async () => ({ ...(await middle(row(page, 'e9'))), x: 100 }),
    async () => {
      await expect(preview(page)).toContainText('3');
      await expect(page.locator('[data-drag-place]')).toHaveCount(3);
      await page.screenshot({ path: test.info().outputPath('several.png') });
    },
  );
  await expect(checked(page)).toHaveCount(0);
  expect((await orderOf(page)).slice(0, 10)).toEqual([
    'e2',
    'e4',
    'e5',
    'e7',
    'e8',
    'e9',
    'e1',
    'e3',
    'e6',
    'e10',
  ]);
});

test('near the edge the list scrolls, a cancelled touch leaves nothing behind', async ({ page }) => {
  await openPage(page);
  const before = await orderOf(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  const { f, x, y } = await lift(page, row(page, 'e2'), false);
  const bottom = page.viewportSize()!.height - 90;
  await glide(page, f, { x, y }, { x, y: bottom });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await expect(preview(page)).toBeVisible();
  await f.cancel(x, bottom);
  await expectNothingLeft(page);
  const still = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.scrollY)).toBe(still);
  expect(await orderOf(page)).toEqual(before);
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toHaveCount(0);
  await expect(checked(page)).toHaveCount(0);

  // Scrolled and dropped: it lands where the finger is.
  await page.evaluate(() => window.scrollTo(0, 0));
  const second = await lift(page, row(page, 'e2'), false);
  await glide(page, second.f, second, { x, y: bottom });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await glide(page, second.f, { x, y: bottom }, { x, y: 330 });
  await second.f.up(x, 330);
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeVisible();
  const box = await middle(row(page, 'e2'));
  expect(box.top - 60).toBeLessThan(330);
  expect(box.bottom + 60).toBeGreaterThan(330);
  // And the next tap is a tap.
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: '„Eintrag 2“ ändern' }).tap();
  await expect(page.getByRole('textbox')).toHaveValue('Eintrag 2');
});

const unfold = async (page: Page) => {
  await row(page, 'e4').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.getByRole('button', { name: '3 Fotos von „Eintrag 4“' }).tap();
  await expect(photo(page, 'p1')).toBeVisible();
};

test('a photo goes onto another entry only, elsewhere it returns; holding chooses it', async ({ page }) => {
  await openPage(page);
  // The head of the first group stands on the screen as well, away from the edge that scrolls.
  await page.setViewportSize({ width: 390, height: 1800 });
  await unfold(page);
  await page.screenshot({ path: test.info().outputPath('unfolded.png') });
  const rows = await orderOf(page);
  await drag(
    page,
    photo(page, 'p1'),
    async () => ({ ...(await middle(row(page, 'e6'))), x: 200 }),
    async () => {
      // Only the frame: no row makes room.
      expect(
        await page
          .locator('[data-entry]')
          .evaluateAll((all) => all.filter((el) => (el as HTMLElement).style.transform).length),
      ).toBe(0);
      expect(await row(page, 'e6').evaluate((el) => getComputedStyle(el, '::after').boxShadow)).toContain(
        'inset',
      );
      await page.screenshot({ path: test.info().outputPath('photo.png') });
    },
  );
  await expect(toast(page, 'Foto verschoben')).toBeVisible();
  await expect(page.getByRole('button', { name: '2 Fotos von „Eintrag 6“' })).toBeVisible();
  await expect(page.getByRole('button', { name: '2 Fotos von „Eintrag 4“' })).toBeVisible();
  expect(await orderOf(page)).toEqual(rows);
  await page.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(page.getByRole('button', { name: '3 Fotos von „Eintrag 4“' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toHaveCount(0);

  // Its own entry and the head of a group take none.
  for (const target of ['e4', 'g1']) {
    await drag(page, photo(page, 'p2'), async () => {
      const b = await middle(row(page, target));
      return { x: 200, y: target === 'e4' ? b.top + 10 : b.y };
    });
    await expectNothingLeft(page);
  }
  // Onto the page's foot: nothing behind it takes it either.
  await drag(page, photo(page, 'p2'), async () => ({ x: 200, y: page.viewportSize()!.height - 20 }));
  await expectNothingLeft(page);
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '3 Fotos von „Eintrag 4“' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const held = await lift(page, photo(page, 'p1'));
  await held.f.up(held.x, held.y);
  await expect(page.getByRole('button', { name: 'Foto 1 auswählen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Foto 3 auswählen' }).tap();
  await expect(page.getByRole('button', { name: 'Foto 3 auswählen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await smallTargets(page, 'main')).toEqual([]);
  await drag(
    page,
    photo(page, 'p3'),
    async () => ({ ...(await middle(row(page, 'e2'))), x: 200 }),
    async () => {
      await expect(preview(page).getByRole('img', { name: '2 Fotos', includeHidden: true })).toBeVisible();
      await page.screenshot({ path: test.info().outputPath('photos.png') });
    },
  );
  await expect(toast(page, '2 Fotos verschoben')).toBeVisible();
  await expect(page.getByRole('button', { name: '2 Fotos von „Eintrag 2“' })).toBeVisible();
  // One is left: no number any more.
  await expect(page.getByRole('button', { name: 'Foto von „Eintrag 4“', exact: true })).toBeVisible();
});

test('the big view: arrows, swiping, the menu, and a tap closes it', async ({ page }) => {
  await openPage(page);
  await unfold(page);
  const view = page.getByRole('dialog', { name: 'Eintrag 4' });
  const thumb = page.getByRole('button', { name: 'Foto 1 groß anzeigen' });
  await thumb.tap();
  await expect(view).toBeVisible();
  await expect(view.getByRole('status')).toHaveText('1 von 3');
  await expect(view.getByRole('button', { name: 'Vorheriges Foto' })).toHaveCount(0);
  await view.getByRole('button', { name: 'Nächstes Foto' }).tap();
  await expect(view.getByRole('status')).toHaveText('2 von 3');
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('big.png') });

  const chromium = test.info().project.name.startsWith('chromium');
  /** A finger in Chromium; the mouse in WebKit, whose real pointer events the view gets as well. */
  const swipe = async (dx: number, cancel = false) => {
    const f = chromium ? await finger(page) : null;
    const [x, y] = [195, 200];
    if (f) await f.down(x, y);
    else {
      await page.mouse.move(x, y);
      await page.mouse.down();
    }
    for (let i = 1; i <= 8; i++) {
      if (f) await f.move(x + (dx * i) / 8, y + i);
      else await page.mouse.move(x + (dx * i) / 8, y + i);
      await page.waitForTimeout(16);
    }
    if (f) await (cancel ? f.cancel(x + dx, y + 8) : f.up(x + dx, y + 8));
    else await page.mouse.up();
    await page.waitForTimeout(350);
  };
  await swipe(-120);
  await expect(view.getByRole('status')).toHaveText('3 von 3');
  // Nothing follows the last one, and a short pull goes nowhere: the view stays open.
  await swipe(-120);
  await swipe(25);
  await expect(view.getByRole('status')).toHaveText('3 von 3');
  if (chromium) {
    await swipe(120, true);
    await expect(view.getByRole('status')).toHaveText('3 von 3');
  }
  await swipe(120);
  await expect(view.getByRole('status')).toHaveText('2 von 3');
  const shown = view.getByRole('img', { name: 'Foto 2' });
  expect((await middle(shown)).x).toBeCloseTo(page.viewportSize()!.width / 2, 0);

  // A tap beside the open menu closes the menu only.
  await view.getByRole('button', { name: 'Aktionen für das Foto' }).tap();
  await expect(page.getByRole('menuitem', { name: 'Foto löschen' })).toBeVisible();
  await animationsDone(page, '[role=menu]');
  await page.screenshot({ path: test.info().outputPath('big-menu.png') });
  await page.touchscreen.tap(195, 500);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(view).toBeVisible();
  await page.waitForTimeout(300);

  await view.getByRole('button', { name: 'Aktionen für das Foto' }).tap();
  await page.getByRole('menuitem', { name: 'Foto löschen' }).tap();
  await expect(toast(page, 'Foto gelöscht')).toBeVisible();
  await expect(view.getByRole('status')).toHaveText('2 von 2');
  await page.getByRole('button', { name: 'Rückgängig' }).tap();
  await expect(view.getByRole('status')).toHaveText('3 von 3');

  await page.waitForTimeout(300);
  await page.touchscreen.tap(195, 260);
  await expect(view).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Fotos von „Eintrag 4“' })).toBeVisible();

  // The keys, and Escape.
  await thumb.tap();
  await page.keyboard.press('ArrowRight');
  await expect(view.getByRole('status')).toHaveText('2 von 3');
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
});
