import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectAtEdges, fakeKeyboard, play, slide, touch, type KeyboardFrame } from './keyboard';
import { animationsDone } from './tapTargets';

/**
 * The entry field and the iOS keyboard (`EntryComposer` in `Page followKeyboard`, page `/design/composer`), both
 * engines, three iPhone sizes: in every frame of every movement head and field stand at the edges of what is visible.
 */

// Three rounds of drawing in software WebKit take most of a minute next to other browsers.
test.describe.configure({ mode: 'parallel', timeout: 120_000 });

const PHONES = [
  { width: 375, height: 667, safeTop: 20, safeBottom: 0, keyboard: 260.33 },
  { width: 390, height: 844, safeTop: 47, safeBottom: 34, keyboard: 335.67 },
  { width: 430, height: 932, safeTop: 59, safeBottom: 34, keyboard: 345.5 },
] as const;
type Phone = (typeof PHONES)[number];

/** Longer than `KEYBOARD_SETTLE_MS` (500). */
const SETTLED_MS = 700;

const CLOSED: KeyboardFrame = { covered: 0, offsetTop: 0 };

async function openPage(page: Page, phone: Phone) {
  await fakeKeyboard(page);
  await page.context().addInitScript(({ safeTop, safeBottom }) => {
    localStorage.setItem('ft.installHintDismissed', '1');
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.setProperty('--safe-top', `${safeTop}px`);
      document.documentElement.style.setProperty('--safe-bottom', `${safeBottom}px`);
    });
  }, phone);
  await page.setViewportSize({ width: phone.width, height: phone.height });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`composer-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel('Geburtsdatum')).toBeVisible();
  await page.goto('/design/composer');
  await expect(page.getByRole('heading', { name: 'Beispielliste' })).toBeVisible();
}

const field = (page: Page) => page.getByRole('textbox');
const text = (page: Page, name: string) =>
  page.getByRole('button', { name: `„${name}“ ändern`, exact: true });
const row = (page: Page, id: string) => page.locator(`[data-entry="${id}"]`);

/** Taps the field and lets the keyboard slide in; returns its open state. */
async function openKeyboard(page: Page, phone: Phone, shift = 0): Promise<KeyboardFrame> {
  await touch(page, field(page));
  await expect(field(page)).toBeFocused();
  const open = { covered: phone.keyboard, offsetTop: phone.keyboard * shift };
  expectAtEdges(await play(page, slide(CLOSED, open)), 'opening');
  return open;
}

/** The page scrolls in the next frames after the keyboard or the field moved: the row stands between head and field. */
async function expectBetweenBars(page: Page, target: Locator) {
  await expect
    .poll(() =>
      target.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const head = document.querySelector('[data-page-head]')!.getBoundingClientRect();
        const foot = document.querySelector('[data-page-footer]')!.getBoundingClientRect();
        return r.top >= head.bottom - 1 && r.bottom <= foot.top + 1.5;
      }),
    )
    .toBe(true);
}

/** Wholly inside what the person sees, and not under the field. */
async function expectInSight(page: Page, target: Locator) {
  await expect
    .poll(() =>
      target.evaluate((el) => {
        const vv = window.visualViewport!;
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.top >= vv.offsetTop - 1 && r.bottom <= vv.offsetTop + vv.height + 1;
      }),
    )
    .toBe(true);
}

for (const phone of PHONES) {
  const size = `${phone.width} x ${phone.height}`;

  for (const [name, shift] of [
    ['without a shift', 0],
    ['with half of the shift', 0.5],
    ['with the full shift', 1],
  ] as const)
    for (const [place, scroll] of [
      ['at the top', 0],
      ['scrolled', 700.5],
      ['at the end', 1e6],
    ] as const)
      test(`${size}: the keyboard opens and closes ${name}, the page ${place}`, async ({ page }) => {
        await openPage(page, phone);
        await page.evaluate((y) => window.scrollTo(0, y), scroll);
        // Three times: nothing adds up from one to the next.
        for (let round = 1; round <= 3; round++) {
          const open = await openKeyboard(page, phone, shift);
          await expect(field(page)).toHaveCount(1);
          await field(page).evaluate((el) => (el as HTMLElement).blur());
          expectAtEdges(await play(page, slide(open, CLOSED)), `closing ${round}`);
        }
        await page.waitForTimeout(SETTLED_MS);
        expectAtEdges(await play(page, [CLOSED]), 'closed');
      });

  test(`${size}: what iOS leaves behind after closing moves nothing (WebKit 297779)`, async ({ page }) => {
    await openPage(page, phone);
    await page.evaluate(() => window.scrollTo(0, 400));
    for (const stuck of [
      { covered: 0, offsetTop: 24 },
      { covered: 24, offsetTop: 0 },
      { covered: 24, offsetTop: 24 },
    ]) {
      const open = await openKeyboard(page, phone, 0.5);
      await field(page).evaluate((el) => (el as HTMLElement).blur());
      await play(page, slide(open, stuck));
      await page.waitForTimeout(SETTLED_MS);
      const [after] = await play(page, [stuck]);
      expect(after!.headTop).toBeCloseTo(0, 0);
      expect(Math.abs(after!.footBottom - phone.height)).toBeLessThanOrEqual(1);
      // Opening again from there: the values count again from the first frame on.
      await touch(page, field(page));
      const open2 = { covered: phone.keyboard, offsetTop: phone.keyboard };
      expectAtEdges(await play(page, slide(stuck, open2).slice(1)), 'opening again');
      await field(page).evaluate((el) => (el as HTMLElement).blur());
      await play(page, slide(open2, CLOSED));
      await page.waitForTimeout(SETTLED_MS);
    }
  });

  test(`${size}: scrolling, the background and turning the phone with an open keyboard`, async ({ page }) => {
    await openPage(page, phone);
    const open = await openKeyboard(page, phone);
    // Scrolling moves the page first, then the visible part over it.
    for (const y of [120.5, 640, 1500, 300]) {
      await page.evaluate((to) => window.scrollTo(0, to), y);
      expectAtEdges(await play(page, slide(open, { ...open, offsetTop: 90.4 }, 4)), `scrolled to ${y}`);
      expectAtEdges(await play(page, slide({ ...open, offsetTop: 90.4 }, open, 4)), 'and back');
      // The page itself stays where the person scrolled it.
      expect(Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThanOrEqual(1);
    }
    // Another app and back: the keyboard goes at once and comes again, the field keeps the focus.
    expectAtEdges(await play(page, [CLOSED, open, CLOSED, ...slide(CLOSED, open)]), 'another app');
    // On its side and back, the keyboard lower there.
    await page.setViewportSize({ width: phone.height, height: phone.width });
    const side = { covered: 162.5, offsetTop: 0 };
    expectAtEdges(await play(page, [side, side]), 'on its side');
    await page.setViewportSize({ width: phone.width, height: phone.height });
    expectAtEdges(await play(page, [open, open]), 'upright again');
  });

  test(`${size}: six lines, two waiting photos, the plus menu and a toast fit above the keyboard`, async ({
    page,
  }) => {
    await openPage(page, phone);
    for (let i = 0; i < 2; i++) {
      await touch(page, page.getByRole('button', { name: 'Hinzufügen' }));
      await touch(page, page.getByRole('menuitem', { name: 'Fotos' }));
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: /^Foto \d entfernen$/ })).toHaveCount(2);
    await field(page).fill('Milch\n\n\n\n\nBrot');
    // A row swiped away (with the mouse, WebKit takes no touch moves), then the field: the toast is still there.
    const entry = (await row(page, 'e2').boundingBox())!;
    const y = entry.y + entry.height / 2;
    await page.mouse.move(250, y);
    await page.mouse.down();
    await page.mouse.move(120, y, { steps: 6 });
    await page.mouse.up();
    await touch(page, page.getByRole('button', { name: '„Eintrag 2“ löschen' }));
    const toast = page.locator('[data-sonner-toast]');
    await expect(toast).toBeVisible();
    const open = await openKeyboard(page, phone);
    expectAtEdges(await play(page, [open, open]), 'six lines');
    await animationsDone(page, '[data-sonner-toaster]');
    await expectInSight(page, toast);
    await expect
      .poll(() =>
        toast.evaluate(
          (el) =>
            el.getBoundingClientRect().bottom <=
            document.querySelector('[data-page-footer]')!.getBoundingClientRect().top,
        ),
      )
      .toBe(true);
    await touch(page, toast.getByRole('button', { name: 'Rückgängig' }));
    await expect(text(page, 'Eintrag 2')).toHaveCount(1);

    // The menu opens above the plus while the keyboard is still there; it takes the focus, the keyboard goes and
    // the menu follows the field down.
    await touch(page, page.getByRole('button', { name: 'Hinzufügen' }));
    await expect(page.getByRole('menu')).toBeVisible();
    await animationsDone(page, '[role=menu]');
    await expectInSight(page, page.getByRole('menu'));
    await play(page, slide(open, CLOSED));
    await page.waitForTimeout(SETTLED_MS);
    expectAtEdges(await play(page, [CLOSED]), 'closed by the menu');
    await expectInSight(page, page.getByRole('menu'));
    await touch(page, page.getByRole('menuitem', { name: 'Dateien' }));

    await touch(page, page.getByRole('button', { name: 'Foto 1 entfernen' }));
    await expect(page.getByRole('button', { name: /^Foto \d entfernen$/ })).toHaveCount(1);
  });

  test(`${size}: writing and changing entries keeps the keyboard and shows the entry`, async ({ page }) => {
    await openPage(page, phone);
    await page.evaluate(() => window.scrollTo(0, 500));
    const open = await openKeyboard(page, phone);
    const same = await field(page).elementHandle();
    const stillFocused = () => same!.evaluate((el) => el.isConnected && document.activeElement === el);

    // Three with Enter, three with the arrow.
    for (let i = 1; i <= 6; i++) {
      await page.keyboard.type(`Neu ${i}`);
      if (i <= 3) await page.keyboard.press('Enter');
      else await touch(page, page.getByRole('button', { name: 'Eintrag anlegen' }));
      expect(await stillFocused(), `after ${i}`).toBe(true);
      await expect(field(page)).toHaveValue('');
      await expectBetweenBars(page, page.locator('li', { has: text(page, `Neu ${i}`) }));
    }
    expectAtEdges(await play(page, [open]), 'after writing');

    // A draft waits while an entry is changed; a tap on another one saves the first.
    await page.keyboard.type('Entwurf');
    await touch(page, text(page, 'Neu 5'));
    expect(await page.evaluate(() => (window as unknown as { __focusInTap: string }).__focusInTap)).toBe(
      'TEXTAREA',
    );
    await expect(field(page)).toHaveValue('Neu 5');
    await page.keyboard.type('00 g');
    await touch(page, text(page, 'Neu 4'));
    expect(await stillFocused()).toBe(true);
    await expect(text(page, 'Neu 500 g')).toHaveCount(1);
    await expect(field(page)).toHaveValue('Neu 4');
    await expect(field(page)).toHaveCount(1);
    await expectBetweenBars(page, page.locator('li', { has: text(page, 'Neu 4') }));
    await touch(page, page.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    expect(await stillFocused()).toBe(true);
    await expect(field(page)).toHaveValue('Entwurf');
  });

  test(`${size}: a tap on an entry low on the page, then a group's name, brings both into sight`, async ({
    page,
  }) => {
    await openPage(page, phone);
    // The last entry above the field: the keyboard will cover it.
    const low = await page.evaluate(() => {
      const foot = document.querySelector('[data-page-footer]')!.getBoundingClientRect().top;
      const rows = [...document.querySelectorAll<HTMLElement>('li[data-entry]')];
      return rows.filter((r) => r.getBoundingClientRect().bottom <= foot).at(-1)!.dataset.entry!;
    });
    await touch(page, row(page, low).getByRole('button').first());
    expect(await page.evaluate(() => (window as unknown as { __focusInTap: string }).__focusInTap)).toBe(
      'TEXTAREA',
    );
    const open = { covered: phone.keyboard, offsetTop: 0 };
    expectAtEdges(await play(page, slide(CLOSED, open)), 'opening for an entry');
    await expectBetweenBars(page, row(page, low));

    const group = page.locator('[data-entry="g1"]');
    await group.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.evaluate(() => window.scrollBy(0, 120));
    await touch(page, text(page, 'Kühlregal'));
    await expect(field(page)).toHaveValue('Kühlregal');
    await expect(field(page)).toBeFocused();
    await expectBetweenBars(page, group);
    await page.keyboard.type(' links');
    await page.keyboard.press('Enter');
    await expect(text(page, 'Kühlregal links')).toBeVisible();
    await expect(field(page)).toBeFocused();
  });

  test(`${size}: a new group from the selection gets its name in the field, inside the tap`, async ({
    page,
  }) => {
    await openPage(page, phone);
    await touch(page, page.getByRole('button', { name: 'Aktionen für die Liste' }));
    await touch(page, page.getByRole('menuitem', { name: 'Auswählen', exact: true }));
    await expect(field(page)).toHaveCount(0);
    await expect(page.locator('[data-page-footer]')).toHaveCount(0);
    const newGroup = async () => {
      await touch(page, page.getByRole('button', { name: 'Aktionen für die Auswahl' }));
      await touch(page, page.getByRole('menuitem', { name: 'Gruppieren', exact: true }));
      const dialog = page.getByRole('dialog', { name: 'Gruppieren' });
      await expect(dialog).toBeVisible();
      await animationsDone(page, '[role=dialog]');
      await touch(page, dialog.getByRole('button', { name: 'Neue Gruppe' }));
      expect(await page.evaluate(() => (window as unknown as { __focusInTap: string }).__focusInTap)).toBe(
        'TEXTAREA',
      );
      await expect(dialog).toHaveCount(0);
      await page.waitForTimeout(300);
      await expect(field(page)).toBeFocused();
      await expect(field(page)).toHaveAttribute('placeholder', 'Neue Gruppe');
    };
    await touch(page, row(page, 'e1'));
    await touch(page, row(page, 'e3'));
    await newGroup();
    const open = { covered: phone.keyboard, offsetTop: 0 };
    expectAtEdges(await play(page, slide(CLOSED, open)), 'opening for a group');
    await expect(page.getByRole('checkbox', { checked: true, name: /auswählen$/ })).toHaveCount(2);

    // The X leads back into the selection and makes nothing.
    await touch(page, page.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    await page.evaluate(() =>
      (window as unknown as { __keyboard: { set: (f: object) => void } }).__keyboard.set({
        covered: 0,
        offsetTop: 0,
      }),
    );
    await expect(field(page)).toHaveCount(0);
    await expect(page.getByRole('checkbox', { checked: true, name: /auswählen$/ })).toHaveCount(2);
    await newGroup();
    await play(page, slide(CLOSED, open));
    await page.keyboard.type('Obst');
    await page.keyboard.press('Enter');
    await expect(text(page, 'Obst')).toBeVisible();
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveAttribute('placeholder', 'Neuer Eintrag');
  });
}

test('lines: one above and below every entry, never two side by side at the top and the end', async ({
  page,
}) => {
  await openPage(page, PHONES[1]);
  // The lines near the head (a row half under it may stand anywhere once the page is scrolled) or near the footer.
  const lines = (near: 'head' | 'foot') =>
    page.evaluate((side) => {
      const out: number[] = [];
      for (const el of document.querySelectorAll('[data-page-head], [data-page-footer], main *')) {
        const [r, s] = [el.getBoundingClientRect(), getComputedStyle(el)];
        if (r.width < window.innerWidth - 2) continue;
        if (parseFloat(s.borderTopWidth) > 0) out.push(r.top);
        if (parseFloat(s.borderBottomWidth) > 0) out.push(r.bottom - 1);
      }
      const head = document.querySelector('[data-page-head]')!.getBoundingClientRect().bottom - 1;
      const foot = document.querySelector('[data-page-footer]')!.getBoundingClientRect().top;
      const [from, to] = side === 'head' ? [head, foot - 60] : [head + 60, foot];
      const seen = out.filter((y) => y >= from - 0.5 && y <= to + 0.5).sort((a, b) => a - b);
      return seen.slice(1).flatMap((y, i) => (y - seen[i]! > 0.5 && y - seen[i]! < 12 ? [[seen[i], y]] : []));
    }, near);
  expect(await lines('head')).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 1e6));
  expect(await lines('foot')).toEqual([]);
  // The last row's line is the footer's.
  const gap = await page.evaluate(
    () =>
      document.querySelector('[data-page-footer]')!.getBoundingClientRect().top -
      ([...document.querySelectorAll('main li')].at(-1)!.getBoundingClientRect().bottom - 1),
  );
  expect(Math.abs(gap)).toBeLessThanOrEqual(0.5);
});

test('the head of a group: its press area reaches from line to line, name and menu are their own', async ({
  page,
}) => {
  await openPage(page, PHONES[1]);
  const head = page.locator('[data-entry="g1"]');
  await head.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const area = await head.evaluate((el) => {
    const button = el.querySelector('[data-slot=collapsible-trigger]')!;
    const r = button.getBoundingClientRect();
    const before = document.querySelector('[data-entry="e12"]')!.getBoundingClientRect().bottom;
    const at = (x: number, y: number) => document.elementFromPoint(x, y) === button;
    return {
      above: r.top - before,
      below: el.getBoundingClientRect().bottom - r.bottom,
      left: r.left,
      right: window.innerWidth - r.right,
      nested: el.querySelectorAll('button button').length,
      // Right under the line above, at both ends, and in the free middle.
      hits: [at(20, r.top + 1), at(window.innerWidth - 4, r.top + 1), at(220, r.top + r.height / 2)],
    };
  });
  expect(Math.abs(area.above)).toBeLessThanOrEqual(1);
  expect(area.below).toBeLessThanOrEqual(1);
  expect([area.left, area.right, area.nested]).toEqual([0, 0, 0]);
  expect(area.hits).toEqual([true, true, true]);
  const box = (await head.boundingBox())!;
  await page.touchscreen.tap(220, box.y + 2);
  await expect(page.locator('[data-entry="e13"]')).toHaveCount(0);
  await expect(field(page)).not.toBeFocused();
  await page.touchscreen.tap(220, box.y + 2);
  await expect(page.locator('[data-entry="e13"]')).toBeVisible();
});
