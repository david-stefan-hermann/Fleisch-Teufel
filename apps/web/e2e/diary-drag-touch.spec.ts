import { expect, test, type Locator, type Page } from '@playwright/test';
import { appDay } from './days';
import { expectQuickEntrySaved } from './quickEntry';

/**
 * The diary's drags with a finger (bug of 2026-12-20: on the iPhone a row could no longer be moved).
 * Until then only a whole group was dragged by touch, single entries only with the mouse, and never in a
 * day like the owner's: running names (`RowTitle`) and "Zuletzt" rows, which a drag hides below the last
 * meal. Here: a single entry with a long, running name to another meal, the training card's order, and
 * that swipe and tap still work after a drag; the page is never wider than the screen and the "Zuletzt"
 * rows stay inside their card or the screen (a page that grows sideways makes iOS resize the window,
 * and dnd-kit drops a drag on every `resize`).
 *
 * Chromium sends real touch events (CDP). WebKit gets no touch moves from Playwright, so there the same
 * finger is a sequence of `TouchEvent`s on the element under it: the touch sensor and the layout of the
 * iPhone's engine, without the system's own gestures.
 */

async function register(page: Page) {
  await page.context().addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page
    .getByLabel('E-Mail')
    .fill(`drag-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`);
  await page.getByLabel('Passwort').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  // The onboarding page has settled: WebKit could otherwise interrupt the next `goto` with its own late
  // navigation to /onboarding.
  await expect(page.locator('main').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}

async function quick(page: Page, meal: number, name: string, date?: string) {
  await page.goto(`/photo?form=1&meal=${meal}${date ? `&date=${date}` : ''}`);
  await page.getByLabel('Was hast du gegessen?').fill(name);
  await page.getByLabel('Kalorien').fill('300');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expectQuickEntrySaved(page);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
}

/** A food of the database into a meal of `date` (it then shows under "Zuletzt"). */
async function food(page: Page, date: string, meal: number, query: string) {
  await page.goto(`/add?date=${date}&meal=${meal}`);
  await page.getByLabel('Lebensmittel suchen').fill(query);
  // The results of the query, not the list shown before it (a click there could miss a row going away).
  await expect(page).toHaveURL(new RegExp(`[?&]q=${query}(&|$)`));
  const first = page.locator('main ul').first().getByRole('link').first();
  await expect(first).toBeVisible();
  const name = (await first.locator('[data-row-title] .marquee-track > span').textContent())!.trim();
  await first.click();
  await expect(page).toHaveURL(/\/food\//);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  // Back on the day: the food stands in its meal.
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
}

async function sport(page: Page, query: string, name: string) {
  await page.goto('/exercise');
  await page.getByLabel('Sportart oder Training suchen').fill(query);
  await expect(page).toHaveURL(new RegExp(`[?&]q=${query}(&|$)`));
  await page
    .getByRole('link', { name: new RegExp(`^${name}`) })
    .first()
    .click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
}

const mealCard = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });

type Finger = {
  down: (x: number, y: number) => Promise<void>;
  move: (x: number, y: number) => Promise<void>;
  up: (x: number, y: number) => Promise<void>;
};

/** One finger: CDP touch in Chromium, `TouchEvent`s on the touched element in WebKit. */
async function finger(page: Page): Promise<Finger> {
  if (test.info().project.name.startsWith('chromium')) {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    return {
      down: (x, y) => send('touchStart', x, y).then(() => undefined),
      move: (x, y) => send('touchMove', x, y).then(() => undefined),
      up: (x, y) => send('touchEnd', x, y).then(() => undefined),
    };
  }
  const fire = (type: 'touchstart' | 'touchmove' | 'touchend', x: number, y: number) =>
    page.evaluate(
      ([type, x, y]) => {
        type TouchDoc = Document & {
          createTouch(...a: unknown[]): Touch;
          createTouchList(...t: Touch[]): TouchList;
        };
        const doc = document as TouchDoc;
        const w = window as unknown as { __finger?: Element };
        // Touch events stay with the element first touched, as on the device.
        if (type === 'touchstart') w.__finger = document.elementFromPoint(x, y)!;
        const target = w.__finger!;
        const t = doc.createTouch(window, target, 1, x + scrollX, y + scrollY, x, y);
        const touches = type === 'touchend' ? doc.createTouchList() : doc.createTouchList(t);
        target.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches: touches as unknown as Touch[],
            targetTouches: touches as unknown as Touch[],
            changedTouches: doc.createTouchList(t) as unknown as Touch[],
          }),
        );
      },
      [type, x, y] as const,
    );
  return {
    down: (x, y) => fire('touchstart', x, y),
    move: (x, y) => fire('touchmove', x, y),
    up: (x, y) => fire('touchend', x, y),
  };
}

/** A long press on `handle` (resting past the 300 ms of the drag), then along to `y1` over time. */
async function longPressDrag(
  page: Page,
  handle: Locator,
  y1: () => Promise<number>,
  dx = 40,
  during?: () => Promise<void>,
) {
  await handle.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(100);
  const from = (await handle.boundingBox())!;
  const x = from.x + dx;
  const y0 = from.y + from.height / 2;
  const f = await finger(page);
  await f.down(x, y0);
  // A resting finger still trembles: tiny moves within the 8 px.
  for (let i = 0; i < 9; i++) {
    await page.waitForTimeout(50);
    await f.move(x + (i % 2), y0 + (i % 3) * 0.6);
  }
  const to = await y1();
  for (let i = 1; i <= 12; i++) {
    await f.move(x, y0 + ((to - y0) * i) / 12);
    await page.waitForTimeout(16);
    if (i === 6) await during?.();
  }
  await f.up(x, to);
}

/**
 * While a row is lifted (owner's iPhone recording of 2026-12-21): the lifted row is opaque (no second layer
 * shows through it), selects no text (iOS put its magnifier over the preview's name), and no name of the
 * dragged row runs, neither in the preview nor in the row left behind (a running name shows its copy).
 */
async function liftedRowIsQuiet(page: Page) {
  const found = await page.evaluate(() => {
    const out: string[] = [];
    // The overlay of a diary drag, or a sorted row lifted in place (not the pale place under an overlay).
    const lifted = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-drag-preview], li[data-dragging]:not([data-drag-place])',
      ),
    ];
    if (lifted.length === 0) out.push('no lifted row');
    for (const el of lifted) {
      const cs = getComputedStyle(el);
      let o = 1;
      for (let n: HTMLElement | null = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
      if (o < 0.999) out.push(`lifted row opacity ${o}`);
      if (cs.userSelect !== 'none' && cs.webkitUserSelect !== 'none') out.push('lifted row selects text');
    }
    for (const m of document.querySelectorAll('[data-drag-preview] .marquee, [data-dragging] .marquee'))
      if (m.hasAttribute('data-running')) out.push(`running name: ${m.textContent}`);
    return out;
  });
  expect(found).toEqual([]);
}

/**
 * The page is as wide as the screen, and every "Zuletzt" row scrolls inside the side margin of its card
 * or the page, fading out at an end where more follows.
 */
async function staysInside(page: Page) {
  const found = await page.evaluate(() => {
    const out: string[] = [];
    const html = document.documentElement;
    if (html.scrollWidth > window.innerWidth) out.push(`page ${html.scrollWidth} > ${window.innerWidth}`);
    for (const ul of document.querySelectorAll<HTMLElement>('ul[aria-label^="Zuletzt"]')) {
      const box = (ul.closest('section') ?? html).getBoundingClientRect();
      const r = ul.getBoundingClientRect();
      const name = ul.getAttribute('aria-label');
      if (getComputedStyle(ul).overflowX !== 'auto') out.push(`${name} does not scroll`);
      // Inside the 16 px side margin of its card or of the page, like every card (owner, 2026-12-21).
      if (r.left < box.left + 15.5 || r.right > Math.min(box.right, window.innerWidth) - 15.5)
        out.push(`${name} ${r.left}..${r.right} not inside the margin of ${box.left}..${box.right}`);
      // Where more follows, the row fades out instead of being cut hard.
      if (ul.scrollWidth > ul.clientWidth + 1 && !ul.hasAttribute('data-fade-end'))
        out.push(`${name} is cut without a fade`);
    }
    return out;
  });
  expect(found).toEqual([]);
}

test('a finger moves a single entry with a running name to another meal; swipe and tap work after', async ({
  page,
}) => {
  // Six foods from the database and eight drag steps: 45 to 56 s in WebKit with four workers.
  test.setTimeout(120_000);
  await register(page);
  const yesterday = await appDay(page, -1);
  // "Zuletzt" rows in the cards and below the last meal, as on a day of the owner.
  for (const meal of [0, 1, 2]) {
    await food(page, yesterday, meal, 'haferflocken');
    await food(page, yesterday, meal, 'apfel');
  }
  const long = 'Vollkornbrot mit Frischkäse und Gurkenscheiben vom Bäcker';
  await quick(page, 0, long);
  await quick(page, 1, 'Suppe');
  // The cards above the meals come in late ("Noch keine Ziele", on a Monday "Letzte Woche") and push the
  // meals down: in WebKit's 659 px screen the name was on the first paint, then pushed off the screen, and
  // a name that has left the screen rests for good (`MarqueeText`). So the page settles (the row stands
  // still) below a low screen, and the name comes into view only after.
  const screen = page.viewportSize()!;
  await page.setViewportSize({ width: screen.width, height: 300 });
  await page.goto('/');
  await expect(page.getByText('Zuletzt · Abendessen', { exact: true })).toBeAttached();
  await expect(page.getByText('Noch keine Ziele', { exact: true })).toBeAttached();
  const title = mealCard(page, 'Frühstück').locator('[data-row-title]').first();
  const top = () => title.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = await top();
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [400] },
    )
    .toBe(true);
  await page.setViewportSize(screen);
  await staysInside(page);
  // The name runs (the case of the report).
  const name = mealCard(page, 'Frühstück').locator('[data-row-title] .marquee').first();
  await name.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(name).toHaveAttribute('data-running', '');

  const row = mealCard(page, 'Frühstück').getByText(long, { exact: true });
  // Onto the head of lunch (its card is taller than the rest of the screen with its "Zuletzt" row).
  await longPressDrag(
    page,
    row,
    async () => {
      const lunch = (await mealCard(page, 'Mittagessen').boundingBox())!;
      return Math.min(lunch.y + 30, page.viewportSize()!.height - 10);
    },
    40,
    () => liftedRowIsQuiet(page),
  );
  await expect(page.getByText(`„${long}“ zu Mittagessen verschoben`, { exact: true })).toBeVisible();
  await expect(mealCard(page, 'Mittagessen').getByText(long, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await staysInside(page);

  // A swipe left still opens the delete button, and a tap still opens the entry.
  if (test.info().project.name.startsWith('chromium')) {
    const soup = mealCard(page, 'Mittagessen').getByText('Suppe', { exact: true });
    await soup.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await soup.boundingBox())!;
    const f = await finger(page);
    const y = box.y + box.height / 2;
    await f.down(box.x + 200, y);
    for (let dx = 8; dx <= 160; dx += 8) {
      await f.move(box.x + 200 - dx, y);
      await page.waitForTimeout(16);
    }
    await f.up(box.x + 40, y);
    await expect(page.getByRole('button', { name: 'Suppe löschen' })).toHaveAttribute('tabindex', '0');
    await page.getByRole('button', { name: 'Suppe löschen' }).click();
    await expect(page.getByText('„Suppe“ gelöscht')).toBeVisible();
  }
  await mealCard(page, 'Mittagessen').getByText(long, { exact: true }).tap();
  await expect(page).toHaveURL(/\/quick-add\?/);
});

test('a finger changes the order of the training card', async ({ page }) => {
  await register(page);
  await sport(page, 'rad', 'Radfahren');
  await sport(page, 'yoga', 'Yoga');
  await page.goto('/');
  const rows = page.locator('[data-row]').filter({ has: page.locator('a[href^="/exercise-entry/"]') });
  await expect(rows).toHaveCount(2);
  const first = (await rows.first().innerText()).split('\n')[0]!;
  const second = (await rows.nth(1).innerText()).split('\n')[0]!;
  await page.evaluate(() => {
    (window as unknown as { __rows: Element[] }).__rows = [...document.querySelectorAll('[data-row]')];
  });
  await longPressDrag(
    page,
    rows.nth(1),
    async () => {
      const top = (await rows.first().boundingBox())!;
      return top.y + 4;
    },
    40,
    async () => {
      await liftedRowIsQuiet(page);
      // From here on, the order the rows show (by their place on the screen) every frame.
      await page.evaluate(() => {
        const w = window as unknown as { __orders: string[] };
        w.__orders = [];
        const t0 = performance.now();
        const frame = () => {
          const shown = [...document.querySelectorAll<HTMLElement>('[data-row]')]
            .filter((r) => r.querySelector('a[href^="/exercise-entry/"]'))
            .map((r) => ({ top: r.getBoundingClientRect().top, name: r.innerText.split('\n')[0] }))
            .sort((a, b) => a.top - b.top)
            .map((r) => r.name)
            .join(' / ');
          if (w.__orders.at(-1) !== shown) w.__orders.push(shown);
          if (performance.now() - t0 < 2500) requestAnimationFrame(frame);
        };
        frame();
      });
    },
  );
  await expect(rows.first()).toContainText(second);
  await expect(rows.nth(1)).toContainText(first);
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  // The dropped row stays where it was dropped: never back to the old order for a moment before the new
  // one is written (the owner saw the rows "jump" on the iPhone).
  await page.waitForTimeout(2600);
  const orders = await page.evaluate(() => (window as unknown as { __orders: string[] }).__orders);
  expect(orders.filter((o) => o.startsWith(first)).length, orders.join(' | ')).toBeLessThanOrEqual(1);
  // The rows moved, they were not mounted again (a new row would start its running name anew).
  expect(
    await page.evaluate(() =>
      (window as unknown as { __rows: Element[] }).__rows.every((r) => r.isConnected),
    ),
  ).toBe(true);
});

/** The names of a meal card's rows in the order they stand on the screen (a group by its name). */
async function rowNames(page: Page, meal: string) {
  return mealCard(page, meal).evaluate((section) =>
    [...section.querySelectorAll<HTMLElement>('li[data-row]')]
      .filter((li) => !li.parentElement!.closest('li[data-row]'))
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      .map((li) => li.querySelector('[data-row-title] .marquee-track > span')!.textContent!.trim()),
  );
}

/** From now on, every order the rows of `meal` show on the screen, frame by frame, for 2.5 s. */
async function recordOrders(page: Page, meal: string) {
  await mealCard(page, meal).evaluate((section) => {
    const w = window as unknown as { __orders: string[] };
    w.__orders = [];
    const t0 = performance.now();
    const frame = () => {
      const shown = [...section.querySelectorAll<HTMLElement>('li[data-row]')]
        .filter((li) => !li.parentElement!.closest('li[data-row]'))
        .map((li) => ({
          top: li.getBoundingClientRect().top,
          name: li.querySelector('[data-row-title] .marquee-track > span')!.textContent!.trim(),
        }))
        .sort((a, b) => a.top - b.top)
        .map((r) => r.name)
        .join(' / ');
      if (w.__orders.at(-1) !== shown) w.__orders.push(shown);
      if (performance.now() - t0 < 2500) requestAnimationFrame(frame);
    };
    frame();
  });
}

test('a finger changes the order inside a meal (single and group), undo; a move to another meal still works', async ({
  page,
}) => {
  await register(page);
  // A saved meal "Bowl" (two parts), logged into breakfast after two single entries.
  await quick(page, 0, 'Joghurt');
  await quick(page, 0, 'Beeren');
  await page.goto('/');
  await page.getByRole('button', { name: 'Aktionen für Frühstück' }).click();
  await page.getByRole('menuitem', { name: 'Als Meal speichern' }).click();
  const dialog = page.getByRole('dialog', { name: 'Meal speichern' });
  await dialog.getByLabel('Name').fill('Bowl');
  await dialog.getByRole('button', { name: 'Meal speichern' }).click();
  await expect(page.getByText('„Bowl“ gespeichert')).toBeVisible();
  await page.getByRole('button', { name: 'Aktionen für Frühstück' }).click();
  await page.getByRole('menuitem', { name: 'Mahlzeit löschen' }).click();
  await expect(page.getByText('„Frühstück“ gelöscht')).toBeVisible();
  await quick(page, 0, 'Apfel');
  await quick(page, 0, 'Brot');
  await page.goto('/add?meal=0&tab=mine');
  await page.getByRole('link', { name: /Bowl/ }).click();
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await quick(page, 1, 'Suppe');
  await page.goto('/');
  await expect.poll(() => rowNames(page, 'Frühstück')).toEqual(['Apfel', 'Brot', 'Bowl']);

  const breakfast = mealCard(page, 'Frühstück');
  const rowOf = (name: string) =>
    breakfast
      .locator('li[data-row]')
      .filter({ has: page.getByText(name, { exact: true }) })
      .first();
  const topOf = (name: string) => async () => (await rowOf(name).boundingBox())!.y + 4;

  // A single entry onto the one above it: the two change places, at once and for good.
  await page.evaluate(() => {
    (window as unknown as { __rows: Element[] }).__rows = [...document.querySelectorAll('li[data-row]')];
  });
  await longPressDrag(page, rowOf('Brot'), topOf('Apfel'), 40, async () => {
    await liftedRowIsQuiet(page);
    await recordOrders(page, 'Frühstück');
  });
  await expect(page.getByText('Reihenfolge geändert', { exact: true })).toBeVisible();
  await expect.poll(() => rowNames(page, 'Frühstück')).toEqual(['Brot', 'Apfel', 'Bowl']);
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await page.waitForTimeout(2600);
  const orders = await page.evaluate(() => (window as unknown as { __orders: string[] }).__orders);
  // Never back to the old order for a moment after the drop (the rows "jumped" on the iPhone).
  expect(orders.at(-1)).toBe('Brot / Apfel / Bowl');
  expect(orders.filter((o) => o === 'Apfel / Brot / Bowl').length, orders.join(' | ')).toBeLessThanOrEqual(1);
  expect(
    await page.evaluate(() =>
      (window as unknown as { __rows: Element[] }).__rows.every((r) => r.isConnected),
    ),
  ).toBe(true);

  // Undo puts the old order back.
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect.poll(() => rowNames(page, 'Frühstück')).toEqual(['Apfel', 'Brot', 'Bowl']);

  // The group moves as one: onto the first row.
  await longPressDrag(page, rowOf('Bowl'), topOf('Apfel'));
  await expect.poll(() => rowNames(page, 'Frühstück')).toEqual(['Bowl', 'Apfel', 'Brot']);
  await expect(breakfast.getByRole('button', { name: '2 Zutaten von Bowl' })).toBeVisible();

  // Dropped on another meal, a row still moves there.
  await longPressDrag(page, rowOf('Brot'), async () => {
    const lunch = (await mealCard(page, 'Mittagessen').boundingBox())!;
    return Math.min(lunch.y + 30, page.viewportSize()!.height - 10);
  });
  await expect(page.getByText('„Brot“ zu Mittagessen verschoben', { exact: true })).toBeVisible();
  await expect.poll(() => rowNames(page, 'Mittagessen')).toContain('Brot');
  await expect.poll(() => rowNames(page, 'Frühstück')).toEqual(['Bowl', 'Apfel']);

  // A swipe left still opens the delete button, and a tap still opens the entry.
  if (test.info().project.name.startsWith('chromium')) {
    const apple = breakfast.getByText('Apfel', { exact: true });
    await apple.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await apple.boundingBox())!;
    const f = await finger(page);
    const y = box.y + box.height / 2;
    await f.down(box.x + 200, y);
    for (let dx = 8; dx <= 160; dx += 8) {
      await f.move(box.x + 200 - dx, y);
      await page.waitForTimeout(16);
    }
    await f.up(box.x + 40, y);
    await expect(page.getByRole('button', { name: 'Apfel löschen' })).toHaveAttribute('tabindex', '0');
  }
  await breakfast.getByRole('link', { name: 'Bowl', exact: true }).tap();
  await expect(page).toHaveURL(/\/diary-group\//);
});
