import { expect, test, type Locator, type Page } from '@playwright/test';
import { finger, middle } from './finger';
import {
  comeBack,
  expectHeadStill,
  expectNoKeyboard,
  expectOnKeyboard,
  fakeKeyboard,
  focusInTap,
  framesOf,
  report,
  setKeyboard,
  touch,
  watchFrames,
  type Phone,
} from './keyboard';
import { animationsDone } from './tapTargets';

/**
 * The entry field and the iOS keyboard (`EntryComposer` in `Page followKeyboard`, page `/design/composer`), both
 * engines, three iPhone sizes. The keyboard does what WebKit does on the device (`keyboard.ts`); every drawn frame counts.
 */

// Drawing in software WebKit takes long next to other browsers.
test.describe.configure({ mode: 'parallel', timeout: 120_000 });

const PHONES: Phone[] = [
  { width: 375, height: 667, safeTop: 20, safeBottom: 0, keyboard: 260.33 },
  { width: 390, height: 844, safeTop: 47, safeBottom: 34, keyboard: 335.67 },
  { width: 430, height: 932, safeTop: 59, safeBottom: 34, keyboard: 403.5 },
];

async function openPage(page: Page, phone: Phone) {
  await fakeKeyboard(page, phone.keyboard);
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
  await expect(listName(page, 'Beispielliste')).toBeVisible();
  // Typed on the way here: the height of that keyboard is not what this test begins with.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('ft.keyboard.')) localStorage.removeItem(key);
  });
}

const field = (page: Page) => page.getByRole('textbox');
const pencil = (page: Page, name: string) =>
  page.getByRole('button', { name: `„${name}“ ändern`, exact: true });
const listName = (page: Page, name: string) =>
  page.getByRole('button', { name: `${name}, Name ändern`, exact: true });
const arrow = (page: Page) => page.getByRole('button', { name: /^(Eintrag anlegen|Speichern)$/ });
const row = (page: Page, id: string) => page.locator(`[data-entry="${id}"]`);
const scrollTop = (page: Page) => page.evaluate(() => document.querySelector('[data-page-shell]')!.scrollTop);
const scrollTo = (page: Page, y: number) =>
  page.evaluate((to) => document.querySelector('[data-page-shell]')!.scrollTo(0, to), y);

/** Taps the field and waits for the keyboard. */
async function openKeyboard(page: Page, phone: Phone) {
  await touch(page, field(page));
  await expect(field(page)).toBeFocused();
  await expectOnKeyboard(page, phone.keyboard);
}

/** Between head and field, not under a toast either when `free`. */
const standsBetweenBars = (target: Locator) =>
  target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const head = document.querySelector('[data-page-head]')!.getBoundingClientRect();
    const foot = document.querySelector('[data-page-footer]')!.getBoundingClientRect();
    return r.top >= head.bottom - 1 && r.bottom <= foot.top + 1.5;
  });

for (const phone of PHONES) {
  const size = `${phone.width} x ${phone.height}`;

  for (const [place, scroll] of [
    ['at the top', 0],
    ['scrolled', 700],
    ['at the end', 1e6],
  ] as const)
    test(`${size}: the keyboard opens and closes, the head never moves, the page ${place}`, async ({
      page,
    }) => {
      await openPage(page, phone);
      await scrollTo(page, scroll);
      const before = await scrollTop(page);
      for (let round = 1; round <= 3; round++) {
        await watchFrames(page);
        await openKeyboard(page, phone);
        await expectHeadStill(page);
        // From the second time on the room is made before the focus: no frame shows the field anywhere else.
        if (round > 1) {
          const places = (await framesOf(page))
            .filter((s) => s.bottom < phone.height)
            .map((s) => s.footBottom!);
          for (const y of places)
            expect(Math.abs(y - (phone.height - phone.keyboard))).toBeLessThanOrEqual(1);
        }
        expect(await scrollTop(page)).toBeCloseTo(before, 0);
        // Long enough for the height to be remembered.
        await page.waitForTimeout(300);
        await field(page).evaluate((el) => (el as HTMLElement).blur());
        await expectNoKeyboard(page);
        await expectHeadStill(page);
        expect(await scrollTop(page)).toBeCloseTo(before, 0);
      }
    });

  test(`${size}: what iOS shifts, reports late or never, and leaves behind`, async ({ page }) => {
    await openPage(page, phone);
    await openKeyboard(page, phone);
    await page.waitForTimeout(300);
    await field(page).evaluate((el) => (el as HTMLElement).blur());
    await expectNoKeyboard(page);

    // A focus by iOS itself, not by the composer: the field stays where it is.
    await watchFrames(page);
    await field(page).evaluate((el) => (el as HTMLElement).focus());
    await expectOnKeyboard(page, phone.keyboard);
    await expectHeadStill(page);
    await field(page).evaluate((el) => (el as HTMLElement).blur());
    await expectNoKeyboard(page);

    // Reported only after the keyboard has long been there: the field stands above it from the first frame.
    await setKeyboard(page, { late: 1500 });
    await touch(page, field(page));
    const off = async () =>
      Math.abs((await framesOf(page)).at(-1)!.footBottom! - (phone.height - phone.keyboard));
    await expect.poll(off, { timeout: 1200 }).toBeLessThanOrEqual(1);
    await expectOnKeyboard(page, phone.keyboard);
    await field(page).evaluate((el) => (el as HTMLElement).blur());

    // WebKit bug 297779: a rest stays after closing.
    await setKeyboard(page, { late: 100 });
    await page.waitForTimeout(1700);
    await report(page, 24, 24);
    await expect.poll(async () => (await framesOf(page)).at(-1)!.footBottom).toBeCloseTo(phone.height, 0);
    expect((await framesOf(page)).at(-1)!.headTop).toBeCloseTo(0, 0);
    await report(page, 0);

    // A connected keyboard covers nothing: the room goes again.
    await setKeyboard(page, { height: 0 });
    await touch(page, field(page));
    await expectNoKeyboard(page);
    await expect(field(page)).toBeFocused();
  });

  test(`${size}: a newer WebKit shrinks the page itself (interactive-widget)`, async ({ page }) => {
    await openPage(page, phone);
    await setKeyboard(page, { height: 0 });
    const left = Math.round(phone.height - phone.keyboard);
    const foot = async () => (await framesOf(page)).at(-1)!.footBottom;
    for (let round = 1; round <= 2; round++) {
      await touch(page, field(page));
      // The second time the room is there before the page shrinks.
      if (round === 2) await expect.poll(foot, { timeout: 800 }).toBeCloseTo(left, 0);
      await page.setViewportSize({ width: phone.width, height: left });
      await expect.poll(foot).toBeCloseTo(left, 0);
      const last = (await framesOf(page)).at(-1)!;
      expect(last.headTop).toBeCloseTo(0, 0);
      expect(last.footBottom! - last.fieldBottom!).toBeCloseTo(4, 0);
      await page.waitForTimeout(400);
      await field(page).evaluate((el) => (el as HTMLElement).blur());
      await page.setViewportSize({ width: phone.width, height: phone.height });
      await expectNoKeyboard(page);
    }
  });

  test(`${size}: another app and back: field, size and cursor as before`, async ({ page }) => {
    await openPage(page, phone);
    await openKeyboard(page, phone);
    await field(page).fill('Kaffee\nMilch\nBrot');
    await field(page).evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(3, 3));
    await page.waitForTimeout(300);
    const box = await field(page).boundingBox();
    await watchFrames(page);
    const visibility = (state: string) =>
      page.evaluate((s) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
        document.dispatchEvent(new Event('visibilitychange'));
      }, state);
    await visibility('hidden');
    await report(page, 0);
    await page.waitForTimeout(100);
    // The cursor is placed anew once the keyboard is back: iOS drew it where the field stood meanwhile.
    await page.evaluate(() => {
      const w = window as unknown as { __placed: number };
      w.__placed = 0;
      const set = HTMLTextAreaElement.prototype.setSelectionRange;
      HTMLTextAreaElement.prototype.setSelectionRange = function (...a) {
        w.__placed++;
        set.apply(this, a);
      };
    });
    await visibility('visible');
    // As the simulator shows it: iOS focuses the field anew and brings the keyboard back.
    await comeBack(page);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __placed: number }).__placed))
      .toBeGreaterThan(1);
    await expectOnKeyboard(page, phone.keyboard);
    // Nothing is shifted, not even for a moment.
    await expectHeadStill(page);
    expect(await field(page).boundingBox()).toEqual(box);
    for (const s of await framesOf(page)) expect(s.fieldTop).toBeCloseTo(box!.y, 0);
    await expect(field(page)).toBeFocused();
    expect(await field(page).evaluate((el) => (el as HTMLTextAreaElement).selectionStart)).toBe(3);
    await expect(field(page)).toHaveValue('Kaffee\nMilch\nBrot');

    // What iOS shifts all the same goes back; the page never moves itself as well.
    await watchFrames(page);
    await report(page, phone.keyboard, 156);
    await expectOnKeyboard(page, phone.keyboard);
    for (const f of await framesOf(page)) expect(f.headTop).toBeCloseTo(0, 0);
  });

  test(`${size}: a pull downwards ends typing, scrolling and swiping do not`, async ({ page }) => {
    await openPage(page, phone);
    await scrollTo(page, 600);
    await field(page).fill('Entwurf');
    // `fill` gives the focus: the field has come to rest before the finger looks for it.
    await expectOnKeyboard(page, phone.keyboard);
    const edge = phone.height - phone.keyboard;
    const foot = (await page.locator('[data-page-footer]').boundingBox())!;
    const pull = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
      const f = await finger(page);
      await f.down(from.x, from.y);
      for (let i = 1; i <= 8; i++) {
        await f.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
        await page.waitForTimeout(16);
      }
      // While it scrolls, Chromium hands on a move only every 200 ms.
      await page.waitForTimeout(220);
      await f.move(to.x, to.y + Math.sign(to.y - from.y));
      await f.up(to.x, to.y);
    };
    // Up and down inside the list, and along a row.
    await pull({ x: 150, y: foot.y - 40 }, { x: 150, y: foot.y - 140 });
    await pull({ x: 150, y: foot.y - 140 }, { x: 150, y: foot.y - 20 });
    await pull({ x: 250, y: foot.y - 60 }, { x: 150, y: foot.y - 50 });
    await expect(field(page)).toBeFocused();
    // Down to the keyboard.
    await pull({ x: 150, y: foot.y - 100 }, { x: 150, y: edge + 20 });
    await expect(field(page)).not.toBeFocused();
    await expectNoKeyboard(page);
    await expect(field(page)).toHaveValue('Entwurf');

    await openKeyboard(page, phone);
    const box = await middle(field(page));
    await pull(box, { x: box.x, y: edge + 20 });
    await expect(field(page)).not.toBeFocused();

    // A list at its top has nothing to scroll: a shorter pull is enough.
    await scrollTo(page, 0);
    await openKeyboard(page, phone);
    await pull({ x: 150, y: 150 }, { x: 150, y: 230 });
    await expect(field(page)).not.toBeFocused();
    await expectNoKeyboard(page);
  });

  test(`${size}: lines grow the field up to its limit, only the arrow sends, every line an entry`, async ({
    page,
  }) => {
    await openPage(page, phone);
    await scrollTo(page, 500);
    await openKeyboard(page, phone);
    const [plus, text, send] = await Promise.all([
      page.getByRole('button', { name: 'Hinzufügen' }).boundingBox(),
      field(page).boundingBox(),
      arrow(page).boundingBox(),
    ]);
    // Beside the field, not in it.
    expect(plus!.x + plus!.width).toBeLessThanOrEqual(text!.x);
    expect(text!.x + text!.width).toBeLessThanOrEqual(send!.x);
    await expect(arrow(page)).toBeDisabled();

    const still = await middle(row(page, 'e14'));
    let last = text!.height;
    for (let i = 1; i <= 12; i++) {
      await page.keyboard.type(`Neu ${i}`);
      if (i < 12) await page.keyboard.press('Enter');
      const { height } = (await field(page).boundingBox())!;
      expect(height).toBeGreaterThanOrEqual(last - 0.5);
      last = height;
    }
    expect(last).toBeGreaterThan(text!.height * 1.8);
    expect(last).toBeLessThanOrEqual(Math.min(164, (phone.height - phone.keyboard) * 0.28) + 1);
    expect(await field(page).evaluate((el) => el.scrollHeight > el.clientHeight + 10)).toBe(true);
    // The list stood still all the while.
    expect((await middle(row(page, 'e14'))).y).toBeCloseTo(still.y, 0);
    await expectOnKeyboard(page, phone.keyboard);
    await expect(pencil(page, 'Neu 1')).toHaveCount(0);

    await touch(page, arrow(page));
    // Sending closes the keyboard.
    await expect(field(page)).not.toBeFocused();
    await expectNoKeyboard(page);
    await expect(field(page)).toHaveValue('');
    await expect(pencil(page, 'Neu 1')).toHaveCount(1);
    await expect(pencil(page, 'Neu 12')).toHaveCount(1);
    await expect
      .poll(() => standsBetweenBars(page.locator('li', { has: pencil(page, 'Neu 12') })))
      .toBe(true);
  });

  test(`${size}: changing an entry: in sight, still while typing, and the list back where it stood`, async ({
    page,
  }) => {
    await openPage(page, phone);
    await openKeyboard(page, phone);
    await field(page).fill('Entwurf');
    await page.waitForTimeout(300);
    await field(page).evaluate((el) => (el as HTMLElement).blur());
    await expectNoKeyboard(page);
    await scrollTo(page, 333);
    const top = await scrollTop(page);
    // The last whole row above the field: the keyboard will cover it.
    const low = await page.evaluate(() => {
      const foot = document.querySelector('[data-page-footer]')!.getBoundingClientRect().top;
      const rows = [...document.querySelectorAll<HTMLElement>('li[data-entry]')];
      return rows.filter((r) => r.getBoundingClientRect().bottom <= foot).at(-1)!.dataset.entry!;
    });
    const button = row(page, low).getByRole('button', { name: /ändern$/ });
    // A tap on the text changes nothing.
    await touch(page, row(page, low).getByText(/^Eintrag/));
    await expect(field(page)).toHaveValue('Entwurf');
    await expect(field(page)).not.toBeFocused();

    for (const end of ['cancel', 'send'] as const) {
      await watchFrames(page);
      await touch(page, button);
      expect(await focusInTap(page)).toBe('TEXTAREA');
      await expectOnKeyboard(page, phone.keyboard);
      await expectHeadStill(page);
      expect(await standsBetweenBars(row(page, low))).toBe(true);
      const at = (await middle(row(page, low))).y;
      await page.keyboard.press('Enter');
      await page.keyboard.type('Zeile zwei');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Zeile drei');
      expect((await middle(row(page, low))).y).toBeCloseTo(at, 0);
      if (end === 'cancel') await touch(page, page.getByRole('button', { name: 'Bearbeiten abbrechen' }));
      else await touch(page, arrow(page));
      await expectNoKeyboard(page);
      await expect(field(page)).not.toBeFocused();
      expect(await scrollTop(page), end).toBeCloseTo(top, 0);
      await expect(field(page)).toHaveValue('Entwurf');
      await expect(pencil(page, 'Zeile zwei')).toHaveCount(end === 'send' ? 1 : 0);
    }
    const order = await page.evaluate(
      (id) =>
        [...document.querySelector(`[data-entry="${id}"]`)!.parentElement!.children]
          .slice(
            [...document.querySelector(`[data-entry="${id}"]`)!.parentElement!.children].findIndex(
              (e) => (e as HTMLElement).dataset.entry === id,
            ),
          )
          .slice(1, 3)
          .map((e) => e.querySelector('button[aria-label$="ändern"]')!.getAttribute('aria-label')),
      low,
    );
    expect(order).toEqual(['„Zeile zwei“ ändern', '„Zeile drei“ ändern']);
  });

  test(`${size}: from one change to the next, a group and the list itself, the keyboard as before`, async ({
    page,
  }) => {
    await openPage(page, phone);
    await openKeyboard(page, phone);
    await page.waitForTimeout(300);
    // The X leaves the keyboard as it was before the change: open stays open.
    await touch(page, pencil(page, 'Eintrag 2'));
    await page.keyboard.type('00');
    await touch(page, pencil(page, 'Eintrag 3'));
    await expect(field(page)).toHaveValue('Eintrag 3');
    await expect(pencil(page, 'Eintrag 200')).toHaveCount(1);
    await touch(page, page.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    await expect(field(page)).toBeFocused();
    await expectOnKeyboard(page, phone.keyboard);

    // Names have one line: the return key saves like the arrow, and every save closes the keyboard.
    await touch(page, listName(page, 'Beispielliste'));
    await page.keyboard.type(' zwei');
    await page.keyboard.press('Enter');
    await expect(listName(page, 'Beispielliste zwei')).toBeVisible();
    await expectNoKeyboard(page);
    await expect(field(page)).not.toBeFocused();
    const group = row(page, 'g1');
    await group.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await touch(page, page.getByRole('button', { name: 'Aktionen für Kühlregal' }));
    await touch(page, page.getByRole('menuitem', { name: 'Umbenennen' }));
    expect(await focusInTap(page)).toBe('TEXTAREA');
    await expect(field(page)).toHaveValue('Kühlregal');
    await page.keyboard.type(' links');
    await touch(page, arrow(page));
    await expect(page.getByRole('heading', { name: 'Kühlregal links' })).toBeVisible();
    await expectNoKeyboard(page);
  });

  test(`${size}: "Gruppieren" leads right into the field, inside the tap`, async ({ page }) => {
    await openPage(page, phone);
    await touch(page, page.getByRole('button', { name: 'Aktionen für die Liste' }));
    await touch(page, page.getByRole('menuitem', { name: 'Auswählen', exact: true }));
    await expect(page.locator('[data-page-footer]').getByRole('button')).toHaveText(['Löschen', 'Abhaken']);
    await touch(page, row(page, 'e1'));
    await touch(page, row(page, 'e3'));
    const chosen = page.getByRole('checkbox', { checked: true, name: /auswählen$/ });
    const newGroup = async () => {
      await touch(page, page.getByRole('button', { name: 'Aktionen für die Auswahl' }));
      await touch(page, page.getByRole('menuitem', { name: 'Gruppieren', exact: true }));
      expect(await focusInTap(page)).toBe('TEXTAREA');
      await expect(page.getByRole('menu')).toHaveCount(0);
      // What closes behind the menu takes the focus back from nobody.
      await page.waitForTimeout(400);
      await expect(field(page)).toBeFocused();
      await expect(field(page)).toHaveAttribute('placeholder', 'Neue Gruppe');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expectOnKeyboard(page, phone.keyboard);
    };
    await newGroup();
    await expect(chosen).toHaveCount(2);
    // The X leads back into the selection and makes nothing.
    await touch(page, page.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    await expect(field(page)).toHaveCount(0);
    await expectNoKeyboard(page);
    await expect(chosen).toHaveCount(2);
    await newGroup();
    await page.keyboard.type('Obst');
    await touch(page, arrow(page));
    await expect(page.getByRole('heading', { name: 'Obst' })).toBeVisible();
    await expect(field(page)).not.toBeFocused();
    await expectNoKeyboard(page);
    await expect(field(page)).toHaveAttribute('placeholder', 'Neuer Eintrag');
  });

  test(`${size}: a toast lies 12 px above the field, with six lines and photos too, and without a keyboard`, async ({
    page,
  }) => {
    await openPage(page, phone);
    for (let i = 0; i < 2; i++) {
      await touch(page, page.getByRole('button', { name: 'Hinzufügen' }));
      await touch(page, page.getByRole('menuitem', { name: 'Fotos' }));
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: /^Foto \d entfernen$/ })).toHaveCount(2);
    await touch(page, page.getByRole('button', { name: 'Hinzufügen' }));
    await touch(page, page.getByRole('menuitem', { name: 'Dateien' }));
    const toast = page.locator('[data-sonner-toast]');
    const gap = () =>
      toast.evaluate(
        (el) =>
          document.querySelector('[data-page-footer]')!.getBoundingClientRect().top -
          el.getBoundingClientRect().bottom,
      );
    await expect(toast).toBeVisible();
    await animationsDone(page, '[data-sonner-toaster]');
    await expect.poll(gap).toBeCloseTo(12, 0);
    await openKeyboard(page, phone);
    await field(page).fill('1\n2\n3\n4\n5\n6\n7');
    await expectOnKeyboard(page, phone.keyboard);
    await touch(page, page.getByRole('button', { name: 'Hinzufügen' }));
    await expect(page.getByRole('menu')).toBeVisible();
    await animationsDone(page, '[role=menu]');
    await touch(page, page.getByRole('menuitem', { name: 'Dateien' }));
    await openKeyboard(page, phone);
    const front = page.locator('[data-sonner-toast][data-front="true"]');
    await expect
      .poll(() =>
        front.evaluate(
          (el) =>
            document.querySelector('[data-page-footer]')!.getBoundingClientRect().top -
            el.getBoundingClientRect().bottom,
        ),
      )
      .toBeCloseTo(12, 0);
  });
}

test('the field is round and stands close to the keyboard, on a ground that goes on behind its bar', async ({
  page,
}) => {
  const phone = PHONES[1]!;
  await openPage(page, phone);
  await openKeyboard(page, phone);
  const seen = () =>
    page.evaluate(() => {
      const box = (q: string) => document.querySelector(q)!.getBoundingClientRect();
      const [field, foot, ground] = [
        '[data-composer-field]',
        '[data-page-footer]',
        '[data-keyboard-ground]',
      ].map(box);
      const style = (q: string) => getComputedStyle(document.querySelector(q)!);
      const buttons = [
        ...document.querySelectorAll('[data-page-footer] button:not([data-suggestions] *)'),
      ].map((b) => b.getBoundingClientRect());
      return {
        under: foot!.bottom - field!.bottom,
        gap: Math.abs(ground!.top - foot!.bottom),
        covers: ground!.bottom >= innerHeight && ground!.width === innerWidth,
        same: style('[data-page-footer]').backgroundColor === style('[data-keyboard-ground]').backgroundColor,
        radius: parseFloat(style('[data-composer-field]').borderTopLeftRadius) * 2 - field!.height,
        beside: [field!.left - buttons[0]!.right, buttons.at(-1)!.left - field!.right],
      };
    });
  const one = await seen();
  expect(one.under).toBeCloseTo(4, 0);
  expect(one).toMatchObject({ covers: true, same: true });
  expect(one.gap).toBeLessThanOrEqual(1);
  expect(one.radius).toBeCloseTo(0, 0);
  for (const px of one.beside) expect(px).toBeCloseTo(12, 0);
});

test('turning the phone with an open keyboard', async ({ page }) => {
  const phone = PHONES[1]!;
  await openPage(page, phone);
  await openKeyboard(page, phone);
  await page.setViewportSize({ width: phone.height, height: phone.width });
  await report(page, 200.5);
  await expectOnKeyboard(page, 200.5);
  await page.setViewportSize({ width: phone.width, height: phone.height });
  await report(page, phone.keyboard);
  await expectOnKeyboard(page, phone.keyboard);
});

test('nothing on the page can be marked but the text in the field, and a selection starts without marked text', async ({
  page,
}) => {
  await openPage(page, PHONES[1]!);
  const marked = await page.evaluate(() => {
    const style = (el: Element) => {
      const s = getComputedStyle(el) as CSSStyleDeclaration & { webkitUserSelect?: string };
      return s.webkitUserSelect || s.userSelect;
    };
    const out: string[] = [];
    for (const el of document.querySelectorAll('[data-page-box], [data-page-box] *'))
      if (!el.matches('[data-composer-field]') && style(el) !== 'none') out.push(el.outerHTML.slice(0, 80));
    return { out, field: style(document.querySelector('[data-composer-field]')!) };
  });
  expect(marked).toEqual({ out: [], field: 'text' });
  await page.evaluate(() => {
    const words = document.createElement('p');
    words.textContent = 'markiert';
    // Selectable on purpose: the app's own text is not (index.css).
    words.style.userSelect = 'text';
    words.style.webkitUserSelect = 'text';
    document.body.append(words);
    getSelection()!.selectAllChildren(words);
  });
  await touch(page, page.getByRole('button', { name: 'Aktionen für die Liste' }));
  await touch(page, page.getByRole('menuitem', { name: 'Auswählen', exact: true }));
  await expect.poll(() => page.evaluate(() => String(getSelection()))).toBe('');
});

test('lines: one above and below every entry, never two side by side at the top and the end', async ({
  page,
}) => {
  await openPage(page, PHONES[1]!);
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
  await page.evaluate(() => document.querySelector('[data-page-shell]')!.scrollTo(0, 1e6));
  expect(await lines('foot')).toEqual([]);
  // The last row's line is the footer's.
  const gap = await page.evaluate(
    () =>
      document.querySelector('[data-page-footer]')!.getBoundingClientRect().top -
      ([...document.querySelectorAll('main li')].at(-1)!.getBoundingClientRect().bottom - 1),
  );
  expect(Math.abs(gap)).toBeLessThanOrEqual(0.5);
});

test('the head of a group: its press area reaches from line to line, pencil and menu are their own', async ({
  page,
}) => {
  await openPage(page, PHONES[1]!);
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
