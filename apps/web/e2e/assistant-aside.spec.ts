import { expect, test, type Page } from '@playwright/test';
import { finger, iosSwipe, middle, type At } from './finger';
import { circle, field, group, newList, register, row, send, shot } from './shoppingPage';

/**
 * The assistant put aside (`features/assistant/aside.ts`): a tab at the edge, by a swipe or by the page of a shopping list,
 * never lost, never in the way of the circles, still while anything scrolls, and a finger on it reaches nothing below.
 */

// In WebKit a request of a page the service worker controls goes past `page.route`.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
test.describe.configure({ mode: 'parallel', timeout: 180_000 });

const tab = (page: Page) => page.getByRole('button', { name: 'Assistent ausklappen' });
const whole = (page: Page) => page.getByRole('button', { name: 'Assistent: sprechen' });

async function start(page: Page) {
  // The E2E server runs without AI.
  await page.route('**/api/info', async (r) => {
    const res = await r.fetch();
    await r.fulfill({
      response: res,
      json: { ...(await res.json()), assistantEnabled: true, voiceEnabled: false },
    });
  });
  await register(page);
}

/** Where it has come to rest. */
async function rest(page: Page) {
  await page.waitForTimeout(700);
  return (await page.locator('.ai-btn').boundingBox())!;
}

/** Pulls it from its middle with a finger (WebKit: the mouse, whose events are the same there). */
async function pull(page: Page, dx: number, dy = 0) {
  await rest(page);
  const { x, y } = await middle(page.locator('.ai-btn'));
  const steps = 8;
  const to = (i: number) => [x + (dx * i) / steps, y + (dy * i) / steps] as const;
  if (test.info().project.name.startsWith('chromium')) {
    const f = await finger(page);
    await f.down(x, y);
    for (let i = 1; i <= steps; i++) await f.move(...to(i));
    await f.up(...to(steps));
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(...to(steps), { steps });
    await page.mouse.up();
  }
}

test('a swipe puts it aside at its height, a tap and a pull bring it out, at both edges', async ({
  page,
}) => {
  await start(page);
  await page.goto('/');
  await expect(whole(page)).toBeVisible();
  const before = await rest(page);
  await pull(page, 32);
  await expect(tab(page)).toBeVisible();
  const aside = await rest(page);
  expect(aside.x + aside.width).toBeCloseTo(390, 0);
  // At the bottom the taller tab of a small button ends above the bar.
  const bar = (await page.getByRole('navigation').last().boundingBox())!;
  expect(aside.y + aside.height).toBeCloseTo(bar.y, 0);
  expect(before.y + before.height).toBeCloseTo(bar.y - 12, 0);
  expect([aside.width, aside.height]).toEqual([18, 104]);
  expect((await page.locator('.ai-tab').boundingBox())!.width).toBeLessThanOrEqual(16);
  await shot(page, 'aside-diary');
  // The person's own choice: on every page, also after a start.
  await page.goto('/more');
  await expect(tab(page)).toBeVisible();
  await shot(page, 'aside-more');
  await tab(page).tap();
  await expect(whole(page)).toBeVisible();
  expect(await rest(page)).toEqual(before);
  await pull(page, 32);
  await expect(tab(page)).toBeVisible();
  await pull(page, -40);
  await expect(whole(page)).toBeVisible();

  // The whole button changes the height, the tab takes it over; carried across it stays whole at the other edge.
  await pull(page, 0, -200);
  const higher = await rest(page);
  await pull(page, 32);
  await expect(tab(page)).toBeVisible();
  const high = await rest(page);
  expect(high.y).toBeLessThan(aside.y - 150);
  expect(high.y + high.height / 2).toBeCloseTo(higher.y + higher.height / 2, 0);
  await tab(page).tap();
  await pull(page, -300);
  await expect(whole(page)).toHaveAttribute('data-edge', 'left');
  await pull(page, -32);
  await expect(tab(page)).toHaveAttribute('data-edge', 'left');
  const left = await rest(page);
  expect(left.x).toBe(0);
  // The microphone lies over the mirrored shape.
  expect(
    await page.evaluate(
      (y) => !!document.elementFromPoint(7, y)?.closest('.ai-tab > :last-child'),
      left.y + left.height / 2,
    ),
  ).toBe(true);
  await shot(page, 'aside-left');
  await pull(page, 40);
  await expect(whole(page)).toHaveAttribute('data-edge', 'left');

  // Without a finger.
  await page.getByRole('button', { name: 'Assistent einklappen' }).focus();
  await page.keyboard.press('Enter');
  await expect(tab(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(whole(page)).toBeFocused();
});

test('a shopping list puts it aside, opened there it stays for the visit, the circles keep their taps', async ({
  page,
}) => {
  await start(page);
  const texts = Array.from({ length: 16 }, (_, i) => `Eintrag ${i + 1}`);
  await newList(page, texts);
  await field(page).evaluate((el) => (el as HTMLElement).blur());
  await expect(tab(page)).toBeVisible();
  await rest(page);
  await shot(page, 'aside-list');
  const scroll = (by: number) =>
    page.evaluate((by) => {
      document.querySelector('[data-page-shell]')!.scrollTop += by;
    }, by);
  await scroll(-1e6);
  // Every circle on the screen takes a finger 14 px beside its middle, towards the edge.
  for (const by of [0, 20, 20]) {
    await scroll(by);
    await rest(page);
    const taken = await page.evaluate(() => {
      const foot = document.querySelector('[data-page-footer]')!.getBoundingClientRect().top;
      const head = document.querySelector('[data-page-head]')!.getBoundingClientRect().bottom;
      return [...document.querySelectorAll('main [role=checkbox]')].flatMap((el) => {
        const r = el.getBoundingClientRect();
        const y = r.top + r.height / 2;
        if (y < head || y > foot) return [];
        const hit = document.elementFromPoint(r.left + r.width / 2 + 11, y);
        return el.contains(hit) ? [] : [el.getAttribute('aria-label')];
      });
    });
    expect(taken).toEqual([]);
  }
  await circle(page, 'Eintrag 8').tap();
  await expect(circle(page, 'Eintrag 8')).toBeChecked();

  await tab(page).tap();
  await expect(whole(page)).toBeVisible();
  await scroll(200);
  await rest(page);
  await expect(whole(page)).toBeVisible();
  await expect(whole(page)).toHaveAttribute('data-edge', 'right');
  await shot(page, 'opened-list');
  // Gone while typing, back as it was.
  await field(page).tap();
  await expect(page.locator('.ai-btn')).toHaveCount(0);
  await field(page).evaluate((el) => (el as HTMLElement).blur());
  await expect(whole(page)).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(page).toHaveURL(/\/shopping$/);
  await expect(whole(page)).toBeVisible();
  await page.getByRole('link', { name: /offen/ }).tap();
  await expect(tab(page)).toBeVisible();

  // An utterance shows the whole button also here, and afterwards the tab again.
  await page.getByRole('button', { name: 'Zurück' }).tap();
  await expect(whole(page)).toBeVisible();
  await whole(page).tap();
  await expect(page.getByLabel('Was möchtest du eintragen?')).toBeVisible();
  await page.getByRole('button', { name: 'Verwerfen' }).tap();
  await expect(whole(page)).toBeVisible();
});

for (const size of ['small', 'large'])
  test(`figures and the size "${size}": the same tab`, async ({ page }) => {
    await start(page);
    await page.evaluate((size) => {
      localStorage.setItem('ft.assistant.skin', 'teufelchen');
      localStorage.setItem('ft.assistant.size', size);
      localStorage.setItem('ft.assistant.aside', '1');
    }, size);
    await page.goto('/more');
    await expect(tab(page)).toBeVisible();
    const box = await rest(page);
    expect(box.x + box.width).toBeCloseTo(390, 0);
    expect([box.width, box.height]).toEqual([18, 104]);
    // Above the bar at the bottom, whose last place stays free.
    const bar = (await page.getByRole('navigation').last().boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
    await pull(page, -60);
    await expect(whole(page)).toBeVisible();
    await shot(page, `figure-${size}`);
    await pull(page, 32);
    await expect(tab(page)).toBeVisible();
  });

/** Notes in every frame where the tab is and how it looks, until the returned function is called. */
async function watchTab(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __tab: { on: boolean; seen: string[]; frames: number } };
    w.__tab = { on: true, seen: [], frames: 0 };
    const look = () => {
      if (!w.__tab.on) return;
      w.__tab.frames++;
      const el = document.querySelector('.ai-tab');
      const r = el?.getBoundingClientRect();
      let opacity = 1;
      for (let e: Element | null = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        opacity *= s.visibility === 'visible' && s.display !== 'none' ? Number(s.opacity) : 0;
      }
      const now = r ? [r.left, r.top, r.width, r.height, opacity].map((n) => n.toFixed(1)).join(' ') : 'gone';
      if (!w.__tab.seen.includes(now)) w.__tab.seen.push(now);
      requestAnimationFrame(look);
    };
    look();
  });
  return () =>
    page.evaluate(() => {
      const w = window as unknown as { __tab: { on: boolean; seen: string[]; frames: number } };
      w.__tab.on = false;
      return w.__tab;
    });
}

/** The whole page down and up again in small steps, one a frame, as a glide after a flick; the page changes meanwhile. */
const glideThrough = (page: Page) =>
  page.evaluate(async () => {
    const box = document.querySelector('[data-page-shell]') ?? document.scrollingElement!;
    const main = document.querySelector('main')!;
    const added: Element[] = [];
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    for (const by of [18, -18])
      for (let i = 0; i < 45; i++) {
        box.scrollTop += by;
        // Rows with a small control at the edge come and go, and a toast.
        if (i % 9 === 0) {
          const el = document.createElement('div');
          el.style.cssText = 'height:60px;display:flex;justify-content:flex-end';
          el.innerHTML = '<button style="width:44px">x</button>';
          main.append(el);
          added.push(el);
          if (i === 18) {
            const toast = document.createElement('div');
            toast.setAttribute('data-sonner-toast', '');
            toast.style.cssText = 'position:fixed;left:16px;right:16px;bottom:100px;height:60px';
            document.body.append(toast);
            added.push(toast);
          }
        }
        if (i % 20 === 19) added.shift()?.remove();
        await frame();
      }
    for (const el of added) el.remove();
    // Beyond the end and at rest.
    box.scrollTop = 1e6;
    await new Promise((r) => setTimeout(r, 700));
  });

for (const y of ['low', 'middle'])
  test(`the tab stands still in every frame while the page scrolls and changes (${y})`, async ({ page }) => {
    await start(page);
    await page.evaluate((y) => {
      localStorage.setItem('ft.assistant.aside', '1');
      if (y === 'middle') localStorage.setItem('ft.assistant.pos', JSON.stringify({ edge: 'right', y: 360 }));
    }, y);
    await newList(
      page,
      Array.from({ length: 24 }, (_, i) => `Eintrag ${i + 1}`),
    );
    const list = new URL(page.url()).pathname;
    for (const url of y === 'low' ? ['/', '/progress', list] : ['/', '/more', list]) {
      await page.goto(url);
      await expect(tab(page)).toBeVisible();
      await rest(page);
      const stop = await watchTab(page);
      await glideThrough(page);
      if (test.info().project.name.startsWith('chromium')) {
        // Flicks of a finger, also past the end.
        const f = await finger(page);
        for (const dy of [-300, -300, 300, 300, 300]) {
          await f.down(150, 400 - dy / 2);
          for (let i = 1; i <= 5; i++) await f.move(150, 400 - dy / 2 + (dy * i) / 5);
          await f.up(150, 400 + dy / 2);
          await page.waitForTimeout(400);
        }
      }
      const { seen, frames } = await stop();
      expect(frames).toBeGreaterThan(50);
      expect(seen, url).toHaveLength(1);
      expect(seen[0], url).toMatch(/^374\.0 .* 1\.0$/);
    }
  });

/** What a finger could have changed below: clicks, what is open, ticked or chosen, where the page is and how far it scrolled. */
const below = (page: Page) =>
  page.evaluate(() => ({
    path: location.pathname,
    open: [...document.querySelectorAll('main [aria-expanded], main [data-state], main [aria-pressed]')].map(
      (el) => ['aria-expanded', 'data-state', 'aria-pressed'].map((a) => el.getAttribute(a)).join(),
    ),
    ticks: [...document.querySelectorAll('[role=checkbox]')].map((el) => el.getAttribute('aria-checked')),
    clicks: (window as unknown as { __clicks: number }).__clicks,
    over: document.querySelectorAll('[role=menu], [role=dialog]').length,
    scrolled: [scrollY, document.querySelector('[data-page-shell]')?.scrollTop],
  }));

/** Moves the page until the element lies under the middle of the assistant, and counts the clicks the page gets from then on. */
const layUnder = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const b = document.querySelector('.ai-btn')!.getBoundingClientRect();
    const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
    const el = document.querySelector(selector)!;
    const r = el.getBoundingClientRect();
    const by = [x - r.left - r.width / 2, y - r.top - r.height / 2];
    document.querySelector('main')!.style.translate = `${by[0]}px ${by[1]}px`;
    const w = window as unknown as { __clicks: number };
    w.__clicks = 0;
    document.querySelector('main')!.addEventListener('click', () => w.__clicks++);
    const next = document.elementsFromPoint(x, y).find((e) => !e.closest('.ai-btn'))!;
    return el.contains(next) ? 'there' : `covered by ${next.outerHTML.slice(0, 120)}`;
  }, selector);

const line = ([x, y]: At, dx: number, dy: number, steps = 6): At[] =>
  Array.from({ length: steps }, (_, i) => [x + (dx * (i + 1)) / steps, y + (dy * (i + 1)) / steps] as const);

/** Swipes on the assistant: name, way, whether the finger is slow, whether the page still glides. */
const SWIPES: [string, number, number, { stepMs?: number; gliding?: boolean }?][] = [
  ['away', 32, 0],
  ['short', 12, 0],
  ['slow', 30, 4, { stepMs: 90 }],
  ['diagonal', 28, -24],
  ['up', 0, -40],
  ['into the page', -44, 10],
  ['a tremble', 3, 2],
  ['away while the page glides', 32, 0, { gliding: true }],
];

/** Every swipe on the open button above the first place, the telling ones for the rest. */
async function swipeAbove(page: Page, places: [string, string][]) {
  const list = '/shopping/';
  for (const [i, [url, selector]] of places.entries())
    for (const form of ['open', 'tab'])
      for (const [name, dx, dy, how] of SWIPES) {
        if ((i > 0 || form === 'tab') && !/^away|tremble/.test(name)) continue;
        await page.evaluate(
          (aside) => {
            localStorage.setItem('ft.assistant.aside', aside);
            localStorage.setItem('ft.assistant.pos', JSON.stringify({ edge: 'right', y: 380 }));
          },
          form === 'tab' ? '1' : '0',
        );
        await page.goto(url);
        await expect(page.locator(selector).first()).toBeVisible();
        if (url.startsWith(list) && form === 'open') await tab(page).tap();
        await expect(form === 'tab' ? tab(page) : whole(page)).toBeVisible();
        await rest(page);
        expect(await layUnder(page, selector), selector).toBe('there');
        const { x, y } = await middle(page.locator('.ai-btn'));
        const before = await below(page);
        // Out of the tab the page lies the other way.
        const hit = await iosSwipe(page, [x, y], line([x, y], form === 'tab' ? -dx : dx, dy), how);
        await page.waitForTimeout(80);
        // A tremble is a tap: it opens the text layer of the assistant, still nothing of the page.
        expect(await below(page), `${selector}, ${form}, ${name}: ${hit}`).toEqual(before);
      }
}

test('a swipe on the assistant opens, ticks and scrolls nothing of a list below', async ({ page }) => {
  await start(page);
  await newList(
    page,
    Array.from({ length: 12 }, (_, i) => `Eintrag ${i + 1}`),
  );
  await group(page, 'Obst', ['Eintrag 2', 'Eintrag 3']);
  // An entry with a photo: a tap on the picture unfolds it.
  const photo = await page.evaluate(() => {
    const c = document.createElement('canvas');
    [c.width, c.height] = [400, 300];
    c.getContext('2d')!.fillRect(0, 0, 400, 300);
    return c.toDataURL('image/jpeg').split(',')[1]!;
  });
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: 'Fotos', exact: true }).tap(),
  ]);
  await chooser.setFiles([{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') }]);
  await field(page).fill('Käse');
  await send(page);
  await expect(row(page, 'Käse').getByRole('button', { name: /von „Käse“$/ })).toBeVisible();
  const list = new URL(page.url()).pathname;
  await swipeAbove(page, [
    [list, '[data-list-head] > button'],
    [list, 'main [role=checkbox]'],
    [list, 'main button[aria-label$="von „Käse“"]'],
  ]);
});

test('a swipe on the assistant opens no menu and nothing folded of the diary below', async ({ page }) => {
  await start(page);
  await swipeAbove(page, [
    ['/', 'main button[aria-label="Aktionen für Training"]'],
    ['/', 'main button[aria-expanded]:not([aria-haspopup])'],
  ]);
});

test('beside the tab the finger is the page’s: it scrolls and taps', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    localStorage.setItem('ft.assistant.aside', '1');
    localStorage.setItem('ft.assistant.pos', JSON.stringify({ edge: 'right', y: 380 }));
  });
  await page.goto('/more');
  const box = await rest(page);
  const [x, y] = [box.x - 4, box.y + box.height / 2];
  expect(
    await page.evaluate(([x, y]) => !!document.elementFromPoint(x!, y!)?.closest('.ai-btn'), [x, y]),
  ).toBe(false);
  if (test.info().project.name.startsWith('chromium')) {
    const f = await finger(page);
    await f.down(x, y);
    for (let i = 1; i <= 10; i++) await f.move(x, y - i * 15);
    await f.up(x, y - 150);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(50);
  }
  await page.goto('/');
  await rest(page);
  // The ⋯ of a card at the height of the tab: its whole area is its own.
  const menu = page.getByRole('button', { name: 'Aktionen für Training' });
  const m = (await menu.boundingBox())!;
  await page.evaluate(
    (y) => localStorage.setItem('ft.assistant.pos', JSON.stringify({ edge: 'right', y })),
    m.y + m.height / 2 - 28,
  );
  await page.reload();
  const beside = await rest(page);
  expect(beside.y + beside.height / 2).toBeCloseTo(m.y + m.height / 2, 0);
  await page.touchscreen.tap(m.x + m.width - 2, m.y + m.height / 2);
  await expect(page.getByRole('menu')).toBeVisible();
});

for (const edge of ['left', 'right'] as const)
  test(`up and down on the tab scrolls the page, the tab stands still and opens nothing (${edge})`, async ({
    page,
  }) => {
    await start(page);
    await page.evaluate((edge) => {
      localStorage.setItem('ft.assistant.aside', '1');
      localStorage.setItem('ft.assistant.pos', JSON.stringify({ edge, y: 380 }));
    }, edge);
    await newList(
      page,
      Array.from({ length: 30 }, (_, i) => `Eintrag ${i + 1}`),
    );
    const list = new URL(page.url()).pathname;
    const top = () =>
      page.evaluate(
        () => (document.querySelector('[data-page-shell]') ?? document.scrollingElement!).scrollTop,
      );
    for (const url of [list, '/more']) {
      await page.goto(url);
      await expect(tab(page)).toBeVisible();
      const box = await rest(page);
      await page.evaluate(() =>
        (document.querySelector('[data-page-shell]') ?? document.scrollingElement!).scrollTo(0, 0),
      );
      const before = await below(page);
      const stop = await watchTab(page);
      // At the very end of the strip, also where nothing is seen of the tab; a little askew.
      const from: At = [box.x + 9, box.y + box.height - 4];
      await iosSwipe(page, from, line(from, edge === 'left' ? 20 : -20, -120, 12));
      const lifted = await top();
      expect(lifted).toBeGreaterThan(90);
      // It glides on after the flick and comes to rest; a rested finger leaves it where it is. The glide goes by frames, and
      // under load WebKit draws none for seconds: the test waits for its frames, not for a time.
      await expect.poll(top, { timeout: 30_000 }).toBeGreaterThan(lifted);
      await page.evaluate(async () => {
        const box = document.querySelector('[data-page-shell]') ?? document.scrollingElement!;
        for (let still = 0, last = -1; still < 10; last = box.scrollTop) {
          await new Promise(requestAnimationFrame);
          still = box.scrollTop === last ? still + 1 : 0;
        }
      });
      const glided = await top();
      await iosSwipe(page, from, [
        ...line(from, 0, 60),
        ...Array.from({ length: 10 }, () => [from[0], from[1] + 60] as const),
      ]);
      const held = await top();
      expect(held).toBeLessThan(glided);
      await page.waitForTimeout(300);
      expect(await top()).toBeCloseTo(held, 0);
      const { seen } = await stop();
      expect(seen, url).toHaveLength(1);
      expect({ ...(await below(page)), scrolled: null }).toEqual({ ...before, scrolled: null });
    }
  });

for (const edge of ['left', 'right'] as const)
  test(`every circle beside the tab ticks, at every height of the tab (${edge})`, async ({ page }) => {
    await start(page);
    await newList(
      page,
      Array.from({ length: 14 }, (_, i) => `Eintrag ${i + 1}`),
    );
    for (let y = 80; y <= 680; y += 75) {
      await page.evaluate(
        ([edge, y]) => localStorage.setItem('ft.assistant.pos', JSON.stringify({ edge, y })),
        [edge, y] as const,
      );
      await page.reload();
      await expect(tab(page)).toBeVisible();
      const t = await rest(page);
      const beside = await page.evaluate(
        ([top, bottom]) => {
          const at = (q: string) => document.querySelector(q)!.getBoundingClientRect();
          return [...document.querySelectorAll('main [role=checkbox]')].flatMap((el, i) => {
            const r = el.getBoundingClientRect();
            const y = r.top + r.height / 2;
            const shown = y > at('[data-page-head]').bottom && y < at('[data-page-footer]').top;
            return shown && y > top && y < bottom ? [{ i, x: r.left + r.width / 2, y }] : [];
          });
        },
        [t.y, t.y + t.height] as const,
      );
      expect(beside.length).toBeGreaterThan(0);
      for (const { i, x, y } of beside) {
        const box = page.getByRole('checkbox').nth(i);
        const was = await box.getAttribute('aria-checked');
        // The last pixel the circle has beside the tab.
        await page.touchscreen.tap(edge === 'right' ? t.x - 1 : x, y);
        await expect(box).toHaveAttribute('aria-checked', was === 'true' ? 'false' : 'true');
      }
      await expect(tab(page)).toBeVisible();
    }
  });
